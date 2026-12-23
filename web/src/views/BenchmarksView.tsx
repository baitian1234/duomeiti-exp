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
    <div style={{ display: "grid", gap: 22 }}>
      <div className="section-bar">
        <h1>评测归档</h1>
        <span className="chip num">{detail.deliverables.length} 项交付物</span>
      </div>

      {benchmarks && (
        <section className="panel">
          <div className="panel-head">
            <h2>版本对照</h2>
            <span className="chip">三套产物</span>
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
            <h2>评测指标</h2>
          </div>
          <table className="data-table">
            <thead>
              <tr>
                <th>指标</th>
                <th>数据集</th>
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
                  <td>{m.scope}</td>
                </tr>
              ))}
            </tbody>
          </table>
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
