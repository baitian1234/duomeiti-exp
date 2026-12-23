import { useCallback, useEffect, useRef, useState } from "react";
import { MotionConfig, motion } from "motion/react";
import {
  ChartBar,
  FilmStrip,
  Flask,
  GitBranch,
  House,
  Moon,
  QrCode,
  Sun,
} from "@phosphor-icons/react";
import { api } from "./api";
import { GlassSelect } from "./components/Primitives";
import {
  LanQrSheet,
  NoticeToast,
  TaskProgressPill,
  type ToastMessage,
} from "./components/Overlays";
import { OverviewView, type JumpTarget } from "./views/OverviewView";
import { TheaterView } from "./views/TheaterView";
import { PipelineView, type StageKey } from "./views/PipelineView";
import { LiveLabView, type LabMode } from "./views/LiveLabView";
import { BenchmarksView } from "./views/BenchmarksView";
import { MobileUploadView } from "./views/MobileUploadView";
import type {
  BenchmarkData,
  HealthInfo,
  JobItem,
  RunDetail,
  RunSummary,
  UploadItem,
} from "./types";

type PageKey = "overview" | "theater" | "pipeline" | "lab" | "benchmarks";

const NAV_ITEMS: Array<{ key: PageKey; label: string; icon: typeof FilmStrip }> = [
  { key: "overview", label: "概览", icon: House },
  { key: "theater", label: "剧场对比", icon: FilmStrip },
  { key: "pipeline", label: "处理链路", icon: GitBranch },
  { key: "lab", label: "实时实验", icon: Flask },
  { key: "benchmarks", label: "评测归档", icon: ChartBar },
];

export default function App() {
  if (window.location.pathname === "/upload") {
    return (
      <MotionConfig reducedMotion="user">
        <MobileUploadView />
      </MotionConfig>
    );
  }
  return (
    <MotionConfig reducedMotion="user">
      <StudioShell />
    </MotionConfig>
  );
}

function StudioShell() {
  const [page, setPage] = useState<PageKey>("overview");
  const [pipelineStage, setPipelineStage] = useState<StageKey>("gaps");
  const [labMode, setLabMode] = useState<LabMode>("chronology");
  const [scheme, setScheme] = useState<"dark" | "light">("dark");
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string>("");
  const [detail, setDetail] = useState<RunDetail | null>(null);
  const [benchmarks, setBenchmarks] = useState<BenchmarkData | null>(null);
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [activeJob, setActiveJob] = useState<JobItem | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const sseRef = useRef<EventSource | null>(null);

  const pushToast = useCallback((text: string, tone: "default" | "error" = "default") => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), text, tone });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-scheme", scheme);
  }, [scheme]);

  const refreshRuns = useCallback(async (preferId?: string) => {
    const res = await api.runs();
    setRuns(res.runs);
    if (preferId && res.runs.some((r) => r.id === preferId)) {
      setSelectedRunId(preferId);
    } else if (res.runs.length > 0) {
      setSelectedRunId((cur) => (cur && res.runs.some((r) => r.id === cur) ? cur : res.runs[0].id));
    }
  }, []);

  const refreshUploads = useCallback(async () => {
    try {
      const res = await api.uploads();
      setUploads(res.uploads);
    } catch {
      // ignore transient error
    }
  }, []);

  useEffect(() => {
    api.health().then(setHealth).catch(() => {});
    refreshRuns().catch((err) =>
      pushToast(err instanceof Error ? err.message : "加载案例失败", "error"),
    );
    api.benchmarks().then(setBenchmarks).catch(() => {});
    refreshUploads();
  }, [refreshRuns, refreshUploads, pushToast]);

  useEffect(() => {
    if (!selectedRunId) return;
    api
      .runDetail(selectedRunId)
      .then(setDetail)
      .catch((err) => pushToast(err instanceof Error ? err.message : "读取详情失败", "error"));
  }, [selectedRunId, pushToast]);

  useEffect(() => {
    const timer = window.setInterval(refreshUploads, 6000);
    return () => window.clearInterval(timer);
  }, [refreshUploads]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "1") setPage("overview");
      if (e.key === "2") setPage("theater");
      if (e.key === "3") setPage("pipeline");
      if (e.key === "4") setPage("lab");
      if (e.key === "5") setPage("benchmarks");
      if (e.key === "q" || e.key === "Q") setQrOpen((v) => !v);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const subscribeJob = useCallback(
    (jobId: string) => {
      if (sseRef.current) sseRef.current.close();
      const source = new EventSource(`/api/jobs/${encodeURIComponent(jobId)}/events`);
      sseRef.current = source;

      source.addEventListener("status", (ev) => {
        const payload = JSON.parse((ev as MessageEvent).data);
        setActiveJob((prev) => (prev ? { ...prev, ...payload } : prev));
      });
      source.addEventListener("log", (ev) => {
        const { line } = JSON.parse((ev as MessageEvent).data);
        setActiveJob((prev) => (prev ? { ...prev, logs: [...prev.logs, line] } : prev));
      });
      source.addEventListener("done", (ev) => {
        const finalJob = JSON.parse((ev as MessageEvent).data) as JobItem;
        setActiveJob(finalJob);
        source.close();
        sseRef.current = null;
        if (finalJob.status === "completed") {
          pushToast("任务执行完成");
          refreshRuns();
        } else if (finalJob.status === "failed") {
          pushToast(finalJob.error || "任务执行失败", "error");
        } else if (finalJob.status === "cancelled") {
          pushToast("任务已中止");
        }
      });
      source.onerror = () => {
        source.close();
        sseRef.current = null;
      };
    },
    [pushToast, refreshRuns],
  );

  useEffect(() => {
    return () => {
      if (sseRef.current) sseRef.current.close();
    };
  }, []);

  const handleStartJob = async (
    kind: "demo" | "demo_render" | "quick_condense" | "pipeline",
    uploadId?: string,
    targetSeconds?: number,
  ) => {
    try {
      const job = await api.createJob({
        kind,
        upload_id: uploadId,
        target_seconds: targetSeconds,
      });
      setActiveJob({ ...job, logs: [] });
      subscribeJob(job.id);
      pushToast(`已启动${job.label}`);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "启动任务失败", "error");
    }
  };

  const handleCancelJob = async (jobId: string) => {
    try {
      const updated = await api.cancelJob(jobId);
      setActiveJob(updated);
      pushToast("已发送中止指令");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "中止失败", "error");
    }
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      pushToast("已复制链接");
    } catch {
      pushToast("请手动复制地址", "error");
    }
  };

  const handleOverviewJump = (target: JumpTarget) => {
    if (target.page === "pipeline") {
      setPipelineStage(target.stage);
    } else if (target.page === "lab" && target.mode) {
      setLabMode(target.mode);
    }
    setPage(target.page);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const isJobRunning = activeJob?.status === "running" || activeJob?.status === "queued";

  return (
    <div className="ambient-stage">
      <div className="top-dock-bar">
        <header className="top-dock-wrap">
          <div className="brand-cluster">
            <div className="brand-title">
              <span className="brand-dot">
                <FilmStrip size={16} weight="fill" />
              </span>
              <span>VideoRemake</span>
            </div>
          </div>

          <nav className="liquid-dock" aria-label="主导航">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = page === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  className="liquid-tab"
                  aria-current={active ? "page" : undefined}
                  onClick={() => setPage(item.key)}
                >
                  {active && (
                    <motion.span
                      layoutId="liquid-tab-active"
                      className="liquid-tab-pill"
                      transition={{ type: "spring", stiffness: 460, damping: 34 }}
                    />
                  )}
                  <span className="liquid-tab-label">
                    <Icon size={17} weight={active ? "fill" : "regular"} />
                    <span>{item.label}</span>
                  </span>
                </button>
              );
            })}
          </nav>

          <div className="dock-right">
            {runs.length > 0 && (
              <div className="case-picker-wrap">
                <GlassSelect
                  ariaLabel="切换案例"
                  value={selectedRunId}
                  onChange={setSelectedRunId}
                  options={runs.map((r) => ({
                    value: r.id,
                    label: r.label,
                    meta: `${r.actual_duration_s.toFixed(0)} 秒`,
                  }))}
                />
              </div>
            )}
            <div className="dock-actions">
              <button
                type="button"
                className="glass-orb"
                aria-label="局域网扫码"
                title="局域网扫码"
                onClick={() => setQrOpen(true)}
              >
                <QrCode size={18} />
              </button>
              <button
                type="button"
                className="glass-orb"
                aria-label={scheme === "dark" ? "切换浅色" : "切换暗色"}
                title={scheme === "dark" ? "切换浅色" : "切换暗色"}
                onClick={() => setScheme((s) => (s === "dark" ? "light" : "dark"))}
              >
                {scheme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
              </button>
            </div>
          </div>
        </header>
      </div>

      <main className="canvas-main">
        {detail ? (
          <motion.div
            key={`${page}-${detail.summary.id}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
          >
            {page === "overview" && <OverviewView detail={detail} onNavigate={handleOverviewJump} />}
            {page === "theater" && <TheaterView detail={detail} onToast={pushToast} />}
            {page === "pipeline" && (
              <PipelineView
                detail={detail}
                initialStage={pipelineStage}
                onStageChange={setPipelineStage}
              />
            )}
            {page === "lab" && (
              <LiveLabView
                detail={detail}
                health={health}
                uploads={uploads}
                activeJob={activeJob}
                initialMode={labMode}
                onModeChange={setLabMode}
                onUploadsChange={refreshUploads}
                onStartJob={handleStartJob}
                onCancelJob={handleCancelJob}
                onDismissJob={() => setActiveJob(null)}
                onOpenRun={(runId) => {
                  refreshRuns(runId);
                  setPage("theater");
                }}
                onOpenQr={() => setQrOpen(true)}
                onToast={pushToast}
              />
            )}
            {page === "benchmarks" && <BenchmarksView benchmarks={benchmarks} detail={detail} />}
          </motion.div>
        ) : (
          <div className="panel">
            <div className="video-empty" style={{ minHeight: 320 }}>
              <span>正在载入案例</span>
            </div>
          </div>
        )}
      </main>

      <TaskProgressPill
        label={isJobRunning ? activeJob?.stage ?? "执行中" : null}
        onClick={() => setPage("lab")}
      />
      <NoticeToast toast={toast} />
      <LanQrSheet open={qrOpen} health={health} onClose={() => setQrOpen(false)} onCopy={handleCopy} />
    </div>
  );
}
