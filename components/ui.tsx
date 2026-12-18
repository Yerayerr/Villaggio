import Link from "next/link";
import { IconArrow, IconTrendDown, IconTrendUp } from "./Icons";
import { pct } from "@/lib/format";

type DL = { up: string; down: string; vs: string; noCompare: (l: string) => string };
const DEF: DL = { up: "Up", down: "Down", vs: "vs", noCompare: (l) => `No comparison for ${l}` };

export function Delta({ v, label, t = DEF }: { v: number | null; label: string; t?: DL }) {
  if (v == null) return <div className="delta muted">{t.noCompare(label)}</div>;
  const up = v >= 0;
  return (
    <div className={"delta" + (up ? "" : " is-down")}>
      <span className={"delta-badge " + (up ? "up" : "down")}>{up ? <IconTrendUp size={12} /> : <IconTrendDown size={12} />}{pct(Math.abs(v))}</span>
      <span>{up ? t.up : t.down} {t.vs} {label}</span>
    </div>
  );
}

export function StatCard({ title, value, full, sub, delta, deltaLabel, href, featured, t }: { title: string; value: string; full?: string; sub?: string; delta?: number | null; deltaLabel?: string; href: string; featured?: boolean; t?: DL }) {
  return (
    <div className={"card stat" + (featured ? " featured" : "")}>
      <div className="stat-head">
        <span>{title}</span>
        <Link href={href} className="round-btn" aria-label={`Open ${title}`}><IconArrow size={16} /></Link>
      </div>
      <div className="stat-value" title={full}>{value}</div>
      {delta !== undefined ? <Delta v={delta} label={deltaLabel ?? ""} t={t} /> : <div className="delta muted">{sub}</div>}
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
