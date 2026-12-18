"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconChart, IconCheck, IconDb, IconGrid, IconHelp, IconLogo, IconStore, IconCalendar, IconTag } from "./Icons";

const menu = [
  { href: "/", label: "Dashboard", icon: IconGrid },
  { href: "/tenants", label: "Tenants", icon: IconStore },
  { href: "/relief", label: "Relief & special terms", icon: IconTag },
  { href: "/#rent-changes", label: "Rent changes", icon: IconCalendar },
  { href: "/#trends", label: "Trends", icon: IconChart },
  { href: "/#actions", label: "Actions", icon: IconCheck },
];

export default function Sidebar({ supabaseUrl, openActions }: { supabaseUrl: string; openActions?: number }) {
  const path = usePathname();
  return (
    <aside className="sidebar">
      <div className="brand">
        <IconLogo />
        <div>
          <div className="brand-name">Villaggio</div>
          <div className="brand-sub">Outlets dashboard</div>
        </div>
      </div>
      <div className="nav-label">Menu</div>
      <nav>
        {menu.map((m) => {
          const active = m.href === path;
          const Icon = m.icon;
          return (
            <Link key={m.href} href={m.href} className={"nav-item" + (active ? " active" : "")}>
              <Icon />
              <span>{m.label}</span>
              {m.label === "Actions" && openActions ? <span className="nav-badge">{openActions}</span> : null}
            </Link>
          );
        })}
      </nav>
      <div className="nav-label">General</div>
      <nav>
        <a className="nav-item" href={supabaseUrl} target="_blank" rel="noreferrer"><IconDb /><span>Edit data</span></a>
        <a className="nav-item" href="https://github.com/Yerayerr/Villaggio#readme" target="_blank" rel="noreferrer"><IconHelp /><span>Help</span></a>
      </nav>
      <div className="promo">
        <div className="promo-title">Live from Supabase</div>
        <div className="promo-sub">Update a table and this dashboard refreshes on the next load.</div>
        <a className="promo-btn" href={supabaseUrl} target="_blank" rel="noreferrer">Open tables</a>
      </div>
    </aside>
  );
}
