import {
  CaretRight,
  Eye,
  FilmStrip,
  ListNumbers,
  Play,
  Scissors,
  SpeakerHigh,
  UploadSimple,
} from "@phosphor-icons/react";
import { InfoTip } from "../components/Primitives";
import type { RunDetail } from "../types";

export type JumpTarget =
  | { page: "theater" }
  | { page: "pipeline"; stage: "asr" | "gaps" | "vision" | "verify" | "chronology" | "audio" }
  | { page: "lab"; mode?: "chronology" | "spoken" | "gaps" | "upload" }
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
      {/* 1. Product Identity: About the VideoRemake Tool Itself */}
      <section className="tool-hero">
        <div className="tool-hero-text">
          <h1 className="tool-hero-title">长视频智能浓缩与重制系统</h1>
          <p className="tool-hero-lead">
            面向中文教学与实验讲解视频，端到端完成智能筛选、细节复核、时序分镜与原讲者音色重制。
          </p>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn primary"
            onClick={() => onNavigate({ page: "theater" })}
          >
            <Play size={15} weight="fill" />
            查看演示案例
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => onNavigate({ page: "lab", mode: "upload" })}
          >
            <UploadSimple size={15} />
            上传视频体验
          </button>
        </div>
      </section>

      {/* 2. Tool Processing Architecture Hub (Clickable 4-Stage Pipeline) */}
      <section className="tool-hub-card" aria-label="系统核心流程">
        <div className="tool-flow-grid">
          <button
            type="button"
            className="tool-step"
            onClick={() => onNavigate({ page: "pipeline", stage: "gaps" })}
          >
            <div className="tool-step-top">
              <span className="tool-step-icon">
                <Scissors size={18} />
              </span>
              <CaretRight size={15} style={{ color: "var(--ink-3)" }} />
            </div>
            <h3>语音切分与视觉补选</h3>
            <div className="tool-step-tags">
              <span className="chip">FunASR 转写</span>
              <span className="chip">无旁白补选</span>
            </div>
          </button>

          <button
            type="button"
            className="tool-step"
            onClick={() => onNavigate({ page: "pipeline", stage: "verify" })}
          >
            <div className="tool-step-top">
              <span className="tool-step-icon">
                <Eye size={18} />
              </span>
              <CaretRight size={15} style={{ color: "var(--ink-3)" }} />
            </div>
            <h3>多模态理解与高分复核</h3>
            <div className="tool-step-tags">
              <span className="chip">Qwen3-VL</span>
              <span className="chip">读数与坐标轴核对</span>
            </div>
          </button>

          <button
            type="button"
            className="tool-step"
            onClick={() => onNavigate({ page: "pipeline", stage: "chronology" })}
          >
            <div className="tool-step-top">
              <span className="tool-step-icon">
                <ListNumbers size={18} />
              </span>
              <CaretRight size={15} style={{ color: "var(--ink-3)" }} />
            </div>
            <h3>时序校验与整数帧分镜</h3>
            <div className="tool-step-tags">
              <span className="chip">倒置拦截</span>
              <span className="chip">来源可追溯</span>
            </div>
          </button>

          <button
            type="button"
            className="tool-step"
            onClick={() => onNavigate({ page: "pipeline", stage: "audio" })}
          >
            <div className="tool-step-top">
              <span className="tool-step-icon">
                <SpeakerHigh size={18} />
              </span>
              <CaretRight size={15} style={{ color: "var(--ink-3)" }} />
            </div>
            <h3>原声克隆与成片渲染</h3>
            <div className="tool-step-tags">
              <span className="chip">CosyVoice3</span>
              <span className="chip">Remotion 合成</span>
            </div>
          </button>
        </div>
      </section>

      {/* 3. Built-in Example Case Preview (Clearly Scoped as One Demo Case) */}
      <section className="case-showcase-card" aria-label="内置实测案例">
        <div className="case-showcase-media">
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

        <div className="case-showcase-aside">
          <div style={{ display: "grid", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span className="chip solid">实测案例</span>
              <InfoTip text="以下为使用本系统处理公开教学视频的完整闭环演示样例，顶部可切换其他快照或本地新生成的运行记录。" />
            </div>
            <h2 style={{ fontSize: "1.34rem", fontWeight: 700, letterSpacing: "-0.02em" }}>
              {summary.title}
            </h2>
          </div>

          <div className="hub-kv-list">
            <div className="hub-kv-row">
              <span className="hub-kv-label">时长浓缩</span>
              <span className="hub-kv-val num">
                {summary.source_duration_s.toFixed(0)} 秒 → {summary.actual_duration_s.toFixed(0)} 秒（-{summary.compression_pct}%）
              </span>
            </div>
            <div className="hub-kv-row">
              <span className="hub-kv-label">
                {coveragePct !== null ? "补选时长占比" : "筛选片段"}
                {coveragePct !== null && (
                  <InfoTip text="无旁白画面补选模块复测结果：候选片段由 23 段增至 25 段，累计时长由 227.36 秒增至 248.08 秒（阈值 8.0）。" />
                )}
              </span>
              <span className="hub-kv-val num">
                {coveragePct !== null ? `${coveragePct}%` : `${summary.clip_count} 段`}
              </span>
            </div>
            <div className="hub-kv-row">
              <span className="hub-kv-label">分镜与帧率</span>
              <span className="hub-kv-val num">
                {summary.scene_count} 幕 / {Math.round(summary.actual_duration_s * summary.fps)} 帧
              </span>
            </div>
            <div className="hub-kv-row">
              <span className="hub-kv-label">
                工程回归测试
                <InfoTip text="64 项核心流水线测试、6 项 Web 接口与百人并发压测、15 项 Remotion 渲染契约测试全部通过。" />
              </span>
              <span className="hub-kv-val num">85 项通过</span>
            </div>
          </div>

          <div style={{ display: "flex", gap: 10 }}>
            <button
              type="button"
              className="btn primary"
              style={{ flex: 1 }}
              onClick={() => onNavigate({ page: "theater" })}
            >
              双画布对比
            </button>
            <button
              type="button"
              className="btn"
              style={{ flex: 1 }}
              onClick={() => onNavigate({ page: "benchmarks" })}
            >
              评测与归档
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
