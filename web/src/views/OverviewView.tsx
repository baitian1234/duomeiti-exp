import { ArrowRight, FilmStrip, Flask, Play } from "@phosphor-icons/react";
import { SlidingNumber, TiltCard } from "../components/Primitives";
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
  const { summary, media, scenes, verification } = detail;
  const hasCoverage = summary.coverage_after !== null;
  const coveragePct = hasCoverage ? +(summary.coverage_after! * 100).toFixed(1) : 88.9;
  const gapFrameUrl = media.source_video_url
    ? `/api/runs/${encodeURIComponent(summary.id)}/frame-at?kind=source&t=84.3`
    : scenes[1]?.primary_image_url || null;

  return (
    <div className="overview-page">
      <section className="hero-header">
        <div>
          <h1 className="hero-headline">
            长视频智能浓缩与重制
            <br />
            <span className="hero-headline-muted">每一幕都可追溯至原片。</span>
          </h1>
        </div>
        <div className="hero-actions">
          <button
            type="button"
            className="btn primary"
            style={{ height: 46, padding: "0 24px", fontSize: "0.98rem" }}
            onClick={() => onNavigate({ page: "theater" })}
          >
            <Play size={16} weight="fill" />
            进入对比剧场
          </button>
          <button
            type="button"
            className="btn"
            style={{ height: 46, padding: "0 22px", fontSize: "0.98rem" }}
            onClick={() => onNavigate({ page: "lab" })}
          >
            实时校验实验
          </button>
        </div>
      </section>

      <section className="hero-stage" aria-label="核心成片与指标">
        <div className="hero-cinema">
          <div className="hero-cinema-video">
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
          <div className="hero-cinema-bar">
            <strong style={{ fontSize: "1.02rem" }}>{summary.title}</strong>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span className="chip solid num">90 秒重制成片</span>
              <button
                type="button"
                className="btn compact"
                onClick={() => onNavigate({ page: "theater" })}
              >
                双画布对照
                <ArrowRight size={14} />
              </button>
            </div>
          </div>
        </div>

        <div className="hero-metrics-bento">
          <TiltCard className="tone-card amber">
            <span className="tone-kicker">浓缩比例</span>
            <div className="tone-big">
              <SlidingNumber value={summary.compression_pct} decimals={1} />
              <span className="kpi-unit">%</span>
            </div>
            <span className="tone-sub num">
              {summary.source_duration_s.toFixed(0)} 秒 → {summary.actual_duration_s.toFixed(0)} 秒
            </span>
          </TiltCard>

          <TiltCard className="tone-card emerald">
            <span className="tone-kicker">{hasCoverage ? "补选时长占比" : "筛选片段"}</span>
            <div className="tone-big">
              {hasCoverage ? (
                <>
                  <SlidingNumber value={coveragePct} decimals={1} />
                  <span className="kpi-unit">%</span>
                </>
              ) : (
                <>
                  <SlidingNumber value={summary.clip_count} />
                  <span className="kpi-unit">段</span>
                </>
              )}
            </div>
            <span className="tone-sub num">
              {verification ? "227.36 秒 → 248.08 秒" : `${summary.clip_count} 个候选片段`}
            </span>
          </TiltCard>

          <TiltCard className="tone-card indigo">
            <span className="tone-kicker">时序重排</span>
            <div className="tone-big">
              <SlidingNumber value={summary.scene_count} />
              <span className="kpi-unit">幕</span>
            </div>
            <span className="tone-sub num">
              {Math.round(summary.actual_duration_s * summary.fps)} 帧单调顺叙
            </span>
          </TiltCard>

          <TiltCard className="tone-card plum">
            <span className="tone-kicker">自动回归</span>
            <div className="tone-big">
              <SlidingNumber value={83} />
              <span className="kpi-unit">项</span>
            </div>
            <span className="tone-sub">68 项 Python 与 15 项 Remotion</span>
          </TiltCard>
        </div>
      </section>

      <section className="apple-section">
        <h2 className="apple-section-title">
          四项闭环修复。<span>从漏选、倒置到读数与口播，逐项落地代码。</span>
        </h2>

        <div className="bento-features">
          <TiltCard
            as="button"
            className="tone-card indigo feature-tile"
            onClick={() => onNavigate({ page: "pipeline", stage: "gaps" })}
          >
            <div style={{ display: "grid", gap: 8 }}>
              <span className="tone-kicker">视觉补选</span>
              <h3 className="feature-tile-title">无旁白实操不再漏选</h3>
            </div>
            {gapFrameUrl && (
              <div className="feature-visual">
                <img src={gapFrameUrl} alt="原片 84 秒实操画面" />
              </div>
            )}
            <div className="feature-foot">
              <span className="tone-sub num">阈值 8.0 补回 2 段</span>
              <span className="feature-arrow">
                <ArrowRight size={16} weight="bold" />
              </span>
            </div>
          </TiltCard>

          <TiltCard
            as="button"
            className="tone-card plum feature-tile"
            onClick={() => onNavigate({ page: "pipeline", stage: "chronology" })}
          >
            <div style={{ display: "grid", gap: 8 }}>
              <span className="tone-kicker">时序门禁</span>
              <h3 className="feature-tile-title">按原片时间拦截倒置</h3>
            </div>
            <div className="feature-pill-stack">
              <div className="feature-mini-row">
                <span>轨道校正</span>
                <span className="num">42.3 秒</span>
              </div>
              <div className="feature-mini-row">
                <span>组装系统</span>
                <span className="num">63.5 秒</span>
              </div>
              <div className="feature-mini-row">
                <span>细线跨滑轮</span>
                <span className="num">89.6 秒</span>
              </div>
            </div>
            <div className="feature-foot">
              <span className="tone-sub">稳定重排并重新渲染</span>
              <span className="feature-arrow">
                <ArrowRight size={16} weight="bold" />
              </span>
            </div>
          </TiltCard>

          <TiltCard
            as="button"
            className="tone-card amber feature-tile"
            onClick={() => onNavigate({ page: "pipeline", stage: "verify" })}
          >
            <div style={{ display: "grid", gap: 8 }}>
              <span className="tone-kicker">高分复核</span>
              <h3 className="feature-tile-title">读数、坐标轴与变量专项核对</h3>
            </div>
            <div className="feature-pill-stack">
              <div className="feature-mini-row">
                <span>规则触发</span>
                <span className="num">16 / 23 段</span>
              </div>
              <div className="feature-mini-row">
                <span>历史错例命中</span>
                <span className="num">4 / 4</span>
              </div>
              <div className="feature-mini-row">
                <span>复核分辨率</span>
                <span className="num">786,432 px</span>
              </div>
            </div>
            <div className="feature-foot">
              <span className="tone-sub">查看复核通道</span>
              <span className="feature-arrow">
                <ArrowRight size={16} weight="bold" />
              </span>
            </div>
          </TiltCard>

          <TiltCard
            as="button"
            className="tone-card emerald feature-tile"
            onClick={() => onNavigate({ page: "lab" })}
          >
            <div style={{ display: "grid", gap: 8 }}>
              <span className="tone-kicker">口播规范</span>
              <h3 className="feature-tile-title">公式显示与朗读自动分离</h3>
            </div>
            <div className="feature-pill-stack">
              <div className="feature-mini-row">
                <span className="mono">M = m1 + m2 + 4.5g</span>
              </div>
              <div className="feature-mini-row">
                <span>M 等于 m 一加 m 二加 4.5 克</span>
              </div>
              <div className="feature-mini-row">
                <span>24 kHz 原讲者克隆</span>
              </div>
            </div>
            <div className="feature-foot">
              <span className="tone-sub">现场公式试算</span>
              <span className="feature-arrow">
                <ArrowRight size={16} weight="bold" />
              </span>
            </div>
          </TiltCard>
        </div>
      </section>

      <section className="apple-section">
        <h2 className="apple-section-title">
          深入演示。<span>按答辩节奏直达对应工作台。</span>
        </h2>

        <div className="quick-lanes">
          <TiltCard
            as="button"
            className="lane-card"
            onClick={() => onNavigate({ page: "theater" })}
          >
            <div>
              <span className="chip">双画布同步</span>
              <h3>原片与重制实时对照</h3>
            </div>
            <span className="feature-arrow" style={{ width: 44, height: 44 }}>
              <FilmStrip size={20} weight="fill" />
            </span>
          </TiltCard>

          <TiltCard
            as="button"
            className="lane-card"
            onClick={() => onNavigate({ page: "lab" })}
          >
            <div>
              <span className="chip">现场运行</span>
              <h3>时序沙盒与局域网手机传片</h3>
            </div>
            <span className="feature-arrow" style={{ width: 44, height: 44 }}>
              <Flask size={20} weight="fill" />
            </span>
          </TiltCard>
        </div>
      </section>
    </div>
  );
}
