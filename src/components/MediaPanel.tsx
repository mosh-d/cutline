import { useEffect, useRef, useState } from 'react';
import { useEditor } from '../lib/editor';
import { uploadMedia } from '../lib/api';
import type { MediaItem } from '../types';

export default function MediaPanel({ onAdd }: { onAdd: (item: MediaItem) => void }) {
  const { media, refreshMedia } = useEditor();
  const [importing, setImporting] = useState<{ name: string; progress: number }[]>([]);
  const [error, setError] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // File → Import media (and Ctrl+O) routes through the panel that owns the picker.
  useEffect(() => {
    const open = () => inputRef.current?.click();
    window.addEventListener('cutline:import', open);
    return () => window.removeEventListener('cutline:import', open);
  }, []);

  async function importFiles(files: FileList | File[]) {
    setError('');
    for (const file of Array.from(files)) {
      setImporting((prev) => [...prev, { name: file.name, progress: 0 }]);
      try {
        await uploadMedia(file, (progress) =>
          setImporting((prev) => prev.map((item) => (item.name === file.name ? { ...item, progress } : item)))
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Import failed');
      } finally {
        setImporting((prev) => prev.filter((item) => item.name !== file.name));
      }
    }
    await refreshMedia().catch(() => {});
  }

  return (
    <aside className="panel left">
      <div className="panel-head">
        <span>Media</span>
        <button className="mini primary" onClick={() => inputRef.current?.click()}>
          Import
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="video/*,audio/*,image/*"
          multiple
          hidden
          onChange={(event) => {
            if (event.target.files) importFiles(event.target.files);
            event.target.value = '';
          }}
        />
      </div>

      <div
        className={`media-drop ${dragOver ? 'over' : ''}`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragOver(false);
          if (event.dataTransfer?.files?.length) importFiles(event.dataTransfer.files);
        }}
      >
        <div className="media-list">
          {media.map((item) => (
            <button key={item.id} className="media-card" onClick={() => onAdd(item)} title={`Add ${item.name} to timeline`}>
              <span className="media-thumb">
                {item.thumb ? (
                  <img src={'/' + item.thumb} alt="" loading="lazy" />
                ) : (
                  <span className={`kind-badge ${item.kind}`}>{item.kind === 'audio' ? 'AUD' : 'IMG'}</span>
                )}
                <span className="media-add">+</span>
              </span>
              <span className="media-meta">
                <span className="media-name">{item.name}</span>
                <span className="media-sub">
                  {item.kind === 'audio' ? 'Audio' : item.kind === 'image' ? 'Image' : `${item.height}p`} ·{' '}
                  {Math.round(item.duration)}s
                </span>
              </span>
            </button>
          ))}

          {importing.map((item) => (
            <div key={item.name} className="media-card importing">
              <span className="media-thumb">
                <span className="progress-ring">{Math.round(item.progress * 100)}%</span>
              </span>
              <span className="media-meta">
                <span className="media-name">{item.name}</span>
                <span className="media-sub">Importing…</span>
              </span>
            </div>
          ))}

          {!media.length && !importing.length && (
            <div className="media-empty">
              <p>Drop videos, images or music here</p>
              <button className="mini" onClick={() => inputRef.current?.click()}>
                Choose files
              </button>
            </div>
          )}
        </div>
        {error && <div className="inline-error">{error}</div>}
      </div>
    </aside>
  );
}
