// Offline speech-to-text via whisper.cpp. The binary and model live under
// tools/whisper/ (gitignored) or can be pointed at with CUTLINE_WHISPER_BIN /
// CUTLINE_WHISPER_MODEL. Nothing leaves the machine.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WHISPER_DIR = path.join(ROOT, 'tools', 'whisper');

function firstExisting(candidates) {
  return candidates.find((candidate) => candidate && fs.existsSync(candidate)) || null;
}

export function whisperInfo() {
  const bin = firstExisting([
    process.env.CUTLINE_WHISPER_BIN,
    path.join(WHISPER_DIR, 'bin', 'Release', 'whisper-cli.exe'),
    path.join(WHISPER_DIR, 'bin', 'whisper-cli.exe'),
    path.join(WHISPER_DIR, 'bin', 'main.exe'),
  ]);
  const model = firstExisting([
    process.env.CUTLINE_WHISPER_MODEL,
    path.join(WHISPER_DIR, 'models', 'ggml-base.en.bin'),
    path.join(WHISPER_DIR, 'models', 'ggml-small.en.bin'),
    path.join(WHISPER_DIR, 'models', 'ggml-tiny.en.bin'),
  ]);
  return {
    available: Boolean(bin && model),
    binary: bin,
    model,
    engine: bin && model ? path.basename(bin) : null,
    modelName: model ? path.basename(model) : null,
    hint: 'Auto-captions need the local Whisper speech model. Run the setup in README → Auto-captions.',
  };
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    execFile(
      'ffmpeg',
      args,
      { cwd: ROOT, windowsHide: true, maxBuffer: 32 * 1024 * 1024 },
      (err, _stdout, stderr) => {
        if (err) reject(new Error((stderr || err.message || 'ffmpeg failed').trim()));
        else resolve();
      }
    );
  });
}

function runWhisper(bin, args) {
  return new Promise((resolve, reject) => {
    execFile(
      bin,
      args,
      {
        // DLLs sit next to the executable.
        cwd: path.dirname(bin),
        windowsHide: true,
        timeout: 10 * 60 * 1000,
        maxBuffer: 32 * 1024 * 1024,
      },
      (err, _stdout, stderr) => {
        if (err) reject(new Error((stderr || err.message || 'whisper failed').trim().slice(0, 800)));
        else resolve();
      }
    );
  });
}

const NON_SPEECH = /^\s*[([].*[)\]]\s*$/;

/** Transcribes a 16 kHz mono WAV and returns [{ start, end, text }] in seconds. */
export async function transcribeWav(wavPath, workDir, info = whisperInfo()) {
  if (!info.available) {
    const error = new Error(info.hint);
    error.statusCode = 503;
    throw error;
  }
  const prefix = path.join(workDir, `transcript-${Date.now()}`);
  const jsonPath = `${prefix}.json`;
  fs.rmSync(jsonPath, { force: true });
  const threads = Math.max(1, Math.min(8, os.cpus()?.length || 4));
  await runWhisper(info.binary, [
    '-m',
    info.model,
    '-f',
    wavPath,
    '-oj',
    '-of',
    prefix,
    '-l',
    'auto',
    '-t',
    String(threads),
    '-np',
  ]);
  const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  return (data.transcription || [])
    .map((segment) => ({
      start: Math.max(0, Number(segment.offsets?.from || 0) / 1000),
      end: Math.max(0, Number(segment.offsets?.to || 0) / 1000),
      text: String(segment.text || '').replace(/\s+/g, ' ').trim(),
    }))
    .filter((segment) => segment.text && !NON_SPEECH.test(segment.text) && segment.end > segment.start);
}

/** Extracts one clip's source audio and transcribes it. */
export async function transcribeClip(mediaPath, trimStart, trimEnd, workDir, index, info) {
  const wavPath = path.join(workDir, `clip-${index}.wav`);
  const start = Math.max(0, Number(trimStart) || 0);
  const duration = Math.max(0.2, (Number(trimEnd) || 0) - start);
  await runFfmpeg([
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-ss',
    start.toFixed(3),
    '-t',
    duration.toFixed(3),
    '-i',
    mediaPath,
    '-vn',
    '-ac',
    '1',
    '-ar',
    '16000',
    '-c:a',
    'pcm_s16le',
    wavPath,
  ]);
  return transcribeWav(wavPath, workDir, info);
}
