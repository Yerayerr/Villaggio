"use client";
import { useMemo, useState } from "react";

type Row = { month: string; sales: number; booked: number; owed: number; gap: number; tenants_trading: number; trading_sqm: number };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const lbl = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(2, 4)}`;
const fmt = (v: number, unit: string) => {
  if (unit === "rp") return v >= 1e9 ? `Rp ${(v / 1e9).toFixed(1)} bn` : `Rp ${(v / 1e6).toFixed(0)} m`;
  if (unit === "rpk") return `Rp ${(v / 1e3).toFixed(0)} k`;
  if (unit === "pct") return `${(v * 100).toFixed(1)}%`;
  return v.toFixed(0);
};

const METRICS = [
  { key: "sales", label: "Tenant sales", unit: "rp", lines: [{ f: (r: Row) => r.sales, name: "Sales", color: "#1f6b45" }] },
  { key: "rev", label: "Booked vs owed", unit: "rp", lines: [{ f: (r: Row) => r.owed, name: "Owed per lease", color: "#9fd3b5" }, { f: (r: Row) => r.booked, name: "Booked", color: "#1f6b45" }] },
  { key: "gap", label: "Revenue gap", unit: "rp", lines: [{ f: (r: Row) => r.gap, name: "Owed − booked", color: "#c2410c" }] },
  { key: "psqm", label: "Sales per sqm", unit: "rpk", lines: [{ f: (r: Row) => (r.trading_sqm ? r.sales / r.trading_sqm : 0), name: "Sales / sqm", color: "#1f6b45" }] },
  { key: "yield", label: "Booked % of sales", unit: "pct", lines: [{ f: (r: Row) => (r.sales ? r.booked / r.sales : 0), name: "Booked / sales", color: "#1f6b45" }] },
  { key: "tenants", label: "Trading tenants", unit: "n", lines: [{ f: (r: Row) => r.tenants_trading, name: "Tenants with sales", color: "#1f6b45" }] },
];

export default function TrendChart({ rows }: { rows: Row[] }) {
  const [metric, setMetric] = useState("sales");
  const [hover, setHover] = useState<number | null>(null);
  const m = METRICS.find((x) => x.key === metric)!;
  const W = 900, H = 260, P = { l: 64, r: 16, t: 16, b: 28 };
  const { max, series } = useMemo(() => {
    const series = m.lines.map((l) => rows.map((r) => l.f(r)));
    const max = Math.max(1e-9, ...series.flat()) * 1.1;
    return { max, series };
  }, [rows, m]);
  const x = (i: number) => P.l + (i * (W - P.l - P.r)) / Math.max(1, rows.length - 1);
  const y = (v: number) => H - P.b - (v / max) * (H - P.t - P.b);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);

  return (
    <div>
      <div className="chips">
        {METRICS.map((k) => (
          <button key={k.key} className={"chip" + (k.key === metric ? " chip-on" : "")} onClick={() => setMetric(k.key)}>{k.label}</button>
        ))}
      </div>
      <div className="trend-wrap">
        <svg viewBox={`0 0 ${W} ${H}`} className="trend" onMouseLeave={() => setHover(null)}>
          {ticks.map((t, i) => (
            <g key={i}>
              <line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} stroke="#e8eeea" />
              <text x={P.l - 8} y={y(t) + 4} textAnchor="end" className="axis">{fmt(t, m.unit)}</text>
            </g>
          ))}
          {rows.map((r, i) => (r.month.slice(5, 7) === "01" || i === 0 ? <text key={r.month} x={x(i)} y={H - 8} textAnchor="middle" className="axis">{lbl(r.month)}</text> : null))}
          {series.map((s, si) => {
            const d = s.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
            const area = `${d} L${x(s.length - 1)},${y(0)} L${x(0)},${y(0)} Z`;
            return (
              <g key={si}>
                {si === series.length - 1 && <path d={area} fill={m.lines[si].color} opacity={0.08} />}
                <path d={d} fill="none" stroke={m.lines[si].color} strokeWidth={2.4} strokeLinejoin="round" />
              </g>
            );
          })}
          {rows.map((r, i) => (
            <rect key={r.month} x={x(i) - (W - P.l - P.r) / rows.length / 2} y={P.t} width={(W - P.l - P.r) / rows.length} height={H - P.t - P.b} fill="transparent" onMouseEnter={() => setHover(i)} />
          ))}
          {hover != null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={P.t} y2={H - P.b} stroke="#1f6b45" strokeDasharray="3 3" />
              {series.map((s, si) => <circle key={si} cx={x(hover)} cy={y(s[hover])} r={4} fill="#fff" stroke={m.lines[si].color} strokeWidth={2} />)}
            </g>
          )}
        </svg>
        {hover != null && (
          <div className="tip" style={{ left: `${(x(hover) / W) * 100}%` }}>
            <div className="tip-h">{lbl(rows[hover].month)}</div>
            {m.lines.map((l, si) => (
              <div key={si}><span className="dot" style={{ background: l.color }} />{l.name}: <b>{fmt(series[si][hover], m.unit)}</b></div>
            ))}
          </div>
        )}
      </div>
      <div className="legend">
        {m.lines.map((l) => (<span key={l.name}><span className="dot" style={{ background: l.color }} />{l.name}</span>))}
      </div>
    </div>
  );
}
