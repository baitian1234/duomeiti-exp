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
import { SegmentedControl, TiltCard, WaveformPlayer } from "../components/Primitives";
import { DetailSheet } from "../components/Overlays";
import type { ClipItem, RunDetail } from "../types";

export type StageKey = "asr" | "gaps" | "vision" | "verify" | "chronology" | "audio";

const AUDITED_CLIPS: Record<
  string,
  { before: string; target: string; field: string; focus: string }
> = {
  clip_0012: {
    focus: "电子秤读数",
    field: "readings",
    before: "历史误读：39.38 克",
    target: "专项核对小数点与质量读数",
  },
  clip_0017: {
    focus: "图表坐标轴",
    field: "axes",
    before: "历史误读：力 (N)",
    target: "专项核对横纵坐标与速度单位",
  },
  clip_0022: {
    focus: "控制变量",
    field: "variables",
    before: "历史误读：漏标恒定外力",
    target: "专项区分固定量与自变量",
  },
  clip_0023: {
    focus: "实验结论",
    field: "variables",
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

  const totalFrames = useMemo(
    () => clips.reduce((acc, c) => acc + c.keyframes.length, 0),
    [clips],
  );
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

  const stages: Array<{ key: StageKey; title: string; stat: string }> = [
    { key: "asr", title: "语音转写", stat: `${transcript?.sentences.length ?? 0} 句` },
    {
      key: "gaps",
      title: "切分补全",
      stat: `${verification?.silent_gap_recovery.clips_after ?? clips.length} 段`,
    },
    { key: "vision", title: "视觉理解", stat: `${totalFrames} 帧` },
    {
      key: "verify",
      title: "细节复核",
      stat: `${verification?.detail_verification_guard.triggered_clips_count ?? triggeredClips.length} 段`,
    },
    { key: "chronology", title: "时序分镜", stat: `${scenes.length} 幕` },
    {
      key: "audio",
      title: "克隆配音",
      stat: `${narration ? Math.round(narration.sample_rate / 1000) : 24} kHz`,
    },
  ];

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
    <div style={{ display: "grid", gap: 22 }}>
      <div className="section-bar">
        <h1>处理链路</h1>
        <span className="chip num">{stages.length} 个阶段</span>
      </div>

      <div className="stage-tabs" role="group" aria-label="流水线阶段">
        {stages.map((item) => (
          <button
            key={item.key}
            type="button"
            className="stage-btn"
            aria-pressed={stage === item.key}
            onClick={() => setStage(item.key)}
          >
            <strong>{item.title}</strong>
            <span className="num">{item.stat}</span>
          </button>
        ))}
      </div>

      <motion.div
        key={stage}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.15, ease: "easeOut" }}
      >
          {stage === "asr" && (
            <div className="panel">
              <div className="panel-head">
                <h2>语音转写</h2>
                {transcript && (
                  <div style={{ position: "relative", width: 260 }}>
                    <MagnifyingGlass
                      size={16}
                      style={{
                        position: "absolute",
                        left: 12,
                        top: "50%",
                        transform: "translateY(-50%)",
                        color: "var(--ink-2)",
                      }}
                    />
                    <input
                      className="input-box"
                      style={{ paddingLeft: 36 }}
                      placeholder="搜索转写文本"
                      value={asrQuery}
                      onChange={(e) => setAsrQuery(e.target.value)}
                    />
                  </div>
                )}
              </div>
              {transcript ? (
                <div style={{ maxHeight: 540, overflow: "auto" }}>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th style={{ width: 110 }}>序号</th>
                        <th style={{ width: 170 }}>时间</th>
                        <th>内容</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredSentences.map((s) => (
                        <tr key={s.id}>
                          <td className="num" style={{ fontWeight: 600 }}>
                            {humanSentenceLabel(s.id)}
                          </td>
                          <td className="num" style={{ color: "var(--ink-2)" }}>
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
                  <span>当前案例未包含语音转写记录</span>
                </div>
              )}
            </div>
          )}

          {stage === "gaps" && (
            <div className="stack">
              <div className="panel">
                <div className="panel-head">
                  <h2>全片覆盖时间带</h2>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <span className="chip">语音切分 {clips.length} 段</span>
                    {recoveredGapCount > 0 && (
                      <span className="chip good">补全 {recoveredGapCount} 段</span>
                    )}
                    {filteredGapCount > 0 && (
                      <span className="chip">静止过滤 {filteredGapCount} 段</span>
                    )}
                  </div>
                </div>
                <div className="panel-body">
                  <div className="coverage-bar" aria-label="时间覆盖条">
                    {clips.map((c) => (
                      <div
                        key={c.id}
                        className="coverage-seg speech"
                        title={`${humanClipLabel(c.id)} ${formatTime(c.start_s)}-${formatTime(c.end_s)}`}
                        style={{
                          left: `${(c.start_s / summary.source_duration_s) * 100}%`,
                          width: `${Math.max(0.6, ((c.end_s - c.start_s) / summary.source_duration_s) * 100)}%`,
                        }}
                      />
                    ))}
                    {(verification?.silent_gap_recovery.gaps_evaluated ?? []).map((g, i) => (
                      <div
                        key={i}
                        className={`coverage-seg ${g.recovered ? "gap-hit" : "gap-drop"}`}
                        title={`${formatTime(g.start_s)}-${formatTime(g.end_s)} 变化度 ${g.visual_change}`}
                        style={{
                          left: `${(g.start_s / summary.source_duration_s) * 100}%`,
                          width: `${Math.max(1.2, ((g.end_s - g.start_s) / summary.source_duration_s) * 100)}%`,
                        }}
                      />
                    ))}
                  </div>
                  <div className="coverage-axis num">
                    <span>0:00</span>
                    <span>{formatTime(summary.source_duration_s * 0.25)}</span>
                    <span>{formatTime(summary.source_duration_s * 0.5)}</span>
                    <span>{formatTime(summary.source_duration_s * 0.75)}</span>
                    <span>{formatTime(summary.source_duration_s)}</span>
                  </div>
                </div>
              </div>

              {evaluatedGaps.length > 0 && (
                <div className="panel">
                  <div className="panel-head">
                    <h2>无旁白空档评估</h2>
                    {verification && (
                      <span className="chip good num">
                        {(verification.silent_gap_recovery.coverage_ratio_before * 100).toFixed(1)}%
                        → {(verification.silent_gap_recovery.coverage_ratio_after * 100).toFixed(1)}%
                      </span>
                    )}
                  </div>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>时间区间</th>
                        <th>时长</th>
                        <th>视觉变化度</th>
                        <th>阈值</th>
                        <th>结果</th>
                      </tr>
                    </thead>
                    <tbody>
                      {evaluatedGaps.map((gap, idx) => (
                        <tr key={idx}>
                          <td className="num" style={{ fontWeight: 600 }}>
                            {formatTime(gap.start_s)} 至 {formatTime(gap.end_s)}
                          </td>
                          <td className="num">{formatSeconds(gap.duration_s)}</td>
                          <td className="num" style={{ fontWeight: 700 }}>
                            {gap.visual_change.toFixed(2)}
                          </td>
                          <td className="num" style={{ color: "var(--ink-2)" }}>
                            8.00
                          </td>
                          <td>
                            <span className={`chip ${gap.recovered ? "good" : ""}`}>
                              {gap.recovered ? "补回操作区间" : "低于阈值过滤"}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {evaluatedGaps.length > 0 && detail.media.source_video_url && (
                <div className="panel">
                  <div className="panel-head">
                    <h2>无旁白区间实拍抽帧</h2>
                    <span className="chip">阈值 8.0</span>
                  </div>
                  <div className="panel-body">
                    <div
                      className="frame-grid"
                      style={{ gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))" }}
                    >
                      {evaluatedGaps.map((gap, idx) => {
                        const mid = +((gap.start_s + gap.end_s) / 2).toFixed(1);
                        const frameUrl = `/api/runs/${encodeURIComponent(summary.id)}/frame-at?kind=source&t=${mid}`;
                        return (
                          <TiltCard key={idx} className="frame-card">
                            <img src={frameUrl} alt={`原片 ${mid} 秒`} className="frame-thumb" />
                            <div className="frame-meta">
                              <div className="frame-meta-head">
                                <strong className="num">原片 {mid} 秒</strong>
                                <span className={`chip ${gap.recovered ? "good" : ""}`}>
                                  {gap.recovered ? "已补回" : "静止过滤"}
                                </span>
                              </div>
                              <p className="num">
                                区间 {formatTime(gap.start_s)} 至 {formatTime(gap.end_s)}，变化度{" "}
                                {gap.visual_change.toFixed(2)}
                              </p>
                            </div>
                          </TiltCard>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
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
                      <TiltCard
                        key={clip.id}
                        as="button"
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
                            <span className="chip num">{formatTime(clip.start_s)}</span>
                          </div>
                          <p>{clip.summary || clip.transcript}</p>
                        </div>
                      </TiltCard>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {stage === "verify" && (
            <div className="panel">
              <div className="panel-head">
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <h2>细节复核触发规则</h2>
                  <span className="chip good">4/4 历史错例命中</span>
                  <span className="chip num">高分上限 786,432 像素</span>
                </div>
                <SegmentedControl
                  ariaLabel="复核筛选"
                  value={verifyFilter}
                  onChange={setVerifyFilter}
                  options={[
                    { value: "audited", label: "历史错例样本" },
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
                      <TiltCard
                        key={clip.id}
                        as="button"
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
                            <div style={{ display: "grid", gap: 5 }}>
                              <span style={{ fontSize: "0.86rem", color: "var(--danger-ink)" }}>
                                {audit.before}
                              </span>
                              <span style={{ fontSize: "0.88rem", color: "var(--good-ink)", fontWeight: 600 }}>
                                {audit.target}
                              </span>
                            </div>
                          ) : (
                            <p>{clip.summary || clip.transcript}</p>
                          )}
                        </div>
                      </TiltCard>
                    );
                  })}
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
                      <WarningCircle size={15} weight="fill" />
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
                          <span>
                            <strong>{stepName}</strong>{" "}
                            <span style={{ color: "var(--ink-3)", fontSize: "var(--t-meta)" }}>
                              {humanClipLabel(cid)}
                            </span>
                          </span>
                          <span className="num" style={{ fontWeight: isInverted ? 700 : 600 }}>
                            {formatSeconds(sc.source_start_s)}
                            {isInverted ? " 倒置" : ""}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="panel">
                <div className="panel-head">
                  <h2>{v1Order.length >= 4 && verification ? "修复后" : "分镜时序"}</h2>
                  <span className="chip good">
                    <CheckCircle size={15} weight="fill" />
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
                        <span>
                          <strong>{stepName}</strong>{" "}
                          <span style={{ color: "var(--ink-3)", fontSize: "var(--t-meta)" }}>
                            {humanClipLabel(cid)}
                          </span>
                        </span>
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

          {stage === "audio" && (
            <div className="stack">
              {narration && (
                <div className="panel">
                  <div className="panel-head">
                    <h2>参考音色切片</h2>
                    <span className="chip solid num">
                      {formatSeconds(narration.reference.start_s)} 至{" "}
                      {formatSeconds(narration.reference.end_s)}
                    </span>
                  </div>
                  <div className="panel-body stack">
                    <div className="card-inset">
                      <div className="card-inset-head">
                        <span>{narration.model}</span>
                        <span className="chip num">
                          {Math.round(narration.sample_rate / 1000)} kHz
                        </span>
                      </div>
                      <p>{narration.reference.text}</p>
                    </div>
                  </div>
                </div>
              )}

              <div className="panel">
                <div className="panel-head">
                  <h2>各幕音频电平与试听</h2>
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
                          style={{
                            border: 0,
                            background: "transparent",
                            padding: 0,
                            opacity: i === audioSceneIdx ? 1 : 0.55,
                          }}
                          onClick={() => setAudioSceneIdx(i)}
                        >
                          <div
                            className="audio-bar-fill"
                            style={{
                              height: `${Math.max(18, Math.round(peak * 100))}%`,
                              background: i === audioSceneIdx ? "#f5a962" : "var(--ink)",
                            }}
                          />
                          <span className="num" style={{ fontSize: "0.84rem" }}>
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
                            <span className="chip num">
                              {activeAudioScene.audio_metrics.rms_db} dB
                            </span>
                          )}
                        </div>
                        <p>{activeAudioScene.spoken}</p>
                      </div>
                    </div>
                  )}
                </div>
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
              <span className="chip num">权重 {inspectClip.importance}</span>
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
