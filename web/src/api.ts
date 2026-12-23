import type {
  BenchmarkData,
  ChronologyResult,
  HealthInfo,
  JobItem,
  RunDetail,
  RunSummary,
  SilentGapResult,
  SpokenResult,
  UploadItem,
} from "./types";

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let msg = `请求失败（${res.status}）`;
    try {
      const body = await res.json();
      if (body?.detail) msg = String(body.detail);
    } catch {
      // ignore non-json error body
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () => requestJson<HealthInfo>("/api/health"),
  runs: () => requestJson<{ runs: RunSummary[] }>("/api/runs"),
  runDetail: (id: string) => requestJson<RunDetail>(`/api/runs/${encodeURIComponent(id)}`),
  benchmarks: () => requestJson<BenchmarkData>("/api/benchmarks"),
  uploads: () => requestJson<{ uploads: UploadItem[] }>("/api/uploads"),
  deleteUpload: (id: string) =>
    requestJson<{ deleted: string }>(`/api/uploads/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  jobs: () => requestJson<{ jobs: JobItem[] }>("/api/jobs"),
  createJob: (payload: {
    kind: "demo" | "demo_render" | "quick_condense" | "pipeline";
    upload_id?: string;
    target_seconds?: number;
  }) =>
    requestJson<JobItem>("/api/jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  cancelJob: (id: string) =>
    requestJson<JobItem>(`/api/jobs/${encodeURIComponent(id)}/cancel`, {
      method: "POST",
    }),
  checkChronology: (runId: string, sceneOrder: string[], autoFix = false) =>
    requestJson<ChronologyResult>("/api/lab/chronology", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ run_id: runId, scene_order: sceneOrder, auto_fix: autoFix }),
    }),
  normalizeSpoken: (text: string) =>
    requestJson<SpokenResult>("/api/lab/spoken", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    }),
  scanSilentGaps: (payload: {
    run_id?: string;
    upload_id?: string;
    min_gap_s?: number;
    threshold?: number;
  }) =>
    requestJson<SilentGapResult>("/api/lab/silent-gaps", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
};

export function uploadWithProgress(
  file: File,
  onProgress: (pct: number) => void,
): Promise<UploadItem> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/uploads");
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        onProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText) as UploadItem);
        } catch {
          reject(new Error("响应解析失败"));
        }
      } else {
        try {
          const parsed = JSON.parse(xhr.responseText);
          reject(new Error(parsed.detail || `上传失败（${xhr.status}）`));
        } catch {
          reject(new Error(`上传失败（${xhr.status}）`));
        }
      }
    };
    xhr.onerror = () => reject(new Error("网络连接中断"));
    const form = new FormData();
    form.append("file", file);
    xhr.send(form);
  });
}

export function formatTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function formatSeconds(seconds: number): string {
  return `${seconds.toFixed(1)} 秒`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function humanSceneLabel(sceneId: string): string {
  const m = sceneId.match(/(\d+)$/);
  if (m) return `第 ${parseInt(m[1], 10)} 幕`;
  return sceneId.replaceAll("_", " ");
}

export function humanClipLabel(clipId: string): string {
  const m = clipId.match(/(\d+)$/);
  if (m) return `片段 ${parseInt(m[1], 10)}`;
  return clipId.replaceAll("_", " ");
}

export function humanSentenceLabel(sentenceId: string): string {
  const m = sentenceId.match(/(\d+)$/);
  if (m) return `第 ${parseInt(m[1], 10)} 句`;
  return sentenceId.replaceAll("_", " ");
}
