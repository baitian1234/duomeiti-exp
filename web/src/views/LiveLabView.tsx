import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Play,
  QrCode,
  Shuffle,
  Stop,
  Trash,
  UploadSimple,
  Wrench,
} from "@phosphor-icons/react";
import { api, formatBytes, formatSeconds, formatTime, humanSceneLabel, uploadWithProgress } from "../api";
import { BorderTrailBox, SegmentedControl } from "../components/Primitives";
import { ConfirmDialog } from "../components/Overlays";
import type {
  ChronologyResult,
  HealthInfo,
  JobItem,
  RunDetail,
  SilentGapResult,
  SpokenResult,
  UploadItem,
} from "../types";

export function LiveLabView({
  detail,
  health,
  uploads,
  activeJob,
  onUploadsChange,
  onStartJob,
  onCancelJob,
  onOpenRun,
  onOpenQr,
  onToast,
}: {
  detail: RunDetail;
  health: HealthInfo | null;
  uploads: UploadItem[];
  activeJob: JobItem | null;
  onUploadsChange: () => void;
  onStartJob: (kind: "demo" | "demo_render" | "pipeline", uploadId?: string, targetSeconds?: number) => void;
  onCancelJob: (jobId: string) => void;
  onOpenRun: (runId: string) => void;
  onOpenQr: () => void;
  onToast: (msg: string, tone?: "default" | "error") => void;
}) {
  const [labTab, setLabTab] = useState<"gates" | "upload">("gates");

  // Chronology sandbox
  const [sceneOrder, setSceneOrder] = useState<string[]>(() => detail.scenes.map((s) => s.id));
  const [chronoRes, setChronoRes] = useState<ChronologyResult | null>(null);
  const [chronoBusy, setChronoBusy] = useState(false);

  // Spoken normalizer
  const [spokenInput, setSpokenInput] = useState("系统总质量公式：M = m1 + m2 + 4.5g");
  const [spokenRes, setSpokenRes] = useState<SpokenResult | null>(null);

  // Silent gap scan
  const [gapTarget, setGapTarget] = useState<string>("pilot");
  const [gapThreshold, setGapThreshold] = useState(10);
  const [gapRes, setGapRes] = useState<SilentGapResult | null>(null);
  const [gapBusy, setGapBusy] = useState(false);

  // Uploads
  const [dragOver, setDragOver] = useState(false);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [selectedUpload, setSelectedUpload] = useState<string>("");
  const [targetSeconds, setTargetSeconds] = useState(60);
  const [deleteTarget, setDeleteTarget] = useState<UploadItem | null>(null);
  const [cancelConfirm, setCancelConfirm] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const terminalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSceneOrder(detail.scenes.map((s) => s.id));
    setChronoRes(null);
  }, [detail.summary.id, detail.scenes]);

  useEffect(() => {
    if (uploads.length > 0 && !uploads.some((u) => u.id === selectedUpload)) {
      setSelectedUpload(uploads[0].id);
    }
  }, [uploads, selectedUpload]);

  useEffect(() => {
    if (terminalRef.current) {
      terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
    }
  }, [activeJob?.logs.length]);

  useEffect(() => {
    api.normalizeSpoken(spokenInput).then(setSpokenRes).catch(() => {});
  }, [spokenInput]);

  const moveScene = (index: number, delta: number) => {
    const next = [...sceneOrder];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setSceneOrder(next);
  };

  const injectInversion = async () => {
    if (sceneOrder.length < 4) return;
    const next = [...sceneOrder];
    [next[1], next[3]] = [next[3], next[1]];
    setSceneOrder(next);
    await runChronoCheck(next, false);
  };

  const runChronoCheck = async (order = sceneOrder, autoFix = false) => {
    setChronoBusy(true);
    try {
      const res = await api.checkChronology(detail.summary.id, order, autoFix);
      setChronoRes(res);
      if (autoFix) {
        setSceneOrder(res.reordered.map((s) => s.id));
        onToast("已按原片时间自动重排");
      } else if (res.valid) {
        onToast("分镜时序校验通过");
      } else {
        onToast("检测到分镜顺序倒置", "error");
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : "校验失败", "error");
    } finally {
      setChronoBusy(false);
    }
  };

  const runGapScan = async () => {
    setGapBusy(true);
    try {
      const payload =
        gapTarget === "pilot"
          ? { run_id: detail.summary.id, threshold: gapThreshold }
          : { upload_id: gapTarget, threshold: gapThreshold };
      const res = await api.scanSilentGaps(payload);
      setGapRes(res);
      onToast(res.live_computed ? "已完成实时帧差扫描" : "已载入空档评估结果");
    } catch (err) {
      onToast(err instanceof Error ? err.message : "扫描失败", "error");
    } finally {
      setGapBusy(false);
    }
  };

  const handleFiles = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setUploadPct(0);
    try {
      const item = await uploadWithProgress(file, setUploadPct);
      onToast(`已上传 ${item.original_name}`);
      setSelectedUpload(item.id);
      onUploadsChange();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "上传失败", "error");
    } finally {
      setUploadPct(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.deleteUpload(deleteTarget.id);
      onToast(`已删除 ${deleteTarget.original_name}`);
      onUploadsChange();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "删除失败", "error");
    } finally {
      setDeleteTarget(null);
    }
  };

  const scenesById = new Map(detail.scenes.map((s) => [s.id, s]));
  const isJobRunning = activeJob?.status === "running" || activeJob?.status === "queued";

  return (
    <div className="lab-layout">
      <div style={{ display: "grid", gap: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <SegmentedControl
            ariaLabel="实验模式"
            value={labTab}
            onChange={setLabTab}
            options={[
              { value: "gates", label: "质量校验演练" },
              { value: "upload", label: "上传与运行" },
            ]}
          />
          <button type="button" className="btn" onClick={onOpenQr}>
            <QrCode size={15} />
            手机扫码传片
          </button>
        </div>

        {labTab === "gates" ? (
          <>
            <div className="panel">
              <div className="panel-head">
                <h2>时序约束沙盒</h2>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <button type="button" className="btn" onClick={injectInversion} disabled={chronoBusy}>
                    <Shuffle size={14} />
                    制造倒置
                  </button>
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() => runChronoCheck(sceneOrder, false)}
                    disabled={chronoBusy}
                  >
                    校验顺序
                  </button>
                  {chronoRes && !chronoRes.valid && (
                    <button
                      type="button"
                      className="btn"
                      onClick={() => runChronoCheck(sceneOrder, true)}
                      disabled={chronoBusy}
                    >
                      <Wrench size={14} />
                      自动重排
                    </button>
                  )}
                </div>
              </div>
              <div className="panel-body" style={{ display: "grid", gap: 10 }}>
                {chronoRes && (
                  <div
                    className="speech-box"
                    style={{
                      background: chronoRes.valid ? "var(--good-bg)" : "var(--danger-bg)",
                      color: chronoRes.valid ? "var(--good-ink)" : "var(--danger-ink)",
                    }}
                  >
                    <strong style={{ fontSize: "0.86rem" }}>{chronoRes.message}</strong>
                  </div>
                )}
                <div className="chrono-list" style={{ maxHeight: 268, overflow: "auto" }}>
                  {sceneOrder.map((sid, idx) => {
                    const sc = scenesById.get(sid);
                    if (!sc) return null;
                    return (
                      <div key={sid} className="chrono-row">
                        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ width: 26, height: 26 }}
                            aria-label="上移"
                            disabled={idx === 0}
                            onClick={() => moveScene(idx, -1)}
                          >
                            <ArrowUp size={13} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ width: 26, height: 26 }}
                            aria-label="下移"
                            disabled={idx === sceneOrder.length - 1}
                            onClick={() => moveScene(idx, 1)}
                          >
                            <ArrowDown size={13} />
                          </button>
                        </div>
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          <strong>{humanSceneLabel(sid)}</strong> {sc.narration}
                        </span>
                        <span className="mono" style={{ color: "var(--muted)", fontSize: "0.8rem" }}>
                          {formatSeconds(sc.source_start_s)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="panel">
              <div className="panel-head">
                <h2>公式口语化转换</h2>
                {spokenRes && (
                  <span className="chip mono">最短 {spokenRes.recommended_min_s} 秒</span>
                )}
              </div>
              <div className="panel-body speech-stack">
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {[
                    { label: "总质量公式", text: "系统总质量公式：M = m1 + m2 + 4.5g" },
                    { label: "速度时间曲线", text: "v-t 曲线斜率代表加速度 1.25 m/s²" },
                    { label: "小车质量读数", text: "外力 F = 0.5N 时小车质量 393.8g" },
                  ].map((sample) => (
                    <button
                      key={sample.label}
                      type="button"
                      className="btn"
                      style={{ minHeight: 28, fontSize: "0.8rem", padding: "3px 9px" }}
                      onClick={() => setSpokenInput(sample.text)}
                    >
                      {sample.label}
                    </button>
                  ))}
                </div>
                <textarea
                  className="textarea-box"
                  value={spokenInput}
                  onChange={(e) => setSpokenInput(e.target.value)}
                />
                {spokenRes && (
                  <div className="speech-box">
                    <div className="speech-box-head">
                      <span>配音口播输出</span>
                      <span className={`chip ${spokenRes.changed ? "accent" : ""}`}>
                        {spokenRes.changed ? "已转换" : "无需转换"}
                      </span>
                    </div>
                    <p>{spokenRes.spoken}</p>
                  </div>
                )}
              </div>
            </div>

            <div className="panel">
              <div className="panel-head">
                <h2>无旁白画面扫描</h2>
                <button type="button" className="btn primary" onClick={runGapScan} disabled={gapBusy}>
                  {gapBusy ? "扫描中" : "执行扫描"}
                </button>
              </div>
              <div className="panel-body speech-stack">
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                  <select
                    className="select-box"
                    value={gapTarget}
                    onChange={(e) => setGapTarget(e.target.value)}
                  >
                    <option value="pilot">{detail.summary.label}</option>
                    {uploads.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.original_name}
                      </option>
                    ))}
                  </select>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "0.84rem" }}>
                    <span>阈值</span>
                    <input
                      type="range"
                      min={4}
                      max={25}
                      step={1}
                      value={gapThreshold}
                      onChange={(e) => setGapThreshold(Number(e.target.value))}
                    />
                    <span className="mono">{gapThreshold}</span>
                  </label>
                </div>

                {gapRes && (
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
                          <td className="mono">
                            {formatTime(g.start_s)} 至 {formatTime(g.end_s)}
                          </td>
                          <td className="mono">{g.visual_change.toFixed(2)}</td>
                          <td>
                            <span className={`chip ${g.recovered ? "good" : ""}`}>
                              {g.recovered ? "纳入候选" : "过滤"}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="panel">
              <div className="panel-head">
                <h2>上传本地视频</h2>
                <span className="chip">{uploads.length} 个文件</span>
              </div>
              <div className="panel-body speech-stack">
                <div
                  className={`dropzone${dragOver ? " active" : ""}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(false);
                    handleFiles(e.dataTransfer.files);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <UploadSimple size={24} />
                  <strong>拖放或选择 MP4 / MOV 视频</strong>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="video/*,.mp4,.mov,.mkv,.webm"
                    hidden
                    onChange={(e) => handleFiles(e.target.files)}
                  />
                </div>

                {uploadPct !== null && (
                  <div style={{ display: "grid", gap: 6 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.82rem" }}>
                      <span>正在上传</span>
                      <span className="mono">{uploadPct}%</span>
                    </div>
                    <div className="progress-track">
                      <div className="progress-fill" style={{ width: `${uploadPct}%` }} />
                    </div>
                  </div>
                )}

                {uploads.length > 0 && (
                  <div className="chrono-list">
                    {uploads.map((u) => (
                      <div
                        key={u.id}
                        className="chrono-row"
                        style={{
                          borderColor: selectedUpload === u.id ? "var(--accent)" : undefined,
                          cursor: "pointer",
                        }}
                        onClick={() => setSelectedUpload(u.id)}
                      >
                        <input
                          type="radio"
                          name="selected-upload"
                          checked={selectedUpload === u.id}
                          onChange={() => setSelectedUpload(u.id)}
                        />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 650, overflow: "hidden", textOverflow: "ellipsis" }}>
                            {u.original_name}
                          </div>
                          <div className="mono" style={{ fontSize: "0.76rem", color: "var(--muted)" }}>
                            {formatBytes(u.size_bytes)}
                            {u.duration_s ? ` ${formatSeconds(u.duration_s)}` : ""}
                            {u.width && u.height ? ` ${u.width}×${u.height}` : ""}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label="删除"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleteTarget(u);
                          }}
                        >
                          <Trash size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="panel">
              <div className="panel-head">
                <h2>启动流水线任务</h2>
                <span className={`chip ${health?.mode === "full" ? "good" : "accent"}`}>
                  {health?.mode === "full" ? "模型已就绪" : "CPU 演示模式"}
                </span>
              </div>
              <div className="panel-body speech-stack">
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn primary"
                    disabled={isJobRunning}
                    onClick={() => onStartJob("demo")}
                  >
                    <Play size={14} weight="fill" />
                    离线快速验证
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={isJobRunning}
                    onClick={() => onStartJob("demo_render")}
                  >
                    打包渲染素材
                  </button>
                </div>

                <div
                  style={{
                    display: "flex",
                    gap: 8,
                    alignItems: "center",
                    flexWrap: "wrap",
                    paddingTop: 10,
                    borderTop: "1px solid var(--subtle-line)",
                  }}
                >
                  <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.84rem" }}>
                    <span>目标秒数</span>
                    <input
                      type="number"
                      className="input-box mono"
                      style={{ width: 82, minHeight: 34 }}
                      min={15}
                      max={300}
                      value={targetSeconds}
                      onChange={(e) => setTargetSeconds(Number(e.target.value))}
                    />
                  </label>
                  <button
                    type="button"
                    className="btn"
                    disabled={isJobRunning || !selectedUpload || health?.mode !== "full"}
                    onClick={() => onStartJob("pipeline", selectedUpload, targetSeconds)}
                  >
                    运行选中视频
                  </button>
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      <BorderTrailBox active={Boolean(isJobRunning)}>
        <div className="panel">
          <div className="panel-head">
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <h2>任务监视器</h2>
              {activeJob && (
                <span
                  className={`chip ${
                    activeJob.status === "completed"
                      ? "good"
                      : activeJob.status === "failed"
                        ? "danger"
                        : activeJob.status === "running"
                          ? "accent"
                          : ""
                  }`}
                >
                  {activeJob.stage}
                </span>
              )}
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              {isJobRunning && activeJob && (
                <button type="button" className="btn danger" onClick={() => setCancelConfirm(true)}>
                  <Stop size={14} weight="fill" />
                  中止
                </button>
              )}
              {activeJob?.status === "completed" && activeJob.output_run_id && (
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => onOpenRun(activeJob.output_run_id!)}
                >
                  在剧场查看
                </button>
              )}
            </div>
          </div>
          <div className="panel-body speech-stack">
            {activeJob ? (
              <>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.84rem" }}>
                  <strong>{activeJob.label}</strong>
                  <span className="mono" style={{ color: "var(--muted)" }}>
                    {activeJob.id}
                  </span>
                </div>
                <div ref={terminalRef} className="log-terminal">
                  {activeJob.logs.length > 0 ? activeJob.logs.join("\n") : "等待输出"}
                </div>
              </>
            ) : (
              <div className="video-empty" style={{ minHeight: 240 }}>
                <span>尚未启动后台任务</span>
              </div>
            )}
          </div>
        </div>
      </BorderTrailBox>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="删除视频"
        message={deleteTarget ? `确认移除「${deleteTarget.original_name}」吗？` : ""}
        confirmLabel="删除"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
      />

      <ConfirmDialog
        open={cancelConfirm}
        title="中止任务"
        message="正在执行的流水线进程将被立即终止。"
        confirmLabel="中止任务"
        danger
        onCancel={() => setCancelConfirm(false)}
        onConfirm={() => {
          setCancelConfirm(false);
          if (activeJob) onCancelJob(activeJob.id);
        }}
      />
    </div>
  );
}
