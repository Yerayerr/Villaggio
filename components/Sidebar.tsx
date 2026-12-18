"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconChart, IconCheck, IconDb, IconGrid, IconHelp, IconLogo, IconStore, IconCalendar, IconTag, IconUpload, IconDiff } from "./Icons";

type Labels = Record<"dashboard" | "tenants" | "relief" | "rentChanges" | "trends" | "actions" | "menu" | "general" | "editData" | "help" | "liveTitle" | "liveSub" | "openTables" | "brandSub" | "changes" | "upload", string>;

export default function Sidebar({ supabaseUrl, openActions, t }: { supabaseUrl: string; openActions?: number; t: Labels }) {
  const path = usePathname();
  const menu = [
    { href: "/", label: t.dashboard, icon: IconGrid, key: "dashboard" },
    { href: "/tenants", label: t.tenants, icon: IconStore, key: "tenants" },
    { href: "/relief", label: t.relief, icon: IconTag, key: "relief" },
    { href: "/#rent-changes", label: t.rentChanges, icon: IconCalendar, key: "rent" },
    { href: "/#trends", label: t.trends, icon: IconChart, key: "trends" },
    { href: "/#actions", label: t.actions, icon: IconCheck, key: "actions" },
    { href: "/changes", label: t.changes, icon: IconDiff, key: "changes" },
  ];
  return (
    <aside className="sidebar">
      <div className="brand">
        <IconLogo />
        <div>
          <div className="brand-name">Villaggio</div>
          <div className="brand-sub">{t.brandSub}</div>
        </div>
      </div>
      <div className="nav-label">{t.menu}</div>
      <nav>
        {menu.map((m) => {
          const active = m.href === path;
          const Icon = m.icon;
          return (
            <Link key={m.href} href={m.href} className={"nav-item" + (active ? " active" : "")}>
              <Icon />
              <span>{m.label}</span>
              {m.key === "actions" && openActions ? <span className="nav-badge">{openActions}</span> : null}
            </Link>
          );
        })}
      </nav>
      <div className="nav-label">{t.general}</div>
      <nav>
        <Link href="/upload" className={"nav-item" + (path === "/upload" ? " active" : "")}><IconUpload /><span>{t.upload}</span></Link>
        <a className="nav-item" href={supabaseUrl} target="_blank" rel="noreferrer"><IconDb /><span>{t.editData}</span></a>
        <a className="nav-item" href="https://github.com/Yerayerr/Villaggio#readme" target="_blank" rel="noreferrer"><IconHelp /><span>{t.help}</span></a>
      </nav>
      <div className="promo">
        <div className="promo-title">{t.liveTitle}</div>
        <div className="promo-sub">{t.liveSub}</div>
        <a className="promo-btn" href={supabaseUrl} target="_blank" rel="noreferrer">{t.openTables}</a>
      </div>
    </aside>
  );
}
