// Local media + export API. No third-party services: everything stays on disk.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildExport, encoderArgs, computeLayout } from './ffmpeg.mjs';
import { transcribeClip, whisperInfo } from './captions.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MEDIA_DIR = path.join(ROOT, 'media');
const THUMB_DIR = path.join(MEDIA_DIR, 'thumbs');
const TEMP_DIR = path.join(ROOT, 'temp');
const INDEX_FILE = path.join(MEDIA_DIR, 'index.json');
const DIST_DIR = path.join(ROOT, 'dist');
const PORT = Number(process.env.PORT) || 5174;

for (const dir of [MEDIA_DIR, THUMB_DIR, TEMP_DIR]) fs.mkdirSync(dir, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
};

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { cwd: ROOT, maxBuffer: 32 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
      if (err) reject(new Error((stderr || err.message || '').trim() || 'command failed'));
      else resolve(stdout);
    });
  });
}

function readIndex() {
  try {
    return JSON.parse(fs.readFileSync(INDEX_FILE, 'utf8'));
  } catch {
    return [];
  }
}

let mediaIndex = readIndex();
function saveIndex() {
  fs.writeFileSync(INDEX_FILE, JSON.stringify(mediaIndex, null, 2));
}

let encoder = 'libx264';
async function detectEncoder() {
  try {
    await run('ffmpeg', [
      '-hide_banner', '-loglevel', 'error',
      '-f', 'lavfi', '-i', 'color=c=black:s=256x256:r=30:d=0.2',
      '-c:v', 'h264_amf', '-f', 'null', '-',
    ]);
    encoder = 'h264_amf';
  } catch {
    encoder = 'libx264';
  }
  console.log(`[cutline] video encoder: ${encoder}`);
}

async function probeFile(file) {
  const raw = await run('ffprobe', [
    '-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file,
  ]);
  const data = JSON.parse(raw);
  const video = (data.streams || []).find((s) => s.codec_type === 'video' && s.disposition?.attached_pic !== 1);
  const audio = (data.streams || []).find((s) => s.codec_type === 'audio');
  const ext = path.extname(file).toLowerCase();
  const imageExts = ['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif', '.tif', '.tiff'];
  const isImage = !audio && (imageExts.includes(ext) || ['mjpeg', 'png', 'webp', 'bmp'].includes(video?.codec_name));

  let duration = Number(data.format?.duration) || Number(video?.duration) || Number(audio?.duration) || 0;
  if (isImage) duration = 5;

  let fps = 30;
  if (video?.r_frame_rate?.includes('/')) {
    const [n, d] = video.r_frame_rate.split('/').map(Number);
    if (n && d) fps = n / d;
  }

  return {
    kind: isImage ? 'image' : video ? 'video' : 'audio',
    duration: Math.max(0.1, duration),
    width: Number(video?.width) || 0,
    height: Number(video?.height) || 0,
    fps: Math.round(fps * 100) / 100,
    hasAudio: !!audio,
    codec: video?.codec_name || audio?.codec_name || '',
  };
}

async function makeThumb(file, id, kind, seek) {
  const out = path.join(THUMB_DIR, `${id}.jpg`);
  const args = ['-hide_banner', '-loglevel', 'error', '-y'];
  if (kind === 'video') {
    args.push('-ss', String(Math.max(0, seek || 0)));
  }
  args.push('-i', file, '-frames:v', '1', '-vf', 'scale=320:-2', '-q:v', '5', out);
  try {
    await run('ffmpeg', args);
    return fs.existsSync(out) ? `media/thumbs/${id}.jpg` : null;
  } catch {
    return null;
  }
}

function json(res, code, body) {
  const payload = JSON.stringify(body);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > 64 * 1024 * 1024) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function serveFile(req, res, file, downloadName) {
  let stat;
  try {
    stat = fs.statSync(file);
  } catch {
    res.writeHead(404).end('Not found');
    return;
  }
  const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
  const headers = { 'Content-Type': type, 'Accept-Ranges': 'bytes' };
  if (downloadName) headers['Content-Disposition'] = `attachment; filename="${downloadName}"`;
  const range = req.headers.range;
  if (range) {
    const match = /bytes=(\d*)-(\d*)/.exec(range);
    let start = match && match[1] ? Number(match[1]) : 0;
    let end = match && match[2] ? Number(match[2]) : stat.size - 1;
    if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= stat.size) {
      res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` }).end();
      return;
    }
    end = Math.min(end, stat.size - 1);
    res.writeHead(206, {
      ...headers,
      'Content-Range': `bytes ${start}-${end}/${stat.size}`,
      'Content-Length': end - start + 1,
    });
    fs.createReadStream(file, { start, end }).pipe(res);
    return;
  }
  res.writeHead(200, { ...headers, 'Content-Length': stat.size });
  fs.createReadStream(file).pipe(res);
}

async function handleUpload(req, res, url) {
  const raw = url.searchParams.get('name') || 'media';
  const name = decodeURIComponent(raw);
  const id = crypto.randomUUID();
  const safe = path.basename(name).replace(/[^a-zA-Z0-9._-]+/g, '_').slice(-60) || 'media';
  const filename = `${id.slice(0, 8)}_${safe}`;
  const dest = path.join(MEDIA_DIR, filename);

  await new Promise((resolve, reject) => {
    const ws = fs.createWriteStream(dest);
    req.pipe(ws);
    ws.on('finish', resolve);
    ws.on('error', reject);
    req.on('error', reject);
  });

  try {
    const info = await probeFile(dest);
    const seek = info.kind === 'video' ? Math.min(1, info.duration / 2) : 0;
    const thumb = await makeThumb(dest, id, info.kind, seek);
    const item = {
      id,
      name,
      file: `media/${filename}`,
      kind: info.kind,
      duration: info.duration,
      width: info.width,
      height: info.height,
      fps: info.fps,
      hasAudio: info.hasAudio,
      thumb,
      createdAt: Date.now(),
    };
    mediaIndex = mediaIndex.filter((m) => fs.existsSync(path.join(ROOT, m.file)));
    mediaIndex.push(item);
    saveIndex();
    json(res, 200, item);
  } catch (err) {
    try { fs.unlinkSync(dest); } catch {}
    json(res, 400, { error: `Could not read that file: ${err.message}` });
  }
}

const jobs = new Map();

// A finished export is a folder in temp/ with a done.json marker. Re-registering those
// at startup is what keeps a download link working after the server restarts.
function restoreJobs() {
  let entries = [];
  try {
    entries = fs.readdirSync(TEMP_DIR, { withFileTypes: true });
  } catch {
    return;
  }
  let restored = 0;
  for (const entry of entries) {
    if (!entry.isDirectory() || !/^[a-f0-9-]{36}$/.test(entry.name)) continue;
    const dir = path.join(TEMP_DIR, entry.name);
    const output = path.join(dir, 'output.mp4');
    const marker = path.join(dir, 'done.json');
    if (!fs.existsSync(marker) || !fs.existsSync(output)) continue;
    jobs.set(entry.name, {
      id: entry.name,
      status: 'done',
      progress: 100,
      error: null,
      output,
      startedAt: fs.statSync(output).mtimeMs,
      duration: 0,
    });
    restored += 1;
  }
  if (restored) console.log(`[cutline] ${restored} finished export(s) available from temp/`);
}

restoreJobs();

async function handleCaptions(req, res) {
  let body;
  try {
    body = JSON.parse(await readBody(req));
  } catch {
    return json(res, 400, { error: 'Invalid request body' });
  }
  const requested = Array.isArray(body?.clips) ? body.clips : [];
  if (!requested.length) return json(res, 400, { error: 'Add a clip before captioning.' });

  const info = whisperInfo();
  if (!info.available) return json(res, 503, { error: info.hint });

  const clips = requested
    .map((clip) => {
      const media = mediaIndex.find((item) => item.id === clip.mediaId);
      if (!media || !media.hasAudio) return null;
      if (!fs.existsSync(path.join(ROOT, media.file))) return null;
      return {
        ...clip,
        file: path.join(ROOT, media.file),
        trimStart: Math.max(0, Number(clip.trimStart) || 0),
        trimEnd: Math.max(0.2, Number(clip.trimEnd) || 0),
        speed: Math.max(0.25, Number(clip.speed) || 1),
        start: Math.max(0, Number(clip.start) || 0),
        mediaName: media.name || media.file,
      };
    })
    .filter(Boolean);
  if (!clips.length) return json(res, 400, { error: 'No clip with audio in this timeline.' });

  const workDir = path.join(TEMP_DIR, `captions-${crypto.randomUUID()}`);
  fs.mkdirSync(workDir, { recursive: true });
  try {
    const segments = [];
    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i];
      const found = await transcribeClip(clip.file, clip.trimStart, clip.trimEnd, workDir, i, info);
      for (const segment of found) {
        // Whisper times are source seconds; map them onto the timeline (and speed).
        segments.push({
          start: clip.start + segment.start / clip.speed,
          end: clip.start + segment.end / clip.speed,
          text: segment.text,
        });
      }
    }
    segments.sort((a, b) => a.start - b.start);
    return json(res, 200, { segments, engine: info.modelName });
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

async function handleExport(req, res) {
  let body;
  try {
    body = JSON.parse(await readBody(req));
  } catch {
    return json(res, 400, { error: 'Invalid request body' });
  }
  const project = body?.project;
  const mediaList = Array.isArray(body?.media) ? body.media : mediaIndex;
  if (!project || !Array.isArray(project.clips) || !project.clips.length) {
    return json(res, 400, { error: 'Nothing to export yet.' });
  }

  const jobId = crypto.randomUUID();
  const jobDir = path.join(TEMP_DIR, jobId);
  fs.mkdirSync(jobDir, { recursive: true });
  const jobRel = `temp/${jobId}`;

  const job = {
    id: jobId,
    status: 'running',
    progress: 0,
    error: null,
    output: path.join(jobDir, 'output.mp4'),
    startedAt: Date.now(),
    duration: computeLayout(project.clips).total,
  };
  jobs.set(jobId, job);

  let built;
  try {
    built = buildExport({ project, mediaList, jobRel, jobDir, encoder });
    fs.writeFileSync(path.join(jobDir, 'filters.txt'), built.filterScript);
    fs.writeFileSync(
      path.join(jobDir, 'command.json'),
      JSON.stringify({ project, mediaList, encoder, createdAt: new Date().toISOString() }, null, 2)
    );
  } catch (err) {
    job.status = 'error';
    job.error = err.message;
    return json(res, 400, { error: err.message });
  }

  const args = ['-hide_banner', '-progress', 'pipe:1', '-nostats', ...built.args];
  const proc = spawn('ffmpeg', args, { cwd: ROOT, windowsHide: true });
  let stderr = '';

  proc.stdout.on('data', (chunk) => {
    for (const line of String(chunk).split('\n')) {
      const m = /^out_time_us=(\d+)/.exec(line.trim());
      if (m) {
        const seconds = Number(m[1]) / 1e6;
        job.progress = Math.max(0, Math.min(99, (seconds / Math.max(0.1, job.duration)) * 100));
      }
    }
  });
  proc.stderr.on('data', (chunk) => {
    stderr += String(chunk);
    if (stderr.length > 200000) stderr = stderr.slice(-100000);
  });
  proc.on('error', (err) => {
    job.status = 'error';
    job.error = err.message;
  });
  proc.on('close', (code) => {
    if (code === 0 && fs.existsSync(job.output)) {
      job.status = 'done';
      job.progress = 100;
      try {
        fs.writeFileSync(path.join(jobDir, 'done.json'), JSON.stringify({ finishedAt: Date.now(), encoder }));
      } catch {
        /* the download still works for this process; it just will not survive a restart */
      }
    } else {
      job.status = 'error';
      job.error = stderr.split('\n').filter(Boolean).slice(-6).join('\n') || `ffmpeg exited with ${code}`;
    }
  });

  json(res, 200, { jobId, encoder });
}

function route(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`);
  const pathname = decodeURIComponent(url.pathname);

  if (pathname === '/api/health') {
    return json(res, 200, { ok: true, encoder, ffmpeg: true, version: 1 });
  }
  if (pathname === '/api/media' && req.method === 'GET') {
    return json(res, 200, mediaIndex.filter((m) => fs.existsSync(path.join(ROOT, m.file))));
  }
  if (pathname === '/api/media' && req.method === 'PUT') {
    handleUpload(req, res, url).catch((err) => json(res, 500, { error: err.message }));
    return;
  }
  if (pathname === '/api/media' && req.method === 'DELETE') {
    const id = url.searchParams.get('id');
    mediaIndex = mediaIndex.filter((m) => m.id !== id);
    saveIndex();
    return json(res, 200, { ok: true });
  }
  if (pathname === '/api/captions/status') {
    const info = whisperInfo();
    return json(res, 200, {
      available: info.available,
      engine: info.engine,
      model: info.modelName,
      hint: info.hint,
    });
  }
  if (pathname === '/api/captions' && req.method === 'POST') {
    handleCaptions(req, res).catch((err) =>
      json(res, err.statusCode || 500, { error: err.message || 'Transcription failed' })
    );
    return;
  }
  if (pathname === '/api/export' && req.method === 'POST') {
    handleExport(req, res).catch((err) => json(res, 500, { error: err.message }));
    return;
  }
  const exportMatch = /^\/api\/export\/([a-f0-9-]+)$/.exec(pathname);
  if (exportMatch) {
    const job = jobs.get(exportMatch[1]);
    if (!job) return json(res, 404, { error: 'Unknown export job' });
    return json(res, 200, {
      id: job.id,
      status: job.status,
      progress: Math.round(job.progress * 10) / 10,
      error: job.error,
    });
  }
  const fileMatch = /^\/api\/export\/([a-f0-9-]+)\/file$/.exec(pathname);
  if (fileMatch) {
    const job = jobs.get(fileMatch[1]);
    if (!job || job.status !== 'done') return json(res, 404, { error: 'Export not ready' });
    return serveFile(req, res, job.output, 'cutline-export.mp4');
  }
  if (pathname.startsWith('/media/')) {
    const rel = pathname.replace(/^\/+/, '');
    const target = path.resolve(ROOT, rel);
    if (!target.startsWith(MEDIA_DIR)) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    return serveFile(req, res, target);
  }
  if (pathname === '/api/encoder') {
    return json(res, 200, { encoder, ...encoderArgs(encoder, 1920, 1080, 30) });
  }

  // Production static build (optional).
  if (fs.existsSync(DIST_DIR)) {
    const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const target = path.resolve(DIST_DIR, rel);
    if (target.startsWith(DIST_DIR) && fs.existsSync(target) && fs.statSync(target).isFile()) {
      return serveFile(req, res, target);
    }
    return serveFile(req, res, path.join(DIST_DIR, 'index.html'));
  }

  res.writeHead(404, { 'Content-Type': 'text/plain' }).end(
    'Cutline API is running on ' + PORT + '. The editor UI is served by Vite at http://127.0.0.1:5173 (run npm run dev).'
  );
}

const server = http.createServer((req, res) => {
  try {
    route(req, res);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) json(res, 500, { error: err.message });
  }
});

server.listen(PORT, '127.0.0.1', async () => {
  console.log(`[cutline] API on http://127.0.0.1:${PORT}`);
  await detectEncoder();
});
