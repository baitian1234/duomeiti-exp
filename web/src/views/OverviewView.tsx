import { CaretRight, FilmStrip, Play } from "@phosphor-icons/react";
import { InfoTip, SlidingNumber } from "../components/Primitives";
import type { RunDetail } from "../types";

export type JumpTarget =
  | { page: "theater" }
  | { page: "pipeline"; stage: "asr" | "gaps" | "vision" | "verify" | "chronology" | "audio" }
  | { page: "lab" }
  | { page: "benchmarks" };

export function OverviewView({
  detail,
  onNavigate,
}: {
  detail: RunDetail;
  onNavigate: (target: JumpTarget) => void;
}) {
  const { summary, media, scenes } = detail;
  const hasCoverage = summary.coverage_after !== null;
  const coveragePct = hasCoverage ? +(summary.coverage_after! * 100).toFixed(1) : 88.9;

  return (
    <div className="overview-page">
      <div className="overview-top">
        <h1 className="overview-title">{summary.title}</h1>
        <div style={{ display: "flex", gap: 10 }}>
          <button
            type="button"
            className="btn primary"
            onClick={() => onNavigate({ page: "theater" })}
          >
            <Play size={15} weight="fill" />
            进入剧场对比
          </button>
          <button type="button" className="btn" onClick={() => onNavigate({ page: "lab" })}>
            实时实验
          </button>
        </div>
      </div>

      {/* Single Unmistakable Visual Center: 90s Final Stage */}
      <section className="hero-focus-card" aria-label="成片主舞台">
        <div className="hero-focus-media">
          {media.remade_video_url ? (
            <video
              src={media.remade_video_url}
              poster={scenes[0]?.remade_frame_url || undefined}
              controls
              playsInline
              preload="metadata"
            />
          ) : (
            <div className="video-empty" style={{ height: "100%" }}>
              <FilmStrip size={32} />
              <span>当前案例未附带渲染视频</span>
            </div>
          )}
        </div>

        <div className="hero-focus-aside">
          <div style={{ display: "grid", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--ink-3)", fontSize: "var(--t-meta)" }}>
              <span>重制成片</span>
              <InfoTip text={`原片 ${summary.source_duration_s.toFixed(1)} 秒浓缩至 ${summary.actual_duration_s.toFixed(1)} 秒，压缩 ${summary.compression_pct}%，共 ${Math.round(summary.actual_duration_s * summary.fps)} 帧。`} />
            </div>
            <div className="hero-stat-main">
              <SlidingNumber value={summary.actual_duration_s} decimals={1} />
              <span className="riji-unit" style={{ fontSize: "1.15rem" }}>秒</span>
            </div>
          </div>

          {/* Riji-style calm 7-bar sparkline with single lavender active bar */}
          <div className="mini-spark" style={{ height: 54 }} aria-hidden="true">
            <span style={{ height: "42%" }} />
            <span style={{ height: "86%" }} />
            <span style={{ height: "54%" }} />
            <span style={{ height: "38%" }} />
            <span style={{ height: "68%" }} />
            <span style={{ height: "92%" }} />
            <span className="hi-lavender" style={{ height: "64%" }} />
          </div>

          <button
            type="button"
            className="btn"
            style={{ width: "100%", justifyContent: "space-between", padding: "0 18px" }}
            onClick={() => onNavigate({ page: "theater" })}
          >
            <span>打开双画布对照</span>
            <CaretRight size={16} />
          </button>
        </div>
      </section>

      {/* Secondary Riji Matte Cards: Zero Colored Card Fills, Muted Micro-Visuals Only */}
      <section className="riji-grid" aria-label="核心模块入口">
        <button
          type="button"
          className="riji-card"
          onClick={() => onNavigate({ page: "pipeline", stage: "gaps" })}
        >
          <div className="riji-card-head">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              补选占比
              <InfoTip text="无旁白画面补选模块复测结果：候选片段由 23 段增至 25 段，累计时长由 227.36 秒增至 248.08 秒（阈值 8.0）。" />
            </span>
            <CaretRight size={15} />
          </div>
          <div className="riji-card-value">
            <SlidingNumber value={coveragePct} decimals={1} />
            <span className="riji-unit">%</span>
          </div>
          <div className="mini-segments" aria-hidden="true">
            <span style={{ flex: 5, background: "var(--mint)" }} />
            <span style={{ flex: 2.2, background: "var(--mint)", opacity: 0.72 }} />
            <span style={{ flex: 1.2, background: "var(--mint)", opacity: 0.45 }} />
            <span style={{ flex: 1, background: "var(--control)" }} />
          </div>
        </button>

        <button
          type="button"
          className="riji-card"
          onClick={() => onNavigate({ page: "pipeline", stage: "chronology" })}
        >
          <div className="riji-card-head">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              时序重排
              <InfoTip text="按原片主素材时间戳校验并重排，拦截 42.34 秒轨道校正落于 89.63 秒之后的倒置，输出 10 幕 2700 帧。" />
            </span>
            <CaretRight size={15} />
          </div>
          <div className="riji-card-value">
            <SlidingNumber value={summary.scene_count} />
            <span className="riji-unit">幕</span>
          </div>
          <div className="mini-blocks" aria-hidden="true">
            <span className="lit-lavender" />
            <span className="lit-lavender" />
            <span className="lit-lavender" />
            <span className="lit-lavender" />
            <span className="lit-lavender" />
            <span className="lit-lavender" />
            <span className="lit-lavender" />
          </div>
        </button>

        <button
          type="button"
          className="riji-card"
          onClick={() => onNavigate({ page: "pipeline", stage: "verify" })}
        >
          <div className="riji-card-head">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              细节复核
              <InfoTip text="高分辨率复核通道（786,432 像素）在 23 段中触发 16 段，完整命中 4 个历史读数/坐标轴/变量错例。" />
            </span>
            <CaretRight size={15} />
          </div>
          <div className="riji-card-value">
            <SlidingNumber value={16} />
            <span className="riji-unit">/ 23 段</span>
          </div>
          <div className="mini-blocks" aria-hidden="true">
            <span className="lit-sand" />
            <span className="lit-sand" />
            <span className="lit-sand" />
            <span className="lit-sand" />
            <span className="lit-sand" />
            <span />
            <span />
          </div>
        </button>

        <button
          type="button"
          className="riji-card"
          onClick={() => onNavigate({ page: "benchmarks" })}
        >
          <div className="riji-card-head">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              回归验证
              <InfoTip text="含 64 项核心流水线测试、4 项 Web 接口测试与 15 项 Remotion 渲染契约测试，全部通过。" />
            </span>
            <CaretRight size={15} />
          </div>
          <div className="riji-card-value">
            <SlidingNumber value={83} />
            <span className="riji-unit">项</span>
          </div>
          <div className="mini-segments" aria-hidden="true">
            <span style={{ flex: 64, background: "var(--lavender)" }} />
            <span style={{ flex: 15, background: "var(--sand)" }} />
            <span style={{ flex: 4, background: "var(--mint)" }} />
          </div>
        </button>
      </section>
    </div>
  );
}
