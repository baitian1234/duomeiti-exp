import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Play,
  Plus,
  QrCode,
  Shuffle,
  Stop,
  Trash,
  Wrench,
} from "@phosphor-icons/react";
import {
  api,
  formatBytes,
  formatSeconds,
  formatTime,
  humanSceneLabel,
  uploadWithProgress,
} from "../api";
import { BorderTrailBox, GlassSelect, SegmentedControl } from "../components/Primitives";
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
  onStartJob: (
    kind: "demo" | "demo_render" | "pipeline",
    uploadId?: string,
    targetSeconds?: number,
  ) => void;
  onCancelJob: (jobId: string) => void;
  onOpenRun: (runId: string) => void;
  onOpenQr: () => void;
  onToast: (msg: string, tone?: "default" | "error") => void;
}) {
  const [labTab, setLabTab] = useState<"gates" | "upload">("gates");

  const [sceneOrder, setSceneOrder] = useState<string[]>(() => detail.scenes.map((s) => s.id));
  const [chronoRes, setChronoRes] = useState<ChronologyResult | null>(null);
  const [chronoBusy, setChronoBusy] = useState(false);

  const [spokenInput, setSpokenInput] = useState("系统总质量公式：M = m1 + m2 + 4.5g");
  const [spokenRes, setSpokenRes] = useState<SpokenResult | null>(null);

  const [gapTarget, setGapTarget] = useState<string>("pilot");
  const [gapThreshold, setGapThreshold] = useState(10);
  const [gapRes, setGapRes] = useState<SilentGapResult | null>(null);
  const [gapBusy, setGapBusy] = useState(false);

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
    setGapRes(null);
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
    setChronoRes(null);
  };

  const injectInversion = async () => {
    if (sceneOrder.length < 2) return;
    const next = [...sceneOrder];
    if (next.length >= 4) {
      [next[1], next[3]] = [next[3], next[1]];
    } else {
      [next[0], next[next.length - 1]] = [next[next.length - 1], next[0]];
    }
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
      onToast(res.live_computed ? "已完成实时帧差扫描" : "已载入空档评估");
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
    <div style={{ display: "grid", gap: 22 }}>
      <div className="section-bar">
        <h1>实时实验</h1>
        <span className={`chip ${health?.mode === "full" ? "good" : ""}`}>
          {health?.mode === "full" ? "模型已就绪" : "CPU 演示"}
        </span>
      </div>

      <div className="lab-layout">
      <div className="stack">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <SegmentedControl
            ariaLabel="实验模式"
            value={labTab}
            onChange={setLabTab}
            options={[
              { value: "gates", label: "质量校验" },
              { value: "upload", label: "上传与运行" },
            ]}
          />
          <button type="button" className="btn compact" onClick={onOpenQr}>
            <QrCode size={16} />
            手机扫码
          </button>
        </div>

        {labTab === "gates" ? (
          <>
            <div className="panel">
              <div className="panel-head">
                <h2>时序约束沙盒</h2>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn compact"
                    onClick={injectInversion}
                    disabled={chronoBusy}
                  >
                    <Shuffle size={15} />
                    制造倒置
                  </button>
                  <button
                    type="button"
                    className="btn primary compact"
                    onClick={() => runChronoCheck(sceneOrder, false)}
                    disabled={chronoBusy}
                  >
                    校验顺序
                  </button>
                  {chronoRes && !chronoRes.valid && (
                    <button
                      type="button"
                      className="btn compact"
                      onClick={() => runChronoCheck(sceneOrder, true)}
                      disabled={chronoBusy}
                    >
                      <Wrench size={15} />
                      自动重排
                    </button>
                  )}
                </div>
              </div>
              <div className="panel-body stack">
                {chronoRes && (
                  <div
                    className="card-inset"
                    style={{
                      background: chronoRes.valid ? "var(--good-bg)" : "var(--danger-bg)",
                      borderColor: chronoRes.valid
                        ? "rgba(48, 209, 88, 0.35)"
                        : "rgba(255, 69, 58, 0.45)",
                    }}
                  >
                    <strong
                      style={{
                        color: chronoRes.valid ? "var(--good-ink)" : "var(--danger-ink)",
                        fontSize: "0.94rem",
                      }}
                    >
                      {chronoRes.message}
                    </strong>
                  </div>
                )}
                <div className="chrono-list" style={{ maxHeight: 280, overflow: "auto" }}>
                  {sceneOrder.map((sid, idx) => {
                    const sc = scenesById.get(sid);
                    if (!sc) return null;
                    return (
                      <div key={sid} className="chrono-row">
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ width: 30, height: 30 }}
                            aria-label="上移"
                            disabled={idx === 0}
                            onClick={() => moveScene(idx, -1)}
                          >
                            <ArrowUp size={14} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ width: 30, height: 30 }}
                            aria-label="下移"
                            disabled={idx === sceneOrder.length - 1}
                            onClick={() => moveScene(idx, 1)}
                          >
                            <ArrowDown size={14} />
                          </button>
                        </div>
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          <strong>{humanSceneLabel(sid)}</strong> {sc.narration}
                        </span>
                        <span className="num" style={{ color: "var(--ink-2)" }}>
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
                <h2>公式口语化</h2>
                {spokenRes && <span className="chip num">最短 {spokenRes.recommended_min_s} 秒</span>}
              </div>
              <div className="panel-body stack">
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {[
                    { label: "总质量公式", text: "系统总质量公式：M = m1 + m2 + 4.5g" },
                    { label: "速度时间曲线", text: "v-t 曲线斜率代表加速度 1.25 m/s²" },
                    { label: "小车质量读数", text: "外力 F = 0.5N 时小车质量 393.8g" },
                  ].map((sample) => (
                    <button
                      key={sample.label}
                      type="button"
                      className="btn compact"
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
                  <div className="card-inset">
                    <div className="card-inset-head">
                      <span>配音口播</span>
                      <span className={`chip ${spokenRes.changed ? "solid" : ""}`}>
                        {spokenRes.changed ? "已转换" : "一致"}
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
                <button
                  type="button"
                  className="btn primary compact"
                  onClick={runGapScan}
                  disabled={gapBusy}
                >
                  {gapBusy ? "扫描中" : "执行扫描"}
                </button>
              </div>
              <div className="panel-body stack">
                <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
                  <GlassSelect
                    ariaLabel="选择扫描视频"
                    align="left"
                    compact
                    value={gapTarget}
                    onChange={setGapTarget}
                    options={[
                      { value: "pilot", label: detail.summary.label },
                      ...uploads.map((u) => ({
                        value: u.id,
                        label: u.original_name,
                      })),
                    ]}
                  />
                  <label style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span>阈值</span>
                    <input
                      type="range"
                      min={4}
                      max={25}
                      step={1}
                      value={gapThreshold}
                      onChange={(e) => setGapThreshold(Number(e.target.value))}
                    />
                    <span className="num" style={{ fontWeight: 700 }}>
                      {gapThreshold}
                    </span>
                  </label>
                </div>

                {gapRes && (
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>区间</th>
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
            <div
              className={`smart-dropzone${dragOver ? " active" : ""}`}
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
              <div style={{ fontSize: "1.12rem", fontWeight: 600 }}>拖放 MP4 或 MOV 视频</div>
              <input
                ref={fileInputRef}
                type="file"
                accept="video/*,.mp4,.mov,.mkv,.webm"
                hidden
                onChange={(e) => handleFiles(e.target.files)}
              />
              {uploadPct !== null && (
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${uploadPct}%` }} />
                </div>
              )}
              <div className="dropzone-foot">
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <span className="icon-btn" style={{ width: 34, height: 34 }}>
                    <Plus size={16} />
                  </span>
                  <span className="chip">{uploads.length} 个已传视频</span>
                </div>
                <span className="circle-cta">
                  <ArrowUp size={18} weight="bold" />
                </span>
              </div>
            </div>

            {uploads.length > 0 && (
              <div className="panel">
                <div className="panel-head">
                  <h2>已上传视频</h2>
                </div>
                <div className="panel-body chrono-list">
                  {uploads.map((u) => (
                    <div
                      key={u.id}
                      className="chrono-row"
                      style={{
                        borderColor: selectedUpload === u.id ? "var(--ink)" : undefined,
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
                        <div className="num" style={{ fontSize: "0.84rem", color: "var(--ink-2)" }}>
                          {formatBytes(u.size_bytes)}
                          {u.duration_s ? ` ${formatSeconds(u.duration_s)}` : ""}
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
                        <Trash size={15} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="panel">
              <div className="panel-head">
                <h2>启动流水线</h2>
                <span className={`chip ${health?.mode === "full" ? "good" : ""}`}>
                  {health?.mode === "full" ? "模型已就绪" : "CPU 演示"}
                </span>
              </div>
              <div className="panel-body stack">
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn primary"
                    disabled={isJobRunning}
                    onClick={() => onStartJob("demo")}
                  >
                    <Play size={15} weight="fill" />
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
                    gap: 10,
                    alignItems: "center",
                    flexWrap: "wrap",
                    paddingTop: 12,
                    borderTop: "1px solid var(--line)",
                  }}
                >
                  <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span>目标秒数</span>
                    <input
                      type="number"
                      className="input-box num"
                      style={{ width: 88 }}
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
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <h2>任务监视器</h2>
              {activeJob && (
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
                  {activeJob.stage}
                </span>
              )}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              {isJobRunning && activeJob && (
                <button
                  type="button"
                  className="btn danger compact"
                  onClick={() => setCancelConfirm(true)}
                >
                  <Stop size={14} weight="fill" />
                  中止
                </button>
              )}
              {activeJob?.status === "completed" && activeJob.output_run_id && (
                <button
                  type="button"
                  className="btn primary compact"
                  onClick={() => onOpenRun(activeJob.output_run_id!)}
                >
                  在剧场查看
                </button>
              )}
            </div>
          </div>
          <div className="panel-body stack">
            {activeJob ? (
              <>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <strong>{activeJob.label}</strong>
                  <span className="chip mono">{activeJob.id}</span>
                </div>
                <div ref={terminalRef} className="log-terminal">
                  {activeJob.logs.length > 0 ? activeJob.logs.join("\n") : "等待输出"}
                </div>
              </>
            ) : (
              <div className="video-empty" style={{ minHeight: 280 }}>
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
    </div>
  );
}
