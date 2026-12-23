import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  CheckCircle,
  DownloadSimple,
  FilmStrip,
  Play,
  Plus,
  Scan,
  Scissors,
  Stop,
} from "@phosphor-icons/react";
import { api, formatBytes, formatSeconds, formatTime, uploadWithProgress } from "../api";
import { BorderTrailBox, InfoTip } from "../components/Primitives";
import type { HealthInfo, JobItem, SilentGapResult, UploadItem } from "../types";

const TARGET_PRESETS = [15, 30, 60, 90];

function formatClock(ts: number): string {
  const d = new Date(ts * 1000);
  return d.toLocaleTimeString("zh-CN", { hour12: false });
}

export function MobileUploadView() {
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [targetSeconds, setTargetSeconds] = useState<number>(60);
  const [pct, setPct] = useState<number | null>(null);
  const [status, setStatus] = useState<string>("");
  const [error, setError] = useState<string>("");
  const [activeJob, setActiveJob] = useState<JobItem | null>(null);
  const [gapBusy, setGapBusy] = useState(false);
  const [gapRes, setGapRes] = useState<SilentGapResult | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const sseRef = useRef<EventSource | null>(null);
  const logRef = useRef<HTMLDivElement>(null);

  const refresh = useCallback((preferId?: string) => {
    api
      .uploads()
      .then((res) => {
        setUploads(res.uploads);
        if (preferId) {
          setSelectedId(preferId);
        } else if (res.uploads.length > 0) {
          setSelectedId((cur) =>
            cur && res.uploads.some((u) => u.id === cur) ? cur : res.uploads[0].id,
          );
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    api.health().then(setHealth).catch(() => {});
    refresh();
    return () => {
      if (sseRef.current) sseRef.current.close();
    };
  }, [refresh]);

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [activeJob?.logs.length]);

  const subscribeJob = useCallback((jobId: string) => {
    if (sseRef.current) sseRef.current.close();
    const source = new EventSource(`/api/jobs/${encodeURIComponent(jobId)}/events`);
    sseRef.current = source;

    source.addEventListener("status", (ev) => {
      const payload = JSON.parse((ev as MessageEvent).data);
      setActiveJob((prev) => (prev ? { ...prev, ...payload } : prev));
    });
    source.addEventListener("log", (ev) => {
      const { line } = JSON.parse((ev as MessageEvent).data);
      setActiveJob((prev) => (prev ? { ...prev, logs: [...prev.logs, line] } : prev));
    });
    source.addEventListener("done", (ev) => {
      const finalJob = JSON.parse((ev as MessageEvent).data) as JobItem;
      setActiveJob(finalJob);
      source.close();
      sseRef.current = null;
      if (finalJob.status === "completed") {
        setStatus(`${finalJob.label} 已完成`);
        setError("");
      } else if (finalJob.status === "failed") {
        setError(finalJob.error || "处理失败");
      }
    });
    source.onerror = () => {
      source.close();
      sseRef.current = null;
    };
  }, []);

  const onSelect = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setError("");
    setStatus("");
    setGapRes(null);
    setPct(0);
    try {
      const item = await uploadWithProgress(file, setPct);
      setStatus(`已上传：${item.original_name}`);
      refresh(item.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "上传失败");
    } finally {
      setPct(null);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const startJob = async (kind: "quick_condense" | "demo" | "pipeline") => {
    setError("");
    setStatus("");
    try {
      const safeTarget = Math.min(300, Math.max(5, Number(targetSeconds) || 60));
      const job = await api.createJob({
        kind,
        upload_id: kind === "demo" ? undefined : selectedId || undefined,
        target_seconds: safeTarget,
      });
      setActiveJob({ ...job, logs: [] });
      subscribeJob(job.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "启动任务失败");
    }
  };

  const cancelJob = async () => {
    if (!activeJob) return;
    try {
      const updated = await api.cancelJob(activeJob.id);
      setActiveJob(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "中止失败");
    }
  };

  const runGapScan = async () => {
    if (!selectedId) return;
    setError("");
    setGapBusy(true);
    try {
      const res = await api.scanSilentGaps({ upload_id: selectedId, threshold: 8 });
      setGapRes(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "无旁白扫描失败");
    } finally {
      setGapBusy(false);
    }
  };

  const selectedUpload = uploads.find((u) => u.id === selectedId) || null;
  const isJobRunning = activeJob?.status === "running" || activeJob?.status === "queued";

  return (
    <div className="ambient-stage">
      <main className="mobile-upload-shell">
        <div className="mobile-top-bar">
          <div className="brand-title">
            <span className="brand-dot">
              <FilmStrip size={16} weight="fill" />
            </span>
            <span>VideoRemake</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {health?.queue && health.queue.running + health.queue.queued > 0 && (
              <span className="chip num">
                处理中 {health.queue.running + health.queue.queued}
              </span>
            )}
            <a href="/" className="btn compact" style={{ textDecoration: "none" }}>
              完整页面
            </a>
          </div>
        </div>

        {/* 1. Upload Card */}
        <div
          className="smart-dropzone"
          onClick={() => pct === null && inputRef.current?.click()}
        >
          <div style={{ fontSize: "1.12rem", fontWeight: 650 }}>从手机选择视频上传</div>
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
                <span>上传进度</span>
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
            <span style={{ fontWeight: 600, overflowWrap: "anywhere" }}>{status}</span>
          </div>
        )}

        {error && (
          <div
            className="card-inset"
            style={{ background: "var(--danger-bg)", color: "var(--danger-ink)" }}
          >
            <span style={{ overflowWrap: "anywhere" }}>{error}</span>
          </div>
        )}

        {/* 2. Direct Mobile Processing Panel */}
        <section className="panel">
          <div className="panel-head">
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <h2>手机直跑处理</h2>
              <InfoTip text="支持直接设定目标秒数并在服务器端队列并发调度，可对刚上传的视频执行快速浓缩预览、无旁白帧差扫描或离线流程验证。" />
            </div>
            <span className={`chip ${health?.mode === "full" ? "good" : ""}`}>
              {health?.mode === "full" ? "完整模型" : "CPU 就绪"}
            </span>
          </div>
          <div className="panel-body stack">
            {selectedUpload && (
              <div className="card-inset">
                <div className="card-inset-head">
                  <span>当前选中视频</span>
                  {selectedUpload.duration_s && (
                    <span className="num">{formatSeconds(selectedUpload.duration_s)}</span>
                  )}
                </div>
                <strong style={{ overflowWrap: "anywhere", fontSize: "0.95rem" }}>
                  {selectedUpload.original_name}
                </strong>
              </div>
            )}

            <div className="mobile-target-row">
              <span style={{ color: "var(--ink-2)", fontWeight: 600, fontSize: "0.9rem" }}>
                目标秒数
              </span>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                {TARGET_PRESETS.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    className={`btn compact num${targetSeconds === sec ? " primary" : ""}`}
                    onClick={() => setTargetSeconds(sec)}
                  >
                    {sec}秒
                  </button>
                ))}
                <input
                  type="number"
                  aria-label="自定义目标秒数"
                  className="input-box num"
                  style={{ width: 72, height: 34, padding: "0 10px" }}
                  min={5}
                  max={300}
                  value={targetSeconds}
                  onChange={(e) => setTargetSeconds(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="mobile-action-grid">
              <button
                type="button"
                className="btn primary"
                disabled={isJobRunning || !selectedUpload}
                onClick={() => startJob("quick_condense")}
              >
                <Scissors size={16} weight="bold" />
                一键快速浓缩
              </button>
              <button
                type="button"
                className="btn"
                disabled={isJobRunning}
                onClick={() => startJob("demo")}
              >
                <Play size={15} weight="fill" />
                离线快速验证
              </button>
              <button
                type="button"
                className="btn"
                disabled={gapBusy || !selectedUpload}
                onClick={runGapScan}
              >
                <Scan size={15} />
                {gapBusy ? "扫描中" : "无旁白扫描"}
              </button>
              {health?.mode === "full" && (
                <button
                  type="button"
                  className="btn"
                  disabled={isJobRunning || !selectedUpload}
                  onClick={() => startJob("pipeline")}
                >
                  完整模型重制
                </button>
              )}
            </div>
          </div>
        </section>

        {/* 3. Live Job Progress & Result Playback */}
        {activeJob && (
          <BorderTrailBox active={Boolean(isJobRunning)}>
            <section className="panel">
              <div className="panel-head">
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <h2>处理进度</h2>
                  <span
                    className={`chip ${
                      activeJob.status === "completed"
                        ? "good"
                        : activeJob.status === "failed"
                          ? "danger"
                          : activeJob.status === "running"
                            ? "solid"
                            : ""
                    }`}
                  >
                    {activeJob.status === "queued" && (activeJob.ahead_count ?? 0) > 0
                      ? `前面还有 ${activeJob.ahead_count} 个任务`
                      : activeJob.stage}
                  </span>
                </div>
                {isJobRunning && (
                  <button type="button" className="btn danger compact" onClick={cancelJob}>
                    <Stop size={14} weight="fill" />
                    中止
                  </button>
                )}
              </div>
              <div className="panel-body stack">
                {activeJob.status === "completed" && activeJob.preview_video_url && (
                  <div className="stack" style={{ gap: 10 }}>
                    <div className="video-stage" style={{ borderRadius: 14 }}>
                      <video
                        src={activeJob.preview_video_url}
                        controls
                        playsInline
                        preload="metadata"
                      />
                    </div>
                    <div style={{ display: "flex", gap: 10 }}>
                      <a
                        href={`${activeJob.preview_video_url}?download=1`}
                        download
                        className="btn primary"
                        style={{ flex: 1, textDecoration: "none" }}
                      >
                        <DownloadSimple size={15} />
                        下载浓缩成片
                      </a>
                      <a
                        href="/"
                        className="btn"
                        style={{ flex: 1, textDecoration: "none" }}
                      >
                        完整页面查看
                      </a>
                    </div>
                  </div>
                )}

                <div ref={logRef} className="log-terminal" style={{ maxHeight: 180 }}>
                  {activeJob.logs.length > 0 ? activeJob.logs.join("\n") : "任务已入队，等待执行"}
                </div>
              </div>
            </section>
          </BorderTrailBox>
        )}

        {/* 4. Live Silent-Gap Scan Result */}
        {gapRes && (
          <section className="panel">
            <div className="panel-head">
              <h2>画面变化扫描</h2>
              <span className="chip num">{gapRes.gaps.length} 段</span>
            </div>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>时间区间</th>
                    <th>变化度</th>
                    <th>判定</th>
                  </tr>
                </thead>
                <tbody>
                  {gapRes.gaps.map((g, i) => (
                    <tr key={i}>
                      <td className="num">
                        {formatTime(g.start_s)} 至 {formatTime(g.end_s)}
                      </td>
                      <td className="num" style={{ fontWeight: 700 }}>
                        {g.visual_change.toFixed(2)}
                      </td>
                      <td>
                        <span className={`chip ${g.recovered ? "good" : ""}`}>
                          {g.recovered ? "高变化" : "静止"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* 5. Uploaded Video Selector */}
        {uploads.length > 0 && (
          <section className="panel">
            <div className="panel-head">
              <h2>已上传视频</h2>
              <span className="chip num">{uploads.length}</span>
            </div>
            <div className="panel-body chrono-list">
              {uploads.map((u, idx) => {
                const selected = u.id === selectedId;
                const orderNum = uploads.length - idx;
                return (
                  <button
                    key={u.id}
                    type="button"
                    className="card-inset"
                    style={{
                      textAlign: "left",
                      borderColor: selected ? "var(--cta-bg)" : undefined,
                    }}
                    onClick={() => setSelectedId(u.id)}
                  >
                    <div className="card-inset-head">
                      <strong style={{ color: "var(--ink)", overflowWrap: "anywhere" }}>
                        #{orderNum} {u.original_name}
                      </strong>
                      {selected ? (
                        <span className="chip solid">已选</span>
                      ) : (
                        <span className="num">{formatClock(u.uploaded_at)}</span>
                      )}
                    </div>
                    <span className="num" style={{ fontSize: "0.84rem", color: "var(--ink-2)" }}>
                      {formatBytes(u.size_bytes)}
                      {u.duration_s ? ` ${formatSeconds(u.duration_s)}` : ""} {formatClock(u.uploaded_at)}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
