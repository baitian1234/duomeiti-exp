import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  DownloadSimple,
  Play,
  Plus,
  QrCode,
  Scissors,
  Shuffle,
  Stop,
  Trash,
  Wrench,
  X,
} from "@phosphor-icons/react";
import {
  api,
  formatBytes,
  formatSeconds,
  formatTime,
  humanSceneLabel,
  uploadWithProgress,
} from "../api";
import { BorderTrailBox, GlassSelect, InfoTip, SegmentedControl } from "../components/Primitives";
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

export type LabMode = "chronology" | "spoken" | "gaps" | "upload";

export function LiveLabView({
  detail,
  health,
  uploads,
  activeJob,
  initialMode = "chronology",
  onModeChange,
  onUploadsChange,
  onStartJob,
  onCancelJob,
  onDismissJob,
  onOpenRun,
  onOpenQr,
  onToast,
}: {
  detail: RunDetail;
  health: HealthInfo | null;
  uploads: UploadItem[];
  activeJob: JobItem | null;
  initialMode?: LabMode;
  onModeChange?: (mode: LabMode) => void;
  onUploadsChange: () => void;
  onStartJob: (
    kind: "demo" | "demo_render" | "quick_condense" | "pipeline",
    uploadId?: string,
    targetSeconds?: number,
  ) => void;
  onCancelJob: (jobId: string) => void;
  onDismissJob: () => void;
  onOpenRun: (runId: string) => void;
  onOpenQr: () => void;
  onToast: (msg: string, tone?: "default" | "error") => void;
}) {
  const [labMode, setLabModeState] = useState<LabMode>(initialMode);

  useEffect(() => {
    setLabModeState(initialMode);
  }, [initialMode]);

  const setLabMode = (next: LabMode) => {
    setLabModeState(next);
    onModeChange?.(next);
  };

  const [sceneOrder, setSceneOrder] = useState<string[]>(() => detail.scenes.map((s) => s.id));
  const [chronoRes, setChronoRes] = useState<ChronologyResult | null>(null);
  const [chronoBusy, setChronoBusy] = useState(false);

  const [spokenInput, setSpokenInput] = useState("M = m1 + m2 + 4.5g");
  const [spokenRes, setSpokenRes] = useState<SpokenResult | null>(null);

  const [gapTarget, setGapTarget] = useState<string>("pilot");
  const [gapThreshold, setGapThreshold] = useState(8);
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
    <div className="page-stack">
      <div className="section-bar">
        <h1>实时实验</h1>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            flexWrap: "wrap",
            maxWidth: "100%",
            minWidth: 0,
          }}
        >
          <SegmentedControl
            ariaLabel="实验工具"
            value={labMode}
            onChange={setLabMode}
            options={[
              { value: "chronology", label: "时序沙盒" },
              { value: "spoken", label: "公式口语化" },
              { value: "gaps", label: "无旁白扫描" },
              { value: "upload", label: "上传与运行" },
            ]}
          />
          <button type="button" className="btn compact" onClick={onOpenQr}>
            <QrCode size={15} />
            手机扫码
          </button>
        </div>
      </div>

      {/* Single Centered Card When Idle; Equal-Height Split Only When a Task Exists */}
      <div className={activeJob ? "lab-layout" : "lab-single"}>
        <div>
          {labMode === "chronology" && (
            <div className="panel">
              <div className="panel-head">
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <h2>时序约束沙盒</h2>
                  <InfoTip text="直接调用后端 validate_scene_chronology 与 reorder_scenes_chronologically，实时演示倒置拦截与确定性重排。" />
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn compact"
                    onClick={injectInversion}
                    disabled={chronoBusy}
                  >
                    <Shuffle size={14} />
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
                      <Wrench size={14} />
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
                      background: chronoRes.valid ? "var(--mint-bg)" : "var(--coral-bg)",
                      borderColor: chronoRes.valid
                        ? "rgba(110, 214, 181, 0.3)"
                        : "rgba(229, 122, 109, 0.4)",
                    }}
                  >
                    <strong style={{ color: chronoRes.valid ? "var(--mint)" : "var(--coral)" }}>
                      {chronoRes.message}
                    </strong>
                  </div>
                )}
                <div className="chrono-list">
                  {sceneOrder.map((sid, idx) => {
                    const sc = scenesById.get(sid);
                    if (!sc) return null;
                    return (
                      <div key={sid} className="chrono-row">
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ width: 28, height: 28 }}
                            aria-label="上移"
                            disabled={idx === 0}
                            onClick={() => moveScene(idx, -1)}
                          >
                            <ArrowUp size={13} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ width: 28, height: 28 }}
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
                        <span className="num" style={{ color: "var(--ink-3)" }}>
                          {formatSeconds(sc.source_start_s)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {labMode === "spoken" && (
            <div className="panel">
              <div className="panel-head">
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <h2>公式口语化转换</h2>
                  <InfoTip text="实时调用后端 normalize_spoken_text，将数学公式、坐标轴与物理单位转换为适合配音的自然中文。" />
                </div>
                {spokenRes && <span className="chip num">最短 {spokenRes.recommended_min_s} 秒</span>}
              </div>
              <div className="panel-body stack">
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {[
                    { label: "总质量公式", text: "M = m1 + m2 + 4.5g" },
                    { label: "速度时间图", text: "v-t 关系图" },
                    { label: "数值与单位", text: "0.5kg、12cm" },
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
                      <span>配音口播输出</span>
                      <span className={`chip ${spokenRes.changed ? "lavender" : ""}`}>
                        {spokenRes.changed ? "已转换" : "一致"}
                      </span>
                    </div>
                    <p>{spokenRes.spoken}</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {labMode === "gaps" && (
            <div className="panel">
              <div className="panel-head">
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <h2>无旁白画面扫描</h2>
                  <InfoTip text="默认阈值 8.0，支持对当前案例或手机/本地新上传视频实时执行灰度帧差扫描。" />
                </div>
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
                    <span style={{ color: "var(--ink-3)", fontSize: "var(--t-meta)" }}>阈值</span>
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
                  <div className="table-scroll">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>区间</th>
                          <th>变化度</th>
                          <th>结果</th>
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
                                {g.recovered ? "补回候选" : "过滤"}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {labMode === "upload" && (
            <div className="stack">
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
                <div style={{ fontSize: "1.06rem", fontWeight: 650 }}>拖放或选择 MP4 / MOV 视频</div>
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
                    <span className="icon-btn" style={{ width: 32, height: 32 }}>
                      <Plus size={15} />
                    </span>
                    <span className="chip">{uploads.length} 个已传视频</span>
                  </div>
                  <span className="circle-cta">
                    <ArrowUp size={17} weight="bold" />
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
                          borderColor: selectedUpload === u.id ? "var(--lavender)" : undefined,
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
                          <div style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis" }}>
                            {u.original_name}
                          </div>
                          <div className="num" style={{ fontSize: "var(--t-meta)", color: "var(--ink-3)" }}>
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
                          <Trash size={14} />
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
                      gap: 10,
                      alignItems: "center",
                      flexWrap: "wrap",
                      paddingTop: 12,
                      borderTop: "1px solid var(--line)",
                    }}
                  >
                    <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ color: "var(--ink-3)", fontSize: "var(--t-meta)" }}>目标秒数</span>
                      <input
                        type="number"
                        className="input-box num"
                        style={{ width: 84 }}
                        min={5}
                        max={300}
                        value={targetSeconds}
                        onChange={(e) => setTargetSeconds(Number(e.target.value))}
                      />
                    </label>
                    <button
                      type="button"
                      className="btn primary"
                      disabled={isJobRunning || !selectedUpload}
                      onClick={() => onStartJob("quick_condense", selectedUpload, targetSeconds)}
                    >
                      <Scissors size={14} weight="bold" />
                      快速浓缩选中视频
                    </button>
                    <button
                      type="button"
                      className="btn"
                      disabled={isJobRunning || !selectedUpload || health?.mode !== "full"}
                      onClick={() => onStartJob("pipeline", selectedUpload, targetSeconds)}
                    >
                      完整模型重制
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {activeJob && (
          <BorderTrailBox active={Boolean(isJobRunning)}>
            <div className="panel">
              <div className="panel-head">
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <h2>任务监视器</h2>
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
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  {isJobRunning && (
                    <button
                      type="button"
                      className="btn danger compact"
                      onClick={() => setCancelConfirm(true)}
                    >
                      <Stop size={14} weight="fill" />
                      中止
                    </button>
                  )}
                  {activeJob.status === "completed" && activeJob.preview_video_url && (
                    <a
                      href={`${activeJob.preview_video_url}?download=1`}
                      download
                      className="btn compact"
                      style={{ textDecoration: "none" }}
                    >
                      <DownloadSimple size={14} />
                      下载成片
                    </a>
                  )}
                  {activeJob.status === "completed" && activeJob.output_run_id && (
                    <button
                      type="button"
                      className="btn primary compact"
                      onClick={() => onOpenRun(activeJob.output_run_id!)}
                    >
                      在剧场查看
                    </button>
                  )}
                  {!isJobRunning && (
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 32, height: 32 }}
                      aria-label="关闭任务面板"
                      onClick={onDismissJob}
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
              </div>
              <div className="panel-body stack">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <strong>{activeJob.label}</strong>
                  <span className="chip mono">{activeJob.id}</span>
                </div>
                <div ref={terminalRef} className="log-terminal">
                  {activeJob.logs.length > 0 ? activeJob.logs.join("\n") : "等待输出"}
                </div>
              </div>
            </div>
          </BorderTrailBox>
        )}
      </div>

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
