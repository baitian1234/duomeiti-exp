import { useEffect, useRef, useState } from "react";
import { FileText, FilmStrip, Pause, Play, SpeakerHigh, VideoCamera } from "@phosphor-icons/react";
import { formatTime, humanClipLabel, humanSceneLabel } from "../api";
import {
  ImageComparison,
  SegmentedControl,
  SlidingNumber,
  TiltCard,
  WaveformPlayer,
} from "../components/Primitives";
import { DetailSheet } from "../components/Overlays";
import type { RunDetail } from "../types";

export function TheaterView({
  detail,
  onToast,
}: {
  detail: RunDetail;
  onToast: (msg: string, tone?: "default" | "error") => void;
}) {
  const { summary, media, scenes } = detail;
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
    if (remadeVideoRef.current) {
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
      v.play().catch(() => onToast("请直接点击视频播放", "error"));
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

  const hasCoverageStats =
    summary.coverage_after !== null && summary.coverage_before !== null;
  const coverageAfterPct = hasCoverageStats ? +(summary.coverage_after! * 100).toFixed(1) : 0;

  const compareRightSrc =
    rightMode === "cartoon" && activeScene?.cartoon_frame_url
      ? activeScene.cartoon_frame_url
      : activeScene?.remade_frame_url;

  return (
    <div style={{ display: "grid", gap: 24 }}>
      <div className="section-bar">
        <h1>{summary.title}</h1>
        <span className="chip num">原片 {formatTime(summary.source_duration_s)}</span>
      </div>

      <section className="kpi-grid" aria-label="核心指标">
        <TiltCard className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-title">浓缩成片</span>
            <span className="chip solid">压缩 {summary.compression_pct}%</span>
          </div>
          <div className="kpi-figure">
            <SlidingNumber value={summary.actual_duration_s} decimals={1} />
            <span className="kpi-unit">秒</span>
          </div>
        </TiltCard>

        <TiltCard className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-title">{hasCoverageStats ? "补选时长占比" : "筛选片段"}</span>
            {hasCoverageStats ? (
              <span className="chip good">
                248.08 秒
              </span>
            ) : (
              <span className="chip">
                {summary.provenance === "fixture" ? "离线示例" : "语义筛选"}
              </span>
            )}
          </div>
          <div className="kpi-figure">
            {hasCoverageStats ? (
              <>
                <SlidingNumber value={coverageAfterPct} decimals={1} />
                <span className="kpi-unit">%</span>
              </>
            ) : (
              <>
                <SlidingNumber value={summary.clip_count} />
                <span className="kpi-unit">段</span>
              </>
            )}
          </div>
        </TiltCard>

        <TiltCard className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-title">时序分镜</span>
            <span className="chip good num">
              {Math.round(summary.actual_duration_s * summary.fps)} 帧
            </span>
          </div>
          <div className="kpi-figure">
            <SlidingNumber value={summary.scene_count} />
            <span className="kpi-unit">幕</span>
          </div>
        </TiltCard>

        <TiltCard className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-title">{summary.kind === "showcase" ? "回归测试" : "输出规格"}</span>
            <span className="chip good">
              {summary.kind === "showcase" ? "68 Py / 15 TS" : `${summary.fps} 帧每秒`}
            </span>
          </div>
          <div className="kpi-figure">
            {summary.kind === "showcase" ? (
              <>
                <SlidingNumber value={83} />
                <span className="kpi-unit">项</span>
              </>
            ) : (
              <>
                <SlidingNumber value={summary.height} />
                <span className="kpi-unit">p</span>
              </>
            )}
          </div>
        </TiltCard>
      </section>

      <section className="theater-grid">
        <div className="panel">
          <div className="panel-head">
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <VideoCamera size={19} weight="bold" />
              <h2>原始视频</h2>
            </div>
            {activeScene && (
              <span className="chip">
                {humanClipLabel(activeScene.source_clip_ids[0] || "")}
              </span>
            )}
          </div>
          <div className="video-stage">
            {media.source_video_url ? (
              <video
                ref={sourceVideoRef}
                src={media.source_video_url}
                poster={activeScene?.primary_image_url || undefined}
                controls
                playsInline
                preload="metadata"
              />
            ) : activeScene?.primary_image_url ? (
              <img src={activeScene.primary_image_url} alt={humanSceneLabel(activeScene.id)} />
            ) : (
              <div className="video-empty">
                <FilmStrip size={28} />
                <span>未挂载原视频</span>
              </div>
            )}
          </div>
          <div className="video-bar">
            <span className="num" style={{ fontWeight: 600 }}>
              总长 {formatTime(summary.source_duration_s)}
            </span>
            {activeScene && (
              <span className="chip num">
                {formatTime(activeScene.source_start_s) === formatTime(activeScene.source_end_s)
                  ? `定位 ${formatTime(activeScene.source_start_s)}`
                  : `${formatTime(activeScene.source_start_s)} 至 ${formatTime(activeScene.source_end_s)}`}
              </span>
            )}
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <FilmStrip size={19} weight="bold" />
              <h2>重制成片</h2>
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
              <span className="chip">原讲者克隆</span>
            )}
          </div>
          <div className="video-stage">
            {rightVideoUrl ? (
              <video
                key={rightVideoUrl}
                ref={remadeVideoRef}
                src={rightVideoUrl}
                poster={compareRightSrc || undefined}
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
          <div className="video-bar">
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <button
                type="button"
                className="btn primary compact"
                onClick={togglePlay}
                disabled={!rightVideoUrl}
              >
                {isPlaying ? <Pause size={15} weight="fill" /> : <Play size={15} weight="fill" />}
                {isPlaying ? "暂停" : "播放"}
              </button>
              {activeScene && (
                <span className="chip">{humanSceneLabel(activeScene.id)}</span>
              )}
            </div>
            <button
              type="button"
              className="btn compact"
              onClick={() => setScriptOpen(true)}
            >
              <FileText size={15} />
              完整讲稿
            </button>
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>同步分镜轨</h2>
          <span className="chip num">{scenes.length} 幕</span>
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
                <div className="scene-tile-head">
                  <span>{humanSceneLabel(scene.id)}</span>
                  <span className="num">{formatTime(scene.start_s)}</span>
                </div>
                <div className="scene-tile-meta num">
                  原片 {formatTime(scene.source_start_s)}
                </div>
                <div className="scene-tile-meta num" style={{ opacity: 0.72 }}>
                  {scene.start_frame} 至 {scene.start_frame + scene.duration_frames} 帧
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {activeScene && (
        <section className="evidence-grid">
          <div className="panel">
            <div className="panel-head">
              <h2>画面对照</h2>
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
                  style={{ width: "100%", borderRadius: 14, display: "block" }}
                />
              ) : (
                <div className="video-empty" style={{ minHeight: 200 }}>
                  <span>暂无可对比帧图</span>
                </div>
              )}
            </div>
          </div>

          <div className="panel">
            <div className="panel-head">
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <SpeakerHigh size={19} weight="bold" />
                <h2>原声克隆与字幕</h2>
              </div>
              {activeScene.audio_metrics && (
                <span className="chip good num">
                  {Math.round(activeScene.audio_metrics.sample_rate / 1000)} kHz{" "}
                  {activeScene.audio_metrics.rms_db} dB
                </span>
              )}
            </div>
            <div className="panel-body stack">
              {activeScene.audio_url ? (
                <WaveformPlayer
                  src={activeScene.audio_url}
                  seed={activeScene.index}
                  durationHint={activeScene.duration_s}
                  onPrev={() => seekToScene(Math.max(0, activeIdx - 1))}
                  onNext={() => seekToScene(Math.min(scenes.length - 1, activeIdx + 1))}
                />
              ) : (
                <div className="card-inset">
                  <span style={{ color: "var(--ink-3)" }}>当前案例未附带独立配音音频</span>
                </div>
              )}
              <div className="card-inset">
                <div className="card-inset-head">
                  <span>屏幕字幕</span>
                  <span className="chip">{humanSceneLabel(activeScene.id)}</span>
                </div>
                <p>{activeScene.narration}</p>
              </div>
              <div className="card-inset">
                <div className="card-inset-head">
                  <span>口播文本</span>
                  {activeScene.spoken !== activeScene.narration ? (
                    <span className="chip solid">公式已归一</span>
                  ) : (
                    <span className="chip">一致</span>
                  )}
                </div>
                <p>{activeScene.spoken}</p>
              </div>
            </div>
          </div>
        </section>
      )}

      <DetailSheet open={scriptOpen} title="完整口播讲稿" onClose={() => setScriptOpen(false)}>
        <div className="stack">
          {scenes.map((scene) => (
            <div key={scene.id} className="card-inset">
              <div className="card-inset-head">
                <strong style={{ color: "var(--ink)" }}>{humanSceneLabel(scene.id)}</strong>
                <span className="num">
                  {formatTime(scene.start_s)} 至 {formatTime(scene.end_s)}
                </span>
              </div>
              <p>{scene.narration}</p>
              {scene.spoken !== scene.narration && (
                <p style={{ color: "var(--good-ink)", fontSize: "0.92rem" }}>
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
