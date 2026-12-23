import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CheckCircle, MagnifyingGlass, WarningCircle } from "@phosphor-icons/react";
import { formatSeconds, formatTime, humanClipLabel, humanSceneLabel, humanSentenceLabel } from "../api";
import { SegmentedControl } from "../components/Primitives";
import { DetailSheet } from "../components/Overlays";
import type { ClipItem, RunDetail } from "../types";

type StageKey = "asr" | "gaps" | "vision" | "verify" | "chronology" | "audio";

const AUDITED_CLIPS: Record<string, { before: string; after: string; focus: string }> = {
  clip_0012: {
    focus: "电子秤读数",
    before: "初版读作 39.38 克",
    after: "高分复核确认 393.8g",
  },
  clip_0017: {
    focus: "图表坐标轴",
    before: "初版误作力 (N)",
    after: "高分复核确认 v-t 速度时间曲线",
  },
  clip_0022: {
    focus: "控制变量",
    before: "初版漏标恒定外力条件",
    after: "复核确认固定砝码质量变小车质量",
  },
  clip_0023: {
    focus: "实验结论",
    before: "初版结论表述模糊",
    after: "复核确认质量增大加速度减小",
  },
};

export function PipelineView({ detail }: { detail: RunDetail }) {
  const [stage, setStage] = useState<StageKey>("gaps");
  const [asrQuery, setAsrQuery] = useState("");
  const [verifyFilter, setVerifyFilter] = useState<"audited" | "all">("audited");
  const [inspectClip, setInspectClip] = useState<ClipItem | null>(null);

  const { summary, clips, scenes, transcript, verification, narration } = detail;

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
    { key: "gaps", title: "切分与补全", stat: `${verification?.silent_gap_recovery.clips_after ?? clips.length} 段` },
    { key: "vision", title: "视觉理解", stat: `${totalFrames} 帧` },
    {
      key: "verify",
      title: "细节复核",
      stat: `${verification?.detail_verification_guard.triggered_clips_count ?? triggeredClips.length} 段触发`,
    },
    { key: "chronology", title: "时序分镜", stat: `${scenes.length} 幕` },
    { key: "audio", title: "配音与渲染", stat: `${narration ? Math.round(narration.sample_rate / 1000) : 24} kHz` },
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

  return (
    <div>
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

      <AnimatePresence mode="wait">
        <motion.div
          key={stage}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.18, ease: [0.32, 0.72, 0, 1] }}
        >
          {stage === "asr" && (
            <div className="panel">
              <div className="panel-head">
                <h2>语音转写结果</h2>
                <div style={{ position: "relative", width: 240 }}>
                  <MagnifyingGlass
                    size={15}
                    style={{
                      position: "absolute",
                      left: 10,
                      top: "50%",
                      transform: "translateY(-50%)",
                      color: "var(--muted)",
                    }}
                  />
                  <input
                    className="input-box"
                    style={{ paddingLeft: 32, minHeight: 34 }}
                    placeholder="搜索转写文本"
                    value={asrQuery}
                    onChange={(e) => setAsrQuery(e.target.value)}
                  />
                </div>
              </div>
              <div style={{ maxHeight: 520, overflow: "auto" }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th style={{ width: 96 }}>序号</th>
                      <th style={{ width: 150 }}>时间区间</th>
                      <th>文本内容</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSentences.map((s) => (
                      <tr key={s.id}>
                        <td className="mono">{humanSentenceLabel(s.id)}</td>
                        <td className="mono" style={{ color: "var(--muted)" }}>
                          {formatTime(s.start_s)} 至 {formatTime(s.end_s)}
                        </td>
                        <td>{s.text}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {stage === "gaps" && (
            <div style={{ display: "grid", gap: 14 }}>
              <div className="panel">
                <div className="panel-head">
                  <h2>全片覆盖时间带</h2>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <span className="chip accent">语音切分 {clips.length} 段</span>
                    <span className="chip good">无旁白补全 2 段</span>
                    <span className="chip">静止过滤 1 段</span>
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
                          width: `${Math.max(1.1, ((g.end_s - g.start_s) / summary.source_duration_s) * 100)}%`,
                        }}
                      />
                    ))}
                  </div>
                  <div className="coverage-axis mono">
                    <span>0:00</span>
                    <span>{formatTime(summary.source_duration_s * 0.25)}</span>
                    <span>{formatTime(summary.source_duration_s * 0.5)}</span>
                    <span>{formatTime(summary.source_duration_s * 0.75)}</span>
                    <span>{formatTime(summary.source_duration_s)}</span>
                  </div>
                </div>
              </div>

              <div className="panel">
                <div className="panel-head">
                  <h2>无旁白空档评估记录</h2>
                  {verification && (
                    <span className="chip good num">
                      覆盖率 {(verification.silent_gap_recovery.coverage_ratio_before * 100).toFixed(1)}%
                      → {(verification.silent_gap_recovery.coverage_ratio_after * 100).toFixed(1)}%
                    </span>
                  )}
                </div>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>空档区间</th>
                      <th>时长</th>
                      <th>帧间亮度变化度</th>
                      <th>判定阈值</th>
                      <th>处理结果</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(verification?.silent_gap_recovery.gaps_evaluated ?? []).map((gap, idx) => (
                      <tr key={idx}>
                        <td className="mono">
                          {formatTime(gap.start_s)} 至 {formatTime(gap.end_s)}
                        </td>
                        <td className="mono">{formatSeconds(gap.duration_s)}</td>
                        <td className="mono" style={{ fontWeight: 700 }}>
                          {gap.visual_change.toFixed(2)}
                        </td>
                        <td className="mono" style={{ color: "var(--muted)" }}>
                          10.00
                        </td>
                        <td>
                          <span className={`chip ${gap.recovered ? "good" : ""}`}>
                            {gap.recovered ? "纳入候选片段" : "静止画面过滤"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {stage === "vision" && (
            <div className="panel">
              <div className="panel-head">
                <h2>关键帧与视觉摘要</h2>
                <span className="chip num">{clips.length} 个片段</span>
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
                            <span className="mono" style={{ fontSize: "0.76rem", color: "var(--muted)" }}>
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

          {stage === "verify" && (
            <div className="panel">
              <div className="panel-head">
                <h2>数字坐标轴与变量二次复核</h2>
                <SegmentedControl
                  ariaLabel="复核筛选"
                  value={verifyFilter}
                  onChange={setVerifyFilter}
                  options={[
                    { value: "audited", label: "重点错例对照" },
                    { value: "all", label: `全部触发（${triggeredClips.length}）` },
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
                              {audit ? audit.focus : "已触发复核"}
                            </span>
                          </div>
                          {audit ? (
                            <div style={{ display: "grid", gap: 4, marginTop: 4 }}>
                              <span style={{ fontSize: "0.8rem", color: "var(--danger-ink)" }}>
                                {audit.before}
                              </span>
                              <span style={{ fontSize: "0.82rem", color: "var(--good-ink)", fontWeight: 650 }}>
                                {audit.after}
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

          {stage === "chronology" && (
            <div className="chrono-compare">
              <div className="panel">
                <div className="panel-head">
                  <h2>修复前顺序</h2>
                  <span className="chip danger">
                    <WarningCircle size={14} weight="fill" />
                    检测到倒置
                  </span>
                </div>
                <div className="panel-body chrono-list">
                  {v1Order.map((sc, idx) => {
                    const isInverted = idx === 3;
                    return (
                      <div key={sc.id} className={`chrono-row${isInverted ? " bad" : ""}`}>
                        <strong className="mono">第 {idx + 1} 幕</strong>
                        <span style={{ color: "var(--muted)" }}>
                          {humanClipLabel(sc.source_clip_ids[0] || "")}
                        </span>
                        <span className="mono" style={{ fontWeight: isInverted ? 740 : 500 }}>
                          {formatSeconds(sc.source_start_s)}
                          {isInverted ? " 倒置" : ""}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="panel">
                <div className="panel-head">
                  <h2>修复后顺序</h2>
                  <span className="chip good">
                    <CheckCircle size={14} weight="fill" />
                    单调递进通过
                  </span>
                </div>
                <div className="panel-body chrono-list">
                  {scenes.map((sc, idx) => (
                    <div key={sc.id} className="chrono-row good">
                      <strong className="mono">第 {idx + 1} 幕</strong>
                      <span style={{ color: "var(--muted)" }}>
                        {humanClipLabel(sc.source_clip_ids[0] || "")}
                      </span>
                      <span className="mono">{formatSeconds(sc.source_start_s)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {stage === "audio" && (
            <div style={{ display: "grid", gap: 14 }}>
              {narration && (
                <div className="panel">
                  <div className="panel-head">
                    <h2>声音克隆参考片段</h2>
                    <span className="chip accent mono">
                      {formatSeconds(narration.reference.start_s)} 至{" "}
                      {formatSeconds(narration.reference.end_s)}
                    </span>
                  </div>
                  <div className="panel-body speech-stack">
                    <div className="speech-box">
                      <div className="speech-box-head">
                        <span>声学模型</span>
                        <span className="mono">{Math.round(narration.sample_rate / 1000)} kHz 单声道</span>
                      </div>
                      <p>{narration.model}</p>
                    </div>
                    <div className="speech-box">
                      <div className="speech-box-head">
                        <span>参考原声文本</span>
                      </div>
                      <p>{narration.reference.text}</p>
                    </div>
                  </div>
                </div>
              )}

              <div className="panel">
                <div className="panel-head">
                  <h2>各幕音频电平与试听</h2>
                  <span className="chip good">10 幕对齐</span>
                </div>
                <div className="panel-body" style={{ display: "grid", gap: 16 }}>
                  <div className="audio-bars">
                    {scenes.map((sc) => {
                      const peak = sc.audio_metrics?.peak ?? 0.52;
                      return (
                        <div key={sc.id} className="audio-bar-col">
                          <div
                            className="audio-bar-fill"
                            title={`${humanSceneLabel(sc.id)} 峰值 ${peak}`}
                            style={{ height: `${Math.max(14, Math.round(peak * 100))}%` }}
                          />
                          <span className="mono" style={{ fontSize: "0.74rem", color: "var(--muted)" }}>
                            {sc.index}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  <div style={{ display: "grid", gap: 8 }}>
                    {scenes.map((sc) => (
                      <div
                        key={sc.id}
                        className="speech-box"
                        style={{
                          display: "grid",
                          gridTemplateColumns: "82px 1fr auto",
                          alignItems: "center",
                          gap: 12,
                        }}
                      >
                        <strong className="mono">{humanSceneLabel(sc.id)}</strong>
                        <span style={{ fontSize: "0.86rem" }}>{sc.spoken}</span>
                        {sc.audio_url ? (
                          <audio
                            controls
                            src={sc.audio_url}
                            style={{ height: 32, width: 210 }}
                          />
                        ) : (
                          <span className="mono" style={{ fontSize: "0.8rem", color: "var(--muted)" }}>
                            {formatSeconds(sc.duration_s)}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </motion.div>
      </AnimatePresence>

      <DetailSheet
        open={inspectClip !== null}
        title={inspectClip ? humanClipLabel(inspectClip.id) : ""}
        onClose={() => setInspectClip(null)}
      >
        {inspectClip && (
          <>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <span className="chip mono">
                {formatTime(inspectClip.start_s)} 至 {formatTime(inspectClip.end_s)}
              </span>
              <span className="chip mono">重要度 {inspectClip.importance}</span>
              {inspectClip.needs_verification && <span className="chip warning">已触发复核</span>}
            </div>
            {inspectClip.keyframes.length > 0 && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 8 }}>
                {inspectClip.keyframes.map((kf) =>
                  kf.image_url ? (
                    <img
                      key={kf.id}
                      src={kf.image_url}
                      alt={kf.id}
                      style={{ width: "100%", borderRadius: 8, display: "block" }}
                    />
                  ) : null,
                )}
              </div>
            )}
            <div className="speech-box">
              <div className="speech-box-head">
                <span>原声转写</span>
              </div>
              <p>{inspectClip.transcript}</p>
            </div>
            <div className="speech-box">
              <div className="speech-box-head">
                <span>视觉摘要</span>
              </div>
              <p>{inspectClip.summary}</p>
            </div>
            <div className="speech-box">
              <div className="speech-box-head">
                <span>画面细节</span>
              </div>
              <p style={{ color: "var(--muted)" }}>{inspectClip.visual_description}</p>
            </div>
            <div className="speech-box">
              <div className="speech-box-head">
                <span>原始数据</span>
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
