import Link from "next/link";
import { IconArrow, IconTrendDown, IconTrendUp } from "./Icons";
import { pct } from "@/lib/format";

export function Delta({ v, label }: { v: number | null; label: string }) {
  if (v == null) return <div className="delta muted">No comparison for {label}</div>;
  const up = v >= 0;
  return (
    <div className={"delta" + (up ? "" : " is-down")}>
      <span className={"delta-badge " + (up ? "up" : "down")}>{up ? <IconTrendUp size={12} /> : <IconTrendDown size={12} />}{pct(Math.abs(v))}</span>
      <span>{up ? "Up" : "Down"} vs {label}</span>
    </div>
  );
}

export function StatCard({ title, value, sub, delta, deltaLabel, href, featured }: { title: string; value: string; sub?: string; delta?: number | null; deltaLabel?: string; href: string; featured?: boolean }) {
  return (
    <div className={"card stat" + (featured ? " featured" : "")}>
      <div className="stat-head">
        <span>{title}</span>
        <Link href={href} className="round-btn" aria-label={`Open ${title}`}><IconArrow size={16} /></Link>
      </div>
      <div className="stat-value">{value}</div>
      {delta !== undefined ? <Delta v={delta} label={deltaLabel ?? "last year"} /> : <div className="delta muted">{sub}</div>}
    </div>
  );
}

const PALETTE = ["#f4c7a1", "#c9e7a7", "#c6c9f5", "#f6d58e", "#a9dcd0", "#f3b4c0", "#d9c3f0"];
export function Avatar({ name }: { name: string }) {
  const initials = name.replace(/[^A-Za-z& ]/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  const h = [...name].reduce((a, c) => a + c.charCodeAt(0), 0);
  return <div className="avatar" style={{ background: PALETTE[h % PALETTE.length] }}>{initials || "?"}</div>;
}

export function Pill({ tone, children }: { tone: "green" | "orange" | "red" | "blue" | "grey"; children: React.ReactNode }) {
  return <span className={"pill pill-" + tone}>{children}</span>;
}
