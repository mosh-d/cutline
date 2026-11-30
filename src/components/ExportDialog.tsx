import { useEffect, useRef, useState } from 'react';
import { useEditor } from '../lib/editor';
import { exportStatus, startExport } from '../lib/api';
import type { Project } from '../types';

type Status = 'idle' | 'running' | 'done' | 'error';

export default function ExportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { project, media } = useEditor();
  const [target, setTarget] = useState('full');
  const [fps, setFps] = useState(project.fps || 30);
  const [status, setStatus] = useState<Status>('idle');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [jobId, setJobId] = useState<string | null>(null);
  const [encoder, setEncoder] = useState('');
  const timer = useRef<number | null>(null);

  const clearTimer = () => {
    if (timer.current !== null) {
      window.clearInterval(timer.current);
      timer.current = null;
    }
  };

  useEffect(() => {
    if (open) {
      setStatus('idle');
      setProgress(0);
      setError('');
      setJobId(null);
      setTarget('full');
      setFps(project.fps || 30);
    } else {
      clearTimer();
    }
  }, [open]);

  useEffect(() => () => clearTimer(), []);

  if (!open) return null;

  // Targets are short-side sizes, so a portrait project gets 2160×3840 for 4K.
  const shortSide = Math.min(project.width, project.height);
  const scale = target === 'full' ? 1 : Number(target) / shortSide;
  const dimsFor = (side: number) => {
    const factor = side / shortSide;
    const width = Math.max(2, Math.round((project.width * factor) / 2) * 2);
    const height = Math.max(2, Math.round((project.height * factor) / 2) * 2);
    return `${width}×${height}`;
  };
  const exportWidth = Math.max(2, Math.round((project.width * scale) / 2) * 2);
  const exportHeight = Math.max(2, Math.round((project.height * scale) / 2) * 2);
  const targetOptions = [
    { value: 'full', label: 'Full', dims: `${project.width}×${project.height}` },
    { value: '2160', label: '4K', dims: dimsFor(2160) },
    { value: '1440', label: 'QHD', dims: dimsFor(1440) },
    { value: '1080', label: '1080p', dims: dimsFor(1080) },
    { value: '720', label: '720p', dims: dimsFor(720) },
  ].filter((option, index, all) => all.findIndex((other) => other.dims === option.dims) === index);

  const runExport = async () => {
    setStatus('running');
    setProgress(0);
    setError('');
    try {
      const payload: Project = {
        ...project,
        width: exportWidth,
        height: exportHeight,
        fps,
        texts: project.texts.map((text) => ({ ...text, size: Math.round(text.size * scale) })),
      };
      const job = await startExport(payload, media);
      setJobId(job.jobId);
      setEncoder(job.encoder);
      clearTimer();
      timer.current = window.setInterval(async () => {
        try {
          const result = await exportStatus(job.jobId);
          setProgress(result.progress);
          if (result.status === 'done') {
            setStatus('done');
            clearTimer();
          } else if (result.status === 'error') {
            setStatus('error');
            setError(result.error || 'Export failed');
            clearTimer();
          }
        } catch (err) {
          setStatus('error');
          setError(err instanceof Error ? err.message : 'Export failed');
          clearTimer();
        }
      }, 700);
    } catch (err) {
      setStatus('error');
      setError(err instanceof Error ? err.message : 'Export failed');
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(event) => event.stopPropagation()}>
        <div className="modal-head">
          <h2>Export video</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <div className="modal-body">
          <div className="two-col">
            <label className="field">
              <span>Resolution</span>
              <select value={target} onChange={(event) => setTarget(event.target.value)} disabled={status === 'running'}>
                {targetOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label} — {option.dims}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Frame rate</span>
              <select value={fps} onChange={(event) => setFps(Number(event.target.value))} disabled={status === 'running'}>
                <option value={project.fps}>{project.fps} fps</option>
                {project.fps !== 30 && <option value={30}>30 fps</option>}
                {project.fps !== 60 && <option value={60}>60 fps</option>}
              </select>
            </label>
          </div>

          <p className="muted small">
            {exportWidth}×{exportHeight} · MP4 (H.264 + AAC) · {encoder ? `using ${encoder === 'h264_amf' ? 'GPU (AMD AMF)' : 'CPU (x264)'}` : 'hardware encoding'}
          </p>

          {status === 'running' && (
            <div className="progress-block">
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${Math.max(2, progress)}%` }} />
              </div>
              <span className="muted small">Rendering… {Math.round(progress)}%</span>
            </div>
          )}

          {status === 'done' && jobId && (
            <div className="export-done">
              <p>Export complete.</p>
              <a className="primary button" href={`/api/export/${jobId}/file`} download="cutline-export.mp4">
                Download MP4
              </a>
            </div>
          )}

          {status === 'error' && <div className="inline-error pre">{error}</div>}
        </div>

        <div className="modal-foot">
          <button className="ghost" onClick={onClose}>
            {status === 'done' ? 'Close' : 'Cancel'}
          </button>
          <button className="primary" onClick={runExport} disabled={status === 'running'}>
            {status === 'running' ? 'Exporting…' : status === 'done' ? 'Export again' : 'Start export'}
          </button>
        </div>
      </div>
    </div>
  );
}
