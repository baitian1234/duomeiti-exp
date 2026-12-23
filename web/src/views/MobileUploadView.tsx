import { useEffect, useRef, useState } from "react";
import { ArrowUp, CheckCircle, FilmStrip, Plus } from "@phosphor-icons/react";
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
      setStatus(`已发送至电脑端：${item.original_name}`);
      refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "上传失败");
    } finally {
      setPct(null);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div className="ambient-stage">
      <div className="ambient-ribbon" aria-hidden="true" />
      <main className="mobile-upload-shell" style={{ position: "relative", zIndex: 1 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div className="brand-title">
            <span className="brand-dot">
              <FilmStrip size={16} weight="fill" />
            </span>
            <span>上传视频</span>
          </div>
          <a href="/" className="btn compact" style={{ textDecoration: "none" }}>
            完整页面
          </a>
        </div>

        <div
          className="smart-dropzone"
          onClick={() => pct === null && inputRef.current?.click()}
        >
          <div style={{ fontSize: "1.14rem", fontWeight: 650 }}>从手机相册选择视频</div>
          <input
            ref={inputRef}
            type="file"
            accept="video/*,.mp4,.mov,.mkv,.webm"
            hidden
            onChange={(e) => onSelect(e.target.files)}
          />

          {pct !== null && (
            <div className="stack" style={{ gap: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.9rem" }}>
                <span>传输中</span>
                <span className="num">{pct}%</span>
              </div>
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${pct}%` }} />
              </div>
            </div>
          )}

          <div className="dropzone-foot">
            <span className="icon-btn" style={{ width: 36, height: 36 }}>
              <Plus size={16} />
            </span>
            <span className="circle-cta">
              <ArrowUp size={18} weight="bold" />
            </span>
          </div>
        </div>

        {status && (
          <div
            className="card-inset"
            style={{
              background: "var(--good-bg)",
              color: "var(--good-ink)",
              display: "flex",
              alignItems: "center",
              gap: 10,
            }}
          >
            <CheckCircle size={18} weight="fill" />
            <span style={{ fontWeight: 600 }}>{status}</span>
          </div>
        )}

        {error && (
          <div
            className="card-inset"
            style={{ background: "var(--danger-bg)", color: "var(--danger-ink)" }}
          >
            <span>{error}</span>
          </div>
        )}

        {uploads.length > 0 && (
          <div className="panel">
            <div className="panel-head">
              <h2>已上传</h2>
              <span className="chip num">{uploads.length}</span>
            </div>
            <div className="panel-body chrono-list">
              {uploads.map((u) => (
                <div key={u.id} className="card-inset">
                  <strong style={{ overflowWrap: "anywhere" }}>{u.original_name}</strong>
                  <span className="num" style={{ fontSize: "0.86rem", color: "var(--ink-2)" }}>
                    {formatBytes(u.size_bytes)}
                    {u.duration_s ? ` ${formatSeconds(u.duration_s)}` : ""}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
