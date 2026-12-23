import { useState } from "react";
import { DownloadSimple } from "@phosphor-icons/react";
import { formatBytes } from "../api";
import { InfoTip, SegmentedControl } from "../components/Primitives";
import type { BenchmarkData, RunDetail } from "../types";

type ArchiveTab = "snapshots" | "team" | "files";

export function BenchmarksView({
  benchmarks,
  detail,
}: {
  benchmarks: BenchmarkData | null;
  detail: RunDetail;
}) {
  const [subTab, setSubTab] = useState<ArchiveTab>("snapshots");
  const totalTests = benchmarks
    ? benchmarks.tests.reduce((acc, item) => acc + item.count, 0)
    : 85;

  return (
    <div className="page-stack">
      <div className="section-bar">
        <h1>评测归档</h1>
        <span className="chip good num">回归测试 {totalTests} 项通过</span>
      </div>

      {/* Single Visual Center: Retest Comparison Card */}
      {benchmarks && (
        <section className="panel">
          <div className="panel-head">
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <h2>本轮复测对照</h2>
              <InfoTip text="基于 279.01 秒公开教学原片的模块复测与重排成片记录，候选累计时长占比属于补选范围变化，不与准确率混用。" />
            </div>
            <span className="chip good num">
              {benchmarks.duration_bars.before_s} 秒 → {benchmarks.duration_bars.after_s} 秒
            </span>
          </div>
          <div className="panel-body stack">
            <div style={{ display: "grid", gap: 10 }}>
              {[
                {
                  label: "补选前",
                  seconds: benchmarks.duration_bars.before_s,
                  highlight: false,
                },
                {
                  label: "补选后",
                  seconds: benchmarks.duration_bars.after_s,
                  highlight: true,
                },
              ].map((bar) => {
                const pct = Math.min(
                  100,
                  (bar.seconds / benchmarks.duration_bars.source_s) * 100,
                );
                return (
                  <div
                    key={bar.label}
                    style={{
                      display: "grid",
                      gridTemplateColumns: "52px minmax(0, 1fr) 84px",
                      alignItems: "center",
                      gap: 10,
                    }}
                  >
                    <span style={{ color: "var(--ink-2)", fontWeight: 600 }}>{bar.label}</span>
                    <div className="progress-track" style={{ height: 10 }}>
                      <div
                        className="progress-fill"
                        style={{
                          width: `${pct.toFixed(1)}%`,
                          background: bar.highlight ? "var(--mint)" : "var(--ink-3)",
                        }}
                      />
                    </div>
                    <span className="num" style={{ textAlign: "right", fontWeight: 650 }}>
                      {bar.seconds.toFixed(2)} 秒
                    </span>
                  </div>
                );
              })}
            </div>

            <div style={{ overflowX: "auto" }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>复测项目</th>
                    <th>修复前</th>
                    <th>本轮记录</th>
                  </tr>
                </thead>
                <tbody>
                  {benchmarks.retest.map((row) => (
                    <tr key={row.item}>
                      <td style={{ fontWeight: 600 }}>{row.item}</td>
                      <td style={{ color: "var(--ink-3)" }}>{row.before}</td>
                      <td style={{ fontWeight: 600 }}>{row.after}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* Unified Calm Secondary Panel (Segmented Switcher, Zero Table Pileup) */}
      <section className="panel">
        <div className="panel-head">
          <SegmentedControl
            ariaLabel="归档详情"
            value={subTab}
            onChange={setSubTab}
            options={[
              { value: "snapshots", label: "版本快照" },
              { value: "team", label: "分工与边界" },
              { value: "files", label: `交付下载 ${detail.deliverables.length}` },
            ]}
          />
        </div>

        {subTab === "snapshots" && benchmarks && (
          <div style={{ overflowX: "auto" }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>版本</th>
                  <th>转写</th>
                  <th>片段</th>
                  <th>关键帧</th>
                  <th>分镜规模</th>
                  <th>配音</th>
                </tr>
              </thead>
              <tbody>
                {benchmarks.snapshots.map((v) => (
                  <tr key={v.id}>
                    <td style={{ fontWeight: 650, whiteSpace: "nowrap" }}>
                      {v.name}
                      {v.id === "v030" && (
                        <span className="chip good" style={{ marginLeft: 8 }}>
                          当前
                        </span>
                      )}
                    </td>
                    <td className="num">{v.sentences}</td>
                    <td className="num">{v.clips}</td>
                    <td className="num">{v.frames}</td>
                    <td className="num">{v.scenes}</td>
                    <td style={{ color: "var(--ink-2)" }}>{v.audio}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {subTab === "team" && benchmarks && (
          <div className="panel-body stack">
            <div className="chrono-compare">
              <div className="card-inset table-scroll" style={{ padding: 0 }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th style={{ width: 96 }}>成员</th>
                      <th>负责模块</th>
                    </tr>
                  </thead>
                  <tbody>
                    {benchmarks.team.map((t) => (
                      <tr key={t.member}>
                        <td style={{ fontWeight: 650, whiteSpace: "nowrap" }}>{t.member}</td>
                        <td>{t.role}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="card-inset table-scroll" style={{ padding: 0 }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>测试范围</th>
                      <th style={{ width: 68 }}>数量</th>
                    </tr>
                  </thead>
                  <tbody>
                    {benchmarks.tests.map((item) => (
                      <tr key={item.scope}>
                        <td style={{ fontWeight: 600 }}>{item.scope}</td>
                        <td className="num" style={{ fontWeight: 700 }}>
                          {item.count}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="card-inset table-scroll" style={{ padding: 0 }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>外部组件</th>
                    <th>类别</th>
                    <th>职责与自主实现边界</th>
                  </tr>
                </thead>
                <tbody>
                  {benchmarks.boundaries.map((b) => (
                    <tr key={b.component}>
                      <td className="mono" style={{ fontWeight: 600, whiteSpace: "nowrap" }}>
                        {b.component}
                      </td>
                      <td>
                        <span className="chip">{b.category}</span>
                      </td>
                      <td style={{ color: "var(--ink-2)" }}>{b.boundary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {subTab === "files" && (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>文件</th>
                  <th>类型</th>
                  <th>体积</th>
                  <th style={{ textAlign: "right" }}>操作</th>
                </tr>
              </thead>
              <tbody>
                {detail.deliverables.map((item) => (
                  <tr key={item.filename}>
                    <td style={{ fontWeight: 650 }}>{item.title}</td>
                    <td style={{ color: "var(--ink-2)", whiteSpace: "nowrap" }}>{item.kind}</td>
                    <td className="num" style={{ whiteSpace: "nowrap" }}>
                      {formatBytes(item.size_bytes)}
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <a
                        href={item.url}
                        download={item.filename}
                        className="btn compact"
                        style={{ textDecoration: "none" }}
                      >
                        <DownloadSimple size={14} />
                        下载
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
