import { useEffect, useRef, useState } from "react";
import { CheckCircle, FilmStrip, UploadSimple } from "@phosphor-icons/react";
import { api, formatBytes, formatSeconds, uploadWithProgress } from "../api";
import type { UploadItem } from "../types";

export function MobileUploadView() {
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [pct, setPct] = useState<number | null>(null);
  const [status, setStatus] = useState<string>("");
  const [error, setError] = useState<string>("");
  const inputRef = useRef<HTMLInputElement>(null);

  const refresh = () => {
    api
      .uploads()
      .then((res) => setUploads(res.uploads))
      .catch(() => {});
  };

  useEffect(() => {
    refresh();
  }, []);

  const onSelect = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setError("");
    setStatus("");
    setPct(0);
    try {
      const item = await uploadWithProgress(file, setPct);
      setStatus(`已传至电脑端：${item.original_name}`);
      refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "上传失败");
    } finally {
      setPct(null);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <main className="mobile-upload-shell">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div className="brand-mark">
            <FilmStrip size={18} weight="fill" />
          </div>
          <h1 style={{ fontSize: "1.28rem", fontWeight: 740 }}>上传视频</h1>
        </div>
        <a href="/" className="btn" style={{ textDecoration: "none" }}>
          完整页面
        </a>
      </div>

      <div className="panel">
        <div className="panel-body speech-stack">
          <button
            type="button"
            className="dropzone"
            style={{ width: "100%", minHeight: 160 }}
            onClick={() => inputRef.current?.click()}
            disabled={pct !== null}
          >
            <UploadSimple size={30} />
            <strong>从手机相册选择视频</strong>
          </button>
          <input
            ref={inputRef}
            type="file"
            accept="video/*,.mp4,.mov,.mkv,.webm"
            hidden
            onChange={(e) => onSelect(e.target.files)}
          />

          {pct !== null && (
            <div style={{ display: "grid", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.86rem" }}>
                <span>传输中</span>
                <span className="mono">{pct}%</span>
              </div>
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${pct}%` }} />
              </div>
            </div>
          )}

          {status && (
            <div
              className="speech-box"
              style={{
                background: "var(--good-bg)",
                color: "var(--good-ink)",
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <CheckCircle size={18} weight="fill" />
              <span>{status}</span>
            </div>
          )}

          {error && (
            <div
              className="speech-box"
              style={{ background: "var(--danger-bg)", color: "var(--danger-ink)" }}
            >
              <span>{error}</span>
            </div>
          )}
        </div>
      </div>

      {uploads.length > 0 && (
        <div className="panel">
          <div className="panel-head">
            <h2>已上传列表</h2>
            <span className="chip">{uploads.length}</span>
          </div>
          <div className="panel-body chrono-list">
            {uploads.map((u) => (
              <div key={u.id} className="speech-box">
                <strong style={{ overflowWrap: "anywhere" }}>{u.original_name}</strong>
                <span className="mono" style={{ fontSize: "0.78rem", color: "var(--muted)" }}>
                  {formatBytes(u.size_bytes)}
                  {u.duration_s ? ` ${formatSeconds(u.duration_s)}` : ""}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </main>
  );
}
