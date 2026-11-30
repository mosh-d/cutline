import type { MediaItem, Project } from '../types';

async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const message = (data as { error?: string } | null)?.error || `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data as T;
}

export function listMedia() {
  return jsonFetch<MediaItem[]>('/api/media');
}

export function uploadMedia(file: File, onProgress?: (ratio: number) => void): Promise<MediaItem> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', `/api/media?name=${encodeURIComponent(file.name)}`);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) onProgress(event.loaded / event.total);
    };
    xhr.onload = () => {
      let data: { error?: string } & Partial<MediaItem> = {};
      try {
        data = JSON.parse(xhr.responseText || '{}');
      } catch {
        /* ignore */
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data as MediaItem);
      else reject(new Error(data.error || `Import failed (${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error('Import failed — is the local server running?'));
    xhr.send(file);
  });
}

export function startExport(project: Project, media: MediaItem[]) {
  return jsonFetch<{ jobId: string; encoder: string }>('/api/export', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ project, media }),
  });
}

export function exportStatus(jobId: string) {
  return jsonFetch<{ status: 'running' | 'done' | 'error'; progress: number; error: string | null }>(
    `/api/export/${jobId}`
  );
}

export function health() {
  return jsonFetch<{ ok: boolean; encoder: string }>('/api/health');
}
