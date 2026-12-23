import { useCallback, useEffect, useRef, useState } from "react";
import { MotionConfig, motion } from "motion/react";
import {
  ChartBar,
  FilmStrip,
  Flask,
  GitBranch,
  Moon,
  QrCode,
  Sun,
} from "@phosphor-icons/react";
import { api } from "./api";
import {
  LanQrSheet,
  NoticeToast,
  TaskProgressPill,
  type ToastMessage,
} from "./components/Overlays";
import { TheaterView } from "./views/TheaterView";
import { PipelineView } from "./views/PipelineView";
import { LiveLabView } from "./views/LiveLabView";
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

type PageKey = "theater" | "pipeline" | "lab" | "benchmarks";

const NAV_ITEMS: Array<{ key: PageKey; label: string; kbd: string; icon: typeof FilmStrip }> = [
  { key: "theater", label: "剧场对比", kbd: "1", icon: FilmStrip },
  { key: "pipeline", label: "处理链路", kbd: "2", icon: GitBranch },
  { key: "lab", label: "实时实验", kbd: "3", icon: Flask },
  { key: "benchmarks", label: "评测归档", kbd: "4", icon: ChartBar },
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
  const [page, setPage] = useState<PageKey>("theater");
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

  // Periodically pick up videos uploaded from phone over LAN
  useEffect(() => {
    const timer = window.setInterval(refreshUploads, 6000);
    return () => window.clearInterval(timer);
  }, [refreshUploads]);

  // Keyboard navigation shortcuts for classroom presentation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "1") setPage("theater");
      if (e.key === "2") setPage("pipeline");
      if (e.key === "3") setPage("lab");
      if (e.key === "4") setPage("benchmarks");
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
    kind: "demo" | "demo_render" | "pipeline",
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

  const isJobRunning = activeJob?.status === "running" || activeJob?.status === "queued";
  const activeNav = NAV_ITEMS.find((n) => n.key === page)!;

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <FilmStrip size={18} weight="fill" />
          </div>
          <strong>VideoRemake</strong>
        </div>

        <nav className="nav" aria-label="主导航">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = page === item.key;
            return (
              <button
                key={item.key}
                type="button"
                className="nav-item"
                aria-current={active ? "page" : undefined}
                onClick={() => setPage(item.key)}
              >
                {active && (
                  <motion.span
                    layoutId="sidebar-active"
                    className="nav-pill"
                    transition={{ type: "spring", stiffness: 460, damping: 36 }}
                  />
                )}
                <span className="nav-item-content">
                  <Icon size={17} weight={active ? "fill" : "regular"} />
                  <span>{item.label}</span>
                  <span className="nav-kbd mono">{item.kbd}</span>
                </span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-foot">
          <button type="button" className="sidebar-tool" onClick={() => setQrOpen(true)}>
            <QrCode size={16} />
            <span>局域网扫码</span>
          </button>
          <button
            type="button"
            className="sidebar-tool"
            onClick={() => setScheme((s) => (s === "dark" ? "light" : "dark"))}
          >
            {scheme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            <span>{scheme === "dark" ? "浅色外观" : "暗色外观"}</span>
          </button>
          <div className="system-badge">
            <span className={`status-dot${isJobRunning ? " busy" : ""}`} />
            <span>{isJobRunning ? activeJob?.stage : health ? "本地服务在线" : "连接中"}</span>
          </div>
        </div>
      </aside>

      <main className="main">
        <header className="page-header">
          <h1>{activeNav.label}</h1>
          <div className="header-controls">
            {runs.length > 0 && (
              <select
                className="select-box"
                aria-label="切换运行案例"
                value={selectedRunId}
                onChange={(e) => setSelectedRunId(e.target.value)}
              >
                {runs.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            )}
            <button type="button" className="btn" onClick={() => setQrOpen(true)}>
              <QrCode size={15} />
              局域网
            </button>
          </div>
        </header>

        {detail ? (
          <>
            {page === "theater" && <TheaterView detail={detail} onToast={pushToast} />}
            {page === "pipeline" && <PipelineView detail={detail} />}
            {page === "lab" && (
              <LiveLabView
                detail={detail}
                health={health}
                uploads={uploads}
                activeJob={activeJob}
                onUploadsChange={refreshUploads}
                onStartJob={handleStartJob}
                onCancelJob={handleCancelJob}
                onOpenRun={(runId) => {
                  refreshRuns(runId);
                  setPage("theater");
                }}
                onOpenQr={() => setQrOpen(true)}
                onToast={pushToast}
              />
            )}
            {page === "benchmarks" && <BenchmarksView benchmarks={benchmarks} detail={detail} />}
          </>
        ) : (
          <div className="panel">
            <div className="video-empty" style={{ minHeight: 280 }}>
              <span>正在读取案例数据</span>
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
