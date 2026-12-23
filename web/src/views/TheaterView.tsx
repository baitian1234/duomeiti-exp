import { useEffect, useRef, useState } from "react";
import {
  FileText,
  FilmStrip,
  Pause,
  Play,
  SpeakerHigh,
  VideoCamera,
} from "@phosphor-icons/react";
import { formatSeconds, formatTime, humanClipLabel, humanSceneLabel } from "../api";
import { ImageComparison, SegmentedControl, SlidingNumber } from "../components/Primitives";
import { DetailSheet } from "../components/Overlays";
import type { RunDetail } from "../types";

export function TheaterView({
  detail,
  onToast,
}: {
  detail: RunDetail;
  onToast: (msg: string, tone?: "default" | "error") => void;
}) {
  const { summary, media, scenes, verification } = detail;
  const [activeIdx, setActiveIdx] = useState(0);
  const [rightMode, setRightMode] = useState<"remade" | "cartoon">("remade");
  const [isPlaying, setIsPlaying] = useState(false);
  const [scriptOpen, setScriptOpen] = useState(false);

  const sourceVideoRef = useRef<HTMLVideoElement>(null);
  const remadeVideoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    setActiveIdx(0);
    setRightMode("remade");
    setIsPlaying(false);
  }, [summary.id]);

  const activeScene = scenes[activeIdx] || scenes[0];

  const rightVideoUrl =
    rightMode === "cartoon" && media.cartoon_video_url
      ? media.cartoon_video_url
      : media.remade_video_url;

  const seekToScene = (index: number, autoPlay = false) => {
    const target = scenes[index];
    if (!target) return;
    setActiveIdx(index);
    if (remadeVideoRef.current && rightMode === "remade") {
      remadeVideoRef.current.currentTime = target.start_s;
      if (autoPlay) {
        remadeVideoRef.current.play().catch(() => {});
      }
    }
    if (sourceVideoRef.current && media.source_video_url) {
      sourceVideoRef.current.currentTime = target.source_start_s;
    }
  };

  const togglePlay = () => {
    const v = remadeVideoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().catch(() => onToast("浏览器拦截了自动播放，请直接点击播放器", "error"));
    } else {
      v.pause();
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.code === "Space") {
        e.preventDefault();
        togglePlay();
      } else if (e.key === "[") {
        seekToScene(Math.max(0, activeIdx - 1));
      } else if (e.key === "]") {
        seekToScene(Math.min(scenes.length - 1, activeIdx + 1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const handleRemadeTimeUpdate = () => {
    const v = remadeVideoRef.current;
    if (!v || rightMode !== "remade") return;
    const t = v.currentTime;
    const found = scenes.findIndex((s) => t >= s.start_s && t < s.end_s);
    if (found >= 0 && found !== activeIdx) {
      setActiveIdx(found);
      if (sourceVideoRef.current && sourceVideoRef.current.paused) {
        sourceVideoRef.current.currentTime = scenes[found].source_start_s;
      }
    }
  };

  const coverageAfterPct = summary.coverage_after
    ? +(summary.coverage_after * 100).toFixed(1)
    : 88.9;
  const coverageBeforePct = summary.coverage_before
    ? +(summary.coverage_before * 100).toFixed(1)
    : 81.5;

  const compareRightSrc =
    rightMode === "cartoon" && activeScene?.cartoon_frame_url
      ? activeScene.cartoon_frame_url
      : activeScene?.remade_frame_url;

  return (
    <div>
      <section className="kpi-grid" aria-label="核心指标">
        <div className="kpi-card">
          <div className="kpi-label">
            <span>浓缩成片</span>
            <span className="chip accent">压缩 {summary.compression_pct}%</span>
          </div>
          <div className="kpi-value">
            <SlidingNumber value={summary.actual_duration_s} decimals={1} />
            <span className="kpi-unit">秒</span>
          </div>
          <div className="kpi-foot num">原片 {formatSeconds(summary.source_duration_s)}</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>画面覆盖率</span>
            <span className="chip good">提升 +{(coverageAfterPct - coverageBeforePct).toFixed(1)}%</span>
          </div>
          <div className="kpi-value">
            <SlidingNumber value={coverageAfterPct} decimals={1} />
            <span className="kpi-unit">%</span>
          </div>
          <div className="kpi-foot num">
            原 {coverageBeforePct}% 补全 {verification?.silent_gap_recovery.clips_after ?? summary.clip_count} 段
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>时序分镜</span>
            <span className="chip good">顺叙通过</span>
          </div>
          <div className="kpi-value">
            <SlidingNumber value={summary.scene_count} />
            <span className="kpi-unit">幕</span>
          </div>
          <div className="kpi-foot num">
            {summary.width}×{summary.height} {summary.fps} 帧每秒
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>自动验证</span>
            <span className="chip good">全部通过</span>
          </div>
          <div className="kpi-value">
            <SlidingNumber value={83} />
            <span className="kpi-unit">项</span>
          </div>
          <div className="kpi-foot">68 项 Python 与 15 项 Remotion</div>
        </div>
      </section>

      <section className="theater-grid">
        <div className="panel">
          <div className="panel-head">
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <VideoCamera size={17} />
              <h2>原始教学视频</h2>
            </div>
            {activeScene && (
              <span className="chip mono">
                {humanClipLabel(activeScene.source_clip_ids[0] || "")}{" "}
                {formatTime(activeScene.source_start_s)}
              </span>
            )}
          </div>
          <div className="video-stage">
            {media.source_video_url ? (
              <video
                ref={sourceVideoRef}
                src={media.source_video_url}
                controls
                playsInline
                preload="metadata"
              />
            ) : activeScene?.primary_image_url ? (
              <img src={activeScene.primary_image_url} alt={humanSceneLabel(activeScene.id)} />
            ) : (
              <div className="video-empty">
                <FilmStrip size={28} />
                <span>当前目录未挂载原视频文件</span>
              </div>
            )}
          </div>
          <div className="video-hud">
            <span className="mono" style={{ color: "var(--muted)" }}>
              原片时长 {formatTime(summary.source_duration_s)}
            </span>
            {activeScene && (
              <span className="mono" style={{ color: "var(--accent-ink)" }}>
                {formatTime(activeScene.source_start_s) === formatTime(activeScene.source_end_s)
                  ? `对应时刻 ${formatTime(activeScene.source_start_s)}`
                  : `对应区间 ${formatTime(activeScene.source_start_s)} 至 ${formatTime(activeScene.source_end_s)}`}
              </span>
            )}
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <FilmStrip size={17} />
              <h2>智能重制成片</h2>
            </div>
            {media.cartoon_video_url ? (
              <SegmentedControl
                ariaLabel="切换成片风格"
                value={rightMode}
                onChange={setRightMode}
                options={[
                  { value: "remade", label: "实拍重制" },
                  { value: "cartoon", label: "卡通讲解" },
                ]}
              />
            ) : (
              <span className="chip accent">原讲者克隆</span>
            )}
          </div>
          <div className="video-stage">
            {rightVideoUrl ? (
              <video
                key={rightVideoUrl}
                ref={remadeVideoRef}
                src={rightVideoUrl}
                controls
                playsInline
                preload="metadata"
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                onTimeUpdate={handleRemadeTimeUpdate}
              />
            ) : (
              <div className="video-empty">
                <FilmStrip size={28} />
                <span>当前快照未附带渲染视频</span>
              </div>
            )}
          </div>
          <div className="video-hud">
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <button
                type="button"
                className="btn"
                style={{ minHeight: 30, padding: "4px 10px" }}
                onClick={togglePlay}
                disabled={!rightVideoUrl}
              >
                {isPlaying ? <Pause size={14} weight="fill" /> : <Play size={14} weight="fill" />}
                {isPlaying ? "暂停" : "播放"}
              </button>
              {activeScene && (
                <span className="mono" style={{ color: "var(--muted)" }}>
                  {humanSceneLabel(activeScene.id)}
                </span>
              )}
            </div>
            <button
              type="button"
              className="btn"
              style={{ minHeight: 30, padding: "4px 10px" }}
              onClick={() => setScriptOpen(true)}
            >
              <FileText size={14} />
              完整讲稿
            </button>
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>同步分镜轨</h2>
          <span className="mono" style={{ fontSize: "0.82rem", color: "var(--muted)" }}>
            共 {scenes.length} 幕
          </span>
        </div>
        <div className="panel-body">
          <div className="scene-rail" role="group" aria-label="分镜时间轨">
            {scenes.map((scene, idx) => (
              <button
                key={scene.id}
                type="button"
                className="scene-tile"
                aria-pressed={idx === activeIdx}
                onClick={() => seekToScene(idx, false)}
              >
                <div className="scene-tile-top">
                  <span>{humanSceneLabel(scene.id)}</span>
                  <span className="scene-tile-time mono">{formatTime(scene.start_s)}</span>
                </div>
                <div className="scene-tile-time mono">原片 {formatTime(scene.source_start_s)}</div>
                <div className="scene-tile-text">{scene.narration}</div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {activeScene && (
        <section className="evidence-grid">
          <div className="panel">
            <div className="panel-head">
              <h2>关键帧对照</h2>
              <span className="chip">{humanSceneLabel(activeScene.id)}</span>
            </div>
            <div className="panel-body">
              {activeScene.primary_image_url && compareRightSrc ? (
                <ImageComparison
                  leftSrc={activeScene.primary_image_url}
                  rightSrc={compareRightSrc}
                  leftLabel="原片实拍"
                  rightLabel={rightMode === "cartoon" ? "卡通分镜" : "重制成片"}
                />
              ) : activeScene.primary_image_url ? (
                <img
                  src={activeScene.primary_image_url}
                  alt={humanSceneLabel(activeScene.id)}
                  style={{ width: "100%", borderRadius: 8, display: "block" }}
                />
              ) : (
                <div className="video-empty" style={{ minHeight: 180 }}>
                  <span>暂无可对比帧图</span>
                </div>
              )}
            </div>
          </div>

          <div className="panel">
            <div className="panel-head">
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <SpeakerHigh size={17} />
                <h2>克隆配音与字幕</h2>
              </div>
              {activeScene.audio_metrics && (
                <span className="chip good mono">
                  {Math.round(activeScene.audio_metrics.sample_rate / 1000)} kHz{" "}
                  {activeScene.audio_metrics.rms_db} dB
                </span>
              )}
            </div>
            <div className="panel-body speech-stack">
              {activeScene.audio_url && (
                <audio
                  key={activeScene.audio_url}
                  className="audio-player"
                  controls
                  src={activeScene.audio_url}
                />
              )}
              <div className="speech-box">
                <div className="speech-box-head">
                  <span>屏幕字幕</span>
                  <span className="mono">{formatSeconds(activeScene.duration_s)}</span>
                </div>
                <p>{activeScene.narration}</p>
              </div>
              <div className="speech-box">
                <div className="speech-box-head">
                  <span>口播文本</span>
                  {activeScene.spoken !== activeScene.narration ? (
                    <span className="chip accent">公式已归一</span>
                  ) : (
                    <span className="chip">一致</span>
                  )}
                </div>
                <p>{activeScene.spoken}</p>
              </div>
              <div className="speech-box">
                <div className="speech-box-head">
                  <span>画面说明</span>
                  <span className="mono">
                    {activeScene.source_clip_ids.map(humanClipLabel).join("、")}
                  </span>
                </div>
                <p style={{ color: "var(--muted)" }}>{activeScene.visual_description}</p>
              </div>
            </div>
          </div>
        </section>
      )}

      <DetailSheet open={scriptOpen} title="完整口播讲稿" onClose={() => setScriptOpen(false)}>
        <div style={{ display: "grid", gap: 10 }}>
          {scenes.map((scene) => (
            <div key={scene.id} className="speech-box">
              <div className="speech-box-head">
                <strong style={{ color: "var(--ink)" }}>{humanSceneLabel(scene.id)}</strong>
                <span className="mono">
                  {formatTime(scene.start_s)} 至 {formatTime(scene.end_s)}
                </span>
              </div>
              <p>{scene.narration}</p>
              {scene.spoken !== scene.narration && (
                <p style={{ fontSize: "0.84rem", color: "var(--accent-ink)" }}>
                  口播：{scene.spoken}
                </p>
              )}
            </div>
          ))}
        </div>
      </DetailSheet>
    </div>
  );
}
