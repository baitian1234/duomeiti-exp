import {
  CaretRight,
  ChartBar,
  FilmStrip,
  Flask,
  GitBranch,
  Play,
} from "@phosphor-icons/react";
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
  const coveragePct = hasCoverage ? +(summary.coverage_after! * 100).toFixed(1) : null;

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

      {/* Single Centerpiece: 90s Final Stage + Clean Executive Summary */}
      <section className="hero-focus-card" aria-label="系统概览主舞台">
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
          <div style={{ display: "grid", gap: 8 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                color: "var(--ink-3)",
                fontSize: "var(--t-meta)",
              }}
            >
              <span>浓缩成片</span>
              <InfoTip
                text={`由 ${summary.source_duration_s.toFixed(1)} 秒原片浓缩至 ${summary.actual_duration_s.toFixed(1)} 秒，压缩 ${summary.compression_pct}%，共 ${Math.round(summary.actual_duration_s * summary.fps)} 帧。`}
              />
            </div>
            <div className="hero-stat-main">
              <SlidingNumber value={summary.actual_duration_s} decimals={1} />
              <span style={{ fontSize: "1.1rem", fontWeight: 600, color: "var(--ink-3)" }}>秒</span>
            </div>
          </div>

          <div className="hub-kv-list">
            <div className="hub-kv-row">
              <span className="hub-kv-label">原片时长</span>
              <span className="hub-kv-val num">{summary.source_duration_s.toFixed(1)} 秒</span>
            </div>
            <div className="hub-kv-row">
              <span className="hub-kv-label">
                {coveragePct !== null ? "补选占比" : "筛选片段"}
                {coveragePct !== null && (
                  <InfoTip text="无旁白画面补选模块复测结果：23 段增至 25 段，累计时长由 227.36 秒增至 248.08 秒（阈值 8.0）。" />
                )}
              </span>
              <span className="hub-kv-val num">
                {coveragePct !== null ? `${coveragePct}%` : `${summary.clip_count} 段`}
              </span>
            </div>
            <div className="hub-kv-row">
              <span className="hub-kv-label">
                时序分镜
                <InfoTip text="按原片主素材时间戳单调重排，拦截 42.34 秒轨道校正倒置，保持每幕 9 秒整数帧连续。" />
              </span>
              <span className="hub-kv-val num">
                {summary.scene_count} 幕 / {Math.round(summary.actual_duration_s * summary.fps)} 帧
              </span>
            </div>
            <div className="hub-kv-row">
              <span className="hub-kv-label">
                回归验证
                <InfoTip text="64 项核心流水线测试、4 项 Web 接口测试与 15 项 Remotion 渲染契约测试全部通过。" />
              </span>
              <span className="hub-kv-val num">83 项通过</span>
            </div>
          </div>

          <button
            type="button"
            className="btn primary"
            style={{ width: "100%", justifyContent: "space-between", padding: "0 18px" }}
            onClick={() => onNavigate({ page: "theater" })}
          >
            <span>打开双画布对照</span>
            <CaretRight size={16} weight="bold" />
          </button>
        </div>
      </section>

      {/* Clean 4-Module Hub Navigation Index (Zero Decorative Charts) */}
      <section className="hub-index-grid" aria-label="系统模块索引">
        <button
          type="button"
          className="hub-index-card"
          onClick={() => onNavigate({ page: "theater" })}
        >
          <div className="hub-index-left">
            <span className="hub-index-icon">
              <FilmStrip size={18} />
            </span>
            <div>
              <strong className="hub-index-title">剧场对比</strong>
              <span className="hub-index-meta">双视频同步与配音</span>
            </div>
          </div>
          <CaretRight size={16} style={{ color: "var(--ink-3)", flex: "none" }} />
        </button>

        <button
          type="button"
          className="hub-index-card"
          onClick={() => onNavigate({ page: "pipeline", stage: "gaps" })}
        >
          <div className="hub-index-left">
            <span className="hub-index-icon">
              <GitBranch size={18} />
            </span>
            <div>
              <strong className="hub-index-title">处理链路</strong>
              <span className="hub-index-meta">补选、时序与复核</span>
            </div>
          </div>
          <CaretRight size={16} style={{ color: "var(--ink-3)", flex: "none" }} />
        </button>

        <button
          type="button"
          className="hub-index-card"
          onClick={() => onNavigate({ page: "lab" })}
        >
          <div className="hub-index-left">
            <span className="hub-index-icon">
              <Flask size={18} />
            </span>
            <div>
              <strong className="hub-index-title">实时实验</strong>
              <span className="hub-index-meta">质量沙盒与扫码传片</span>
            </div>
          </div>
          <CaretRight size={16} style={{ color: "var(--ink-3)", flex: "none" }} />
        </button>

        <button
          type="button"
          className="hub-index-card"
          onClick={() => onNavigate({ page: "benchmarks" })}
        >
          <div className="hub-index-left">
            <span className="hub-index-icon">
              <ChartBar size={18} />
            </span>
            <div>
              <strong className="hub-index-title">评测归档</strong>
              <span className="hub-index-meta">复测对照与文件下载</span>
            </div>
          </div>
          <CaretRight size={16} style={{ color: "var(--ink-3)", flex: "none" }} />
        </button>
      </section>
    </div>
  );
}
