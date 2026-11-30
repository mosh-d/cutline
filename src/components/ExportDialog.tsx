import { useEffect, useRef, useState } from 'react';
import { useEditor } from '../lib/editor';
import { exportStatus, startExport } from '../lib/api';
import type { Project } from '../types';

type Status = 'idle' | 'running' | 'done' | 'error';

export default function ExportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { project, media } = useEditor();
  const [scale, setScale] = useState(1);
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
      setScale(1);
      setFps(project.fps || 30);
    } else {
      clearTimer();
    }
  }, [open]);

  useEffect(() => () => clearTimer(), []);

  if (!open) return null;

  const exportWidth = Math.max(2, Math.round((project.width * scale) / 2) * 2);
  const exportHeight = Math.max(2, Math.round((project.height * scale) / 2) * 2);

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
              <select value={scale} onChange={(event) => setScale(Number(event.target.value))} disabled={status === 'running'}>
                <option value={1}>Full — {project.width}×{project.height}</option>
                <option value={0.75}>75% — {Math.round((project.width * 0.75) / 2) * 2}×{Math.round((project.height * 0.75) / 2) * 2}</option>
                <option value={0.5}>50% — {Math.round((project.width * 0.5) / 2) * 2}×{Math.round((project.height * 0.5) / 2) * 2}</option>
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
