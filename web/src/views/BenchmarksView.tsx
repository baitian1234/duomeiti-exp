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
  return (
    <div style={{ display: "grid", gap: 16 }}>
      {benchmarks && (
        <section className="panel">
          <div className="panel-head">
            <h2>版本对照</h2>
            <span className="chip accent">三套产物对比</span>
          </div>
          <div style={{ overflowX: "auto" }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>版本</th>
                  <th>成片时长</th>
                  <th>画面覆盖</th>
                  <th>配音方案</th>
                  <th>时序校验</th>
                  <th>细节复核</th>
                </tr>
              </thead>
              <tbody>
                {benchmarks.versions.map((v) => (
                  <tr key={v.id}>
                    <td style={{ fontWeight: 700, whiteSpace: "nowrap" }}>
                      {v.name}
                      {v.id === "pilot-v2" && (
                        <span className="chip good" style={{ marginLeft: 8 }}>
                          当前交付
                        </span>
                      )}
                    </td>
                    <td>{v.duration}</td>
                    <td>{v.coverage}</td>
                    <td>{v.voice}</td>
                    <td>{v.chronology}</td>
                    <td>{v.detail_verify}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {benchmarks && (
        <section className="panel">
          <div className="panel-head">
            <h2>评测指标体系</h2>
          </div>
          <table className="data-table">
            <thead>
              <tr>
                <th>指标</th>
                <th>适用数据集</th>
                <th>评估内容</th>
              </tr>
            </thead>
            <tbody>
              {benchmarks.metrics.map((m) => (
                <tr key={m.name}>
                  <td style={{ fontWeight: 650 }}>{m.name}</td>
                  <td>
                    <span className="chip">{m.dataset}</span>
                  </td>
                  <td style={{ color: "var(--muted)" }}>{m.scope}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div
            className="panel-body"
            style={{ borderTop: "1px solid var(--subtle-line)", fontSize: "0.86rem", color: "var(--muted)" }}
          >
            {benchmarks.boundary_note}
          </div>
        </section>
      )}

      <section className="panel">
        <div className="panel-head">
          <h2>交付文件归档</h2>
          <span className="chip num">{detail.deliverables.length} 项可下载</span>
        </div>
        <table className="data-table">
          <thead>
            <tr>
              <th>文件项</th>
              <th>说明</th>
              <th>体积</th>
              <th style={{ textAlign: "right" }}>下载</th>
            </tr>
          </thead>
          <tbody>
            {detail.deliverables.map((item) => (
              <tr key={item.filename}>
                <td style={{ fontWeight: 650 }}>{item.title}</td>
                <td style={{ color: "var(--muted)" }}>{item.kind}</td>
                <td className="mono">{formatBytes(item.size_bytes)}</td>
                <td style={{ textAlign: "right" }}>
                  <a
                    href={item.url}
                    download={item.filename}
                    className="btn"
                    style={{ textDecoration: "none", minHeight: 30, padding: "4px 10px" }}
                  >
                    <DownloadSimple size={14} />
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
