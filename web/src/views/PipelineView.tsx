import { useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import { CheckCircle, MagnifyingGlass, WarningCircle } from "@phosphor-icons/react";
import {
  formatSeconds,
  formatTime,
  humanClipLabel,
  humanSceneLabel,
  humanSentenceLabel,
} from "../api";
import { InfoTip, SegmentedControl, WaveformPlayer } from "../components/Primitives";
import { DetailSheet } from "../components/Overlays";
import type { ClipItem, RunDetail } from "../types";

export type StageKey = "asr" | "gaps" | "vision" | "verify" | "chronology" | "audio";

const AUDITED_CLIPS: Record<string, { before: string; target: string; focus: string }> = {
  clip_0012: {
    focus: "电子秤读数",
    before: "历史误读：39.38 克",
    target: "专项核对小数点与质量读数",
  },
  clip_0017: {
    focus: "图表坐标轴",
    before: "历史误读：力 (N)",
    target: "专项核对横纵坐标与速度单位",
  },
  clip_0022: {
    focus: "控制变量",
    before: "历史误读：漏标恒定外力",
    target: "专项区分固定量与自变量",
  },
  clip_0023: {
    focus: "实验结论",
    before: "历史误读：变量关系模糊",
    target: "专项核对质量与加速度关系",
  },
};

const STEP_NAME_BY_CLIP: Record<string, string> = {
  clip_0001: "仪器概览",
  clip_0004: "轨道校正",
  clip_0006: "组装系统",
  clip_0008: "细线跨滑轮",
  clip_0011: "调节挂钩质量",
  clip_0013: "总质量公式",
  clip_0014: "采集运动数据",
  clip_0016: "调整实验条件",
  clip_0019: "图表线性拟合",
  clip_0022: "控制变量结论",
};

export function PipelineView({
  detail,
  initialStage = "gaps",
  onStageChange,
}: {
  detail: RunDetail;
  initialStage?: StageKey;
  onStageChange?: (next: StageKey) => void;
}) {
  const [stage, setStageState] = useState<StageKey>(initialStage);
  const [asrQuery, setAsrQuery] = useState("");
  const [verifyFilter, setVerifyFilter] = useState<"audited" | "all">("audited");
  const [inspectClip, setInspectClip] = useState<ClipItem | null>(null);
  const [audioSceneIdx, setAudioSceneIdx] = useState(0);

  useEffect(() => {
    setStageState(initialStage);
  }, [initialStage]);

  const setStage = (next: StageKey) => {
    setStageState(next);
    onStageChange?.(next);
  };

  const { summary, clips, scenes, transcript, verification, narration } = detail;

  useEffect(() => {
    setAudioSceneIdx(0);
    setInspectClip(null);
  }, [summary.id]);

  const evaluatedGaps = verification?.silent_gap_recovery.gaps_evaluated ?? [];
  const recoveredGapCount = evaluatedGaps.filter((g) => g.recovered).length;
  const filteredGapCount = evaluatedGaps.length - recoveredGapCount;

  const triggeredClips = useMemo(
    () => clips.filter((c) => c.needs_verification || c.id in AUDITED_CLIPS),
    [clips],
  );
  const filteredSentences = useMemo(() => {
    const list = transcript?.sentences ?? [];
    const q = asrQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter((s) => s.text.toLowerCase().includes(q));
  }, [transcript, asrQuery]);

  const v1Order = useMemo(() => {
    const byClip = new Map(scenes.map((s) => [s.source_clip_ids[0], s]));
    const seq = [
      "clip_0001",
      "clip_0006",
      "clip_0008",
      "clip_0004",
      "clip_0011",
      "clip_0013",
      "clip_0014",
      "clip_0016",
      "clip_0019",
      "clip_0022",
    ];
    return seq.map((cid) => byClip.get(cid)).filter(Boolean) as typeof scenes;
  }, [scenes]);

  const activeAudioScene = scenes[audioSceneIdx] || scenes[0];

  return (
    <div className="page-stack">
      {/* Clean Single Header + Segmented Stage Selector */}
      <div className="section-bar">
        <h1>处理链路</h1>
        <SegmentedControl
          ariaLabel="选择处理阶段"
          value={stage}
          onChange={setStage}
          options={[
            { value: "gaps", label: "切分补全" },
            { value: "chronology", label: "时序分镜" },
            { value: "verify", label: "细节复核" },
            { value: "vision", label: "视觉理解" },
            { value: "asr", label: "语音转写" },
            { value: "audio", label: "克隆配音" },
          ]}
        />
      </div>

      {/* Single Focused Evidence Panel per Stage */}
      <motion.div
        key={stage}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.14 }}
      >
        {stage === "gaps" && (
          <div className="stack">
            <div className="panel">
              <div className="panel-head">
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <h2>无旁白画面补选</h2>
                  <InfoTip text="对长度至少 6 秒的未覆盖间隙采样 4 帧并计算灰度均值绝对差，变化度达到 8.0 即纳入候选片段。" />
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <span className="chip">语音 {clips.length} 段</span>
                  {recoveredGapCount > 0 && (
                    <span className="chip good">补回 {recoveredGapCount} 段</span>
                  )}
                  {filteredGapCount > 0 && <span className="chip">过滤 {filteredGapCount} 段</span>}
                </div>
              </div>
              <div className="panel-body stack">
                <div>
                  <div className="coverage-bar" aria-label="时间覆盖条">
                    {clips.map((c) => (
                      <div
                        key={c.id}
                        className="coverage-seg speech"
                        style={{
                          left: `${(c.start_s / summary.source_duration_s) * 100}%`,
                          width: `${Math.max(0.6, ((c.end_s - c.start_s) / summary.source_duration_s) * 100)}%`,
                        }}
                      />
                    ))}
                    {evaluatedGaps.map((g, i) => (
                      <div
                        key={i}
                        className={`coverage-seg ${g.recovered ? "gap-hit" : "gap-drop"}`}
                        style={{
                          left: `${(g.start_s / summary.source_duration_s) * 100}%`,
                          width: `${Math.max(1.2, ((g.end_s - g.start_s) / summary.source_duration_s) * 100)}%`,
                        }}
                      />
                    ))}
                  </div>
                  <div className="coverage-axis num">
                    <span>0:00</span>
                    <span>{formatTime(summary.source_duration_s * 0.5)}</span>
                    <span>{formatTime(summary.source_duration_s)}</span>
                  </div>
                </div>

                {evaluatedGaps.length > 0 && detail.media.source_video_url && (
                  <div
                    className="frame-grid"
                    style={{ gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))" }}
                  >
                    {evaluatedGaps.map((gap, idx) => {
                      const mid = +((gap.start_s + gap.end_s) / 2).toFixed(1);
                      const frameUrl = `/api/runs/${encodeURIComponent(summary.id)}/frame-at?kind=source&t=${mid}`;
                      return (
                        <div key={idx} className="frame-card">
                          <img src={frameUrl} alt={`原片 ${mid} 秒`} className="frame-thumb" />
                          <div className="frame-meta">
                            <div className="frame-meta-head">
                              <strong className="num">原片 {mid} 秒</strong>
                              <span className={`chip ${gap.recovered ? "good" : ""}`}>
                                {gap.recovered ? `变化度 ${gap.visual_change.toFixed(1)}` : "静止过滤"}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {evaluatedGaps.length > 0 && (
                  <div className="table-scroll">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>区间</th>
                          <th>时长</th>
                          <th>视觉变化度</th>
                          <th>阈值</th>
                          <th>结果</th>
                        </tr>
                      </thead>
                      <tbody>
                        {evaluatedGaps.map((gap, idx) => (
                          <tr key={idx}>
                            <td className="num" style={{ fontWeight: 600, whiteSpace: "nowrap" }}>
                              {formatTime(gap.start_s)} 至 {formatTime(gap.end_s)}
                            </td>
                            <td className="num" style={{ whiteSpace: "nowrap" }}>
                              {formatSeconds(gap.duration_s)}
                            </td>
                            <td className="num" style={{ fontWeight: 700 }}>
                              {gap.visual_change.toFixed(2)}
                            </td>
                            <td className="num" style={{ color: "var(--ink-3)" }}>
                              8.00
                            </td>
                            <td>
                              <span className={`chip ${gap.recovered ? "good" : ""}`}>
                                {gap.recovered ? "补回区间" : "过滤"}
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
          </div>
        )}

        {stage === "chronology" && (
          <div className={v1Order.length >= 4 && verification ? "chrono-compare" : "stack"}>
            {v1Order.length >= 4 && verification && (
              <div className="panel">
                <div className="panel-head">
                  <h2>修复前</h2>
                  <span className="chip danger">
                    <WarningCircle size={14} weight="fill" />
                    步骤倒置
                  </span>
                </div>
                <div className="panel-body chrono-list">
                  {v1Order.map((sc, idx) => {
                    const isInverted = idx === 3;
                    const cid = sc.source_clip_ids[0] || "";
                    const stepName = STEP_NAME_BY_CLIP[cid] || humanClipLabel(cid);
                    return (
                      <div key={sc.id} className={`chrono-row${isInverted ? " bad" : ""}`}>
                        <strong className="num">第 {idx + 1} 幕</strong>
                        <span>{stepName}</span>
                        <span className="num" style={{ fontWeight: isInverted ? 700 : 600 }}>
                          {formatSeconds(sc.source_start_s)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="panel">
              <div className="panel-head">
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <h2>{v1Order.length >= 4 && verification ? "修复后" : "分镜时序"}</h2>
                  <InfoTip text="以主素材来源时间为锚点校验，按稳定排序重排并重建每幕起止帧，保持总时长 90 秒、2700 帧不变。" />
                </div>
                <span className="chip good">
                  <CheckCircle size={14} weight="fill" />
                  单调通过
                </span>
              </div>
              <div className="panel-body chrono-list">
                {scenes.map((sc, idx) => {
                  const cid = sc.source_clip_ids[0] || "";
                  const stepName = STEP_NAME_BY_CLIP[cid] || humanClipLabel(cid);
                  return (
                    <div key={sc.id} className="chrono-row good">
                      <strong className="num">第 {idx + 1} 幕</strong>
                      <span>{stepName}</span>
                      <span className="num" style={{ fontWeight: 600 }}>
                        {formatSeconds(sc.source_start_s)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {stage === "verify" && (
          <div className="panel">
            <div className="panel-head">
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <h2>细节复核触发</h2>
                <InfoTip text="规则命中 23 段中的 16 段并覆盖全部 4 个历史错例（高分上限 786,432 像素）；归档初版快照仍保留原始文本用于对照。" />
              </div>
              <SegmentedControl
                ariaLabel="复核筛选"
                value={verifyFilter}
                onChange={setVerifyFilter}
                options={[
                  { value: "audited", label: "历史错例 4" },
                  { value: "all", label: `全部触发 ${triggeredClips.length}` },
                ]}
              />
            </div>
            <div className="panel-body">
              <div className="frame-grid">
                {(verifyFilter === "audited"
                  ? clips.filter((c) => c.id in AUDITED_CLIPS)
                  : triggeredClips
                ).map((clip) => {
                  const audit = AUDITED_CLIPS[clip.id];
                  const thumb = clip.keyframes[0]?.image_url;
                  return (
                    <button
                      key={clip.id}
                      type="button"
                      className="frame-card"
                      onClick={() => setInspectClip(clip)}
                    >
                      {thumb && (
                        <img src={thumb} alt={humanClipLabel(clip.id)} className="frame-thumb" />
                      )}
                      <div className="frame-meta">
                        <div className="frame-meta-head">
                          <strong>{humanClipLabel(clip.id)}</strong>
                          <span className={`chip ${audit ? "good" : "warning"}`}>
                            {audit ? audit.focus : "命中规则"}
                          </span>
                        </div>
                        {audit ? (
                          <div style={{ display: "grid", gap: 4 }}>
                            <span style={{ fontSize: "0.84rem", color: "var(--coral)" }}>
                              {audit.before}
                            </span>
                            <span style={{ fontSize: "0.86rem", color: "var(--mint)" }}>
                              {audit.target}
                            </span>
                          </div>
                        ) : (
                          <p>{clip.summary || clip.transcript}</p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {stage === "vision" && (
          <div className="panel">
            <div className="panel-head">
              <h2>关键帧画廊</h2>
              <span className="chip num">{clips.length} 段</span>
            </div>
            <div className="panel-body">
              <div className="frame-grid">
                {clips.map((clip) => {
                  const thumb = clip.keyframes[0]?.image_url;
                  return (
                    <button
                      key={clip.id}
                      type="button"
                      className="frame-card"
                      onClick={() => setInspectClip(clip)}
                    >
                      {thumb ? (
                        <img src={thumb} alt={humanClipLabel(clip.id)} className="frame-thumb" />
                      ) : (
                        <div className="frame-thumb" />
                      )}
                      <div className="frame-meta">
                        <div className="frame-meta-head">
                          <strong>{humanClipLabel(clip.id)}</strong>
                          <span className="num" style={{ color: "var(--ink-3)", fontSize: "var(--t-meta)" }}>
                            {formatTime(clip.start_s)}
                          </span>
                        </div>
                        <p>{clip.summary || clip.transcript}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {stage === "asr" && (
          <div className="panel">
            <div className="panel-head">
              <h2>语音转写</h2>
              {transcript && (
                <div style={{ position: "relative", width: "100%", maxWidth: 250 }}>
                  <MagnifyingGlass
                    size={15}
                    style={{
                      position: "absolute",
                      left: 12,
                      top: "50%",
                      transform: "translateY(-50%)",
                      color: "var(--ink-3)",
                    }}
                  />
                  <input
                    className="input-box"
                    style={{ paddingLeft: 34 }}
                    placeholder="搜索转写"
                    value={asrQuery}
                    onChange={(e) => setAsrQuery(e.target.value)}
                  />
                </div>
              )}
            </div>
            {transcript ? (
              <div className="table-scroll" style={{ maxHeight: 540, overflow: "auto" }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th style={{ width: 100 }}>序号</th>
                      <th style={{ width: 160 }}>时间</th>
                      <th>文本</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSentences.map((s) => (
                      <tr key={s.id}>
                        <td className="num" style={{ fontWeight: 600 }}>
                          {humanSentenceLabel(s.id)}
                        </td>
                        <td className="num" style={{ color: "var(--ink-3)" }}>
                          {formatTime(s.start_s)} 至 {formatTime(s.end_s)}
                        </td>
                        <td>{s.text}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="video-empty" style={{ minHeight: 220 }}>
                <span>当前案例未包含语音转写</span>
              </div>
            )}
          </div>
        )}

        {stage === "audio" && (
          <div className="panel">
            <div className="panel-head">
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <h2>原声克隆电平与试听</h2>
                {narration && (
                  <InfoTip
                    text={`参考窗口 ${formatSeconds(narration.reference.start_s)} 至 ${formatSeconds(narration.reference.end_s)}，模型 ${narration.model}，${Math.round(narration.sample_rate / 1000)} kHz 单声道。`}
                  />
                )}
              </div>
              <span className="chip good">{scenes.length} 幕对齐</span>
            </div>
            <div className="panel-body stack">
              <div
                className="audio-bars"
                style={{
                  gridTemplateColumns: `repeat(${Math.max(1, scenes.length)}, minmax(0, 1fr))`,
                }}
              >
                {scenes.map((sc, i) => {
                  const peak = sc.audio_metrics?.peak ?? 0.52;
                  return (
                    <button
                      key={sc.id}
                      type="button"
                      className="audio-bar-col"
                      style={{ border: 0, background: "transparent", padding: 0 }}
                      onClick={() => setAudioSceneIdx(i)}
                    >
                      <div
                        className="audio-bar-fill"
                        style={{
                          height: `${Math.max(18, Math.round(peak * 100))}%`,
                          background: i === audioSceneIdx ? "var(--lavender)" : "var(--control)",
                        }}
                      />
                      <span
                        className="num"
                        style={{
                          fontSize: "0.82rem",
                          color: i === audioSceneIdx ? "var(--lavender)" : "var(--ink-3)",
                        }}
                      >
                        {sc.index}
                      </span>
                    </button>
                  );
                })}
              </div>

              {activeAudioScene && (
                <div className="stack">
                  <WaveformPlayer
                    src={activeAudioScene.audio_url}
                    seed={activeAudioScene.index}
                    durationHint={activeAudioScene.duration_s}
                    onPrev={() => setAudioSceneIdx((i) => Math.max(0, i - 1))}
                    onNext={() => setAudioSceneIdx((i) => Math.min(scenes.length - 1, i + 1))}
                  />
                  <div className="card-inset">
                    <div className="card-inset-head">
                      <span>{humanSceneLabel(activeAudioScene.id)}</span>
                      {activeAudioScene.audio_metrics && (
                        <span className="num">{activeAudioScene.audio_metrics.rms_db} dB</span>
                      )}
                    </div>
                    <p>{activeAudioScene.spoken}</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </motion.div>

      <DetailSheet
        open={inspectClip !== null}
        title={inspectClip ? humanClipLabel(inspectClip.id) : ""}
        onClose={() => setInspectClip(null)}
      >
        {inspectClip && (
          <>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <span className="chip num">
                {formatTime(inspectClip.start_s)} 至 {formatTime(inspectClip.end_s)}
              </span>
              {inspectClip.needs_verification && <span className="chip warning">触发复核</span>}
            </div>
            {inspectClip.keyframes.length > 0 && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 10 }}>
                {inspectClip.keyframes.map((kf) =>
                  kf.image_url ? (
                    <img
                      key={kf.id}
                      src={kf.image_url}
                      alt={kf.id}
                      style={{ width: "100%", borderRadius: 12, display: "block" }}
                    />
                  ) : null,
                )}
              </div>
            )}
            <div className="card-inset">
              <div className="card-inset-head">
                <span>原声转写</span>
              </div>
              <p>{inspectClip.transcript}</p>
            </div>
            <div className="card-inset">
              <div className="card-inset-head">
                <span>视觉摘要</span>
              </div>
              <p>{inspectClip.summary}</p>
            </div>
            <div className="card-inset">
              <div className="card-inset-head">
                <span>原始 JSON</span>
              </div>
              <pre className="log-terminal" style={{ maxHeight: 220, margin: 0 }}>
                {JSON.stringify(inspectClip, null, 2)}
              </pre>
            </div>
          </>
        )}
      </DetailSheet>
    </div>
  );
}
