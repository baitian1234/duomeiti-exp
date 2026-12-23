import { DownloadSimple } from "@phosphor-icons/react";
import { formatBytes } from "../api";
import type { BenchmarkData, RunDetail } from "../types";

export function BenchmarksView({
  benchmarks,
  detail,
}: {
  benchmarks: BenchmarkData | null;
  detail: RunDetail;
}) {
  const totalTests = benchmarks
    ? benchmarks.tests.reduce((acc, item) => acc + item.count, 0)
    : 83;

  return (
    <div style={{ display: "grid", gap: 22 }}>
      <div className="section-bar">
        <h1>评测归档</h1>
        <span className="chip num">{detail.deliverables.length} 项交付物</span>
      </div>

      {benchmarks && (
        <section className="panel">
          <div className="panel-head">
            <h2>本轮复测对照</h2>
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
                      gridTemplateColumns: "64px 1fr 120px",
                      alignItems: "center",
                      gap: 12,
                    }}
                  >
                    <span style={{ fontWeight: 600 }}>{bar.label}</span>
                    <div className="progress-track" style={{ height: 12 }}>
                      <div
                        className="progress-fill"
                        style={{
                          width: `${pct.toFixed(1)}%`,
                          background: bar.highlight ? "var(--good-ink)" : "var(--ink-3)",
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
                      <td style={{ fontWeight: 650 }}>{row.item}</td>
                      <td style={{ color: "var(--ink-2)" }}>{row.before}</td>
                      <td style={{ fontWeight: 600 }}>{row.after}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {benchmarks && (
        <section className="panel">
          <div className="panel-head">
            <h2>两期快照与交付产物</h2>
            <span className="chip">原片 279.01 秒</span>
          </div>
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
                  <th>范围</th>
                </tr>
              </thead>
              <tbody>
                {benchmarks.snapshots.map((v) => (
                  <tr key={v.id}>
                    <td style={{ fontWeight: 700, whiteSpace: "nowrap" }}>
                      {v.name}
                      {v.id === "v030" && (
                        <span className="chip good" style={{ marginLeft: 8 }}>
                          当前成片
                        </span>
                      )}
                    </td>
                    <td className="num">{v.sentences}</td>
                    <td className="num">{v.clips}</td>
                    <td className="num">{v.frames}</td>
                    <td className="num">{v.scenes}</td>
                    <td>{v.audio}</td>
                    <td style={{ color: "var(--ink-2)" }}>{v.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {benchmarks && (
        <div className="chrono-compare">
          <section className="panel">
            <div className="panel-head">
              <h2>项目分工</h2>
              <span className="chip">4 名成员</span>
            </div>
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ width: 100 }}>成员</th>
                  <th>负责模块</th>
                </tr>
              </thead>
              <tbody>
                {benchmarks.team.map((t) => (
                  <tr key={t.member}>
                    <td style={{ fontWeight: 700 }}>{t.member}</td>
                    <td>{t.role}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>回归测试覆盖</h2>
              <span className="chip good num">共 {totalTests} 项通过</span>
            </div>
            <table className="data-table">
              <thead>
                <tr>
                  <th>测试范围</th>
                  <th style={{ width: 76 }}>数量</th>
                  <th>验证内容</th>
                </tr>
              </thead>
              <tbody>
                {benchmarks.tests.map((item) => (
                  <tr key={item.scope}>
                    <td style={{ fontWeight: 650 }}>{item.scope}</td>
                    <td className="num" style={{ fontWeight: 700 }}>
                      {item.count}
                    </td>
                    <td style={{ color: "var(--ink-2)" }}>{item.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
      )}

      {benchmarks && (
        <section className="panel">
          <div className="panel-head">
            <h2>外部组件与自主实现边界</h2>
          </div>
          <div style={{ overflowX: "auto" }}>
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
                    <td className="mono" style={{ fontWeight: 650, whiteSpace: "nowrap" }}>
                      {b.component}
                    </td>
                    <td>
                      <span className="chip">{b.category}</span>
                    </td>
                    <td>{b.boundary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="panel">
        <div className="panel-head">
          <h2>交付归档</h2>
          <span className="chip num">{detail.deliverables.length} 项</span>
        </div>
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
                <td>{item.kind}</td>
                <td className="num">{formatBytes(item.size_bytes)}</td>
                <td style={{ textAlign: "right" }}>
                  <a
                    href={item.url}
                    download={item.filename}
                    className="btn compact"
                    style={{ textDecoration: "none" }}
                  >
                    <DownloadSimple size={15} />
                    下载
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
