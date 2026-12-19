import Link from "next/link";
import type { Action } from "@/lib/insights";

/** Recommended analyst actions for one page (or the dashboard). */
export default function Actions({ title, sub, items, numbered = true }: { title: string; sub?: string; items: Action[]; numbered?: boolean }) {
  if (!items.length) return null;
  return (
    <div className="card span-4 actions-card">
      <div className="card-head"><h3>{title}</h3>{sub ? <span className="muted small">{sub}</span> : null}</div>
      <ul className="actions">
        {items.map((a, i) => (
          <li key={i}>
            {numbered ? <div className="rank">{i + 1}</div> : null}
            <div className="grow">
              <div className="list-title">{a.title}</div>
              <div className="muted tiny">{a.detail}</div>
            </div>
            <Link href={a.href} className="btn btn-outline btn-sm">→</Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
