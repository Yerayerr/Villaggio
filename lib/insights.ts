// Recommended analyst actions worked out from the current data, per page.
import type { SpecialTerm, Stay, Tenant, Unit } from "./data";
import type { Lang } from "./i18n";
import type { Reminder } from "./reminders";
import { dateLabel, pct, rp, titleCase } from "./format";
import { addDays, groupStats, impactNow, leasingKpis, termActiveOn } from "./leasing";

export type Action = { title: string; detail: string; href: string; page: "tenants" | "relief" | "rent" | "trends" | "rankings" | "budget" };

const list = (names: string[], max = 4) => {
  const n = names.map(titleCase);
  return n.length > max ? `${n.slice(0, max).join(", ")} +${n.length - max}` : n.join(", ");
};
const fmtSqm = (v: number, lang: Lang) => v.toLocaleString(lang === "id" ? "id-ID" : "en-US", { maximumFractionDigits: 0 });

export function buildActions(args: { lang: Lang; today: string; tenants: Tenant[]; units: Unit[]; special: SpecialTerm[]; reminders: Reminder[]; stays: Stay[]; reserved?: string[] }): Action[] {
  const { lang, today, tenants, units, special, reminders, stays } = args;
  const reserved = new Set(args.reserved ?? []);
  const L = (en: string, id: string) => (lang === "id" ? id : en);
  const out: Action[] = [];
  const k = leasingKpis(units);
  const byId = new Map(tenants.map((t) => [t.id, t]));
  const active = tenants.filter((t) => t.status === "active");

  // vacancy: biggest empty lots first
  // lots kept for a tenant that is only changing its lease scheme (see the Budget vs actual tenant plan) are not offered for re-letting
  const vacant = units.filter((u) => u.status === "vacant" && u.counted !== false && !reserved.has(u.unit)).sort((a, b) => b.sqm - a.sqm);
  const lotLabel = (u: Unit) => {
    const ex = u.store.replace(/^VACANT\s*/i, "");
    const named = ex && !/^[A-Z]{1,3} - \d/.test(ex) ? ` ${titleCase(ex)}` : "";
    return `${u.unit}${named} (${fmtSqm(u.sqm, lang)} m²)`;
  };
  if (vacant.length) {
    const top = vacant.slice(0, 3);
    const sqm = top.reduce((a, u) => a + u.sqm, 0);
    out.push({
      page: "trends",
      href: "/trends#layout",
      title: L(`Re-let the ${vacant.length} vacant lots, largest first`, `Isi ${vacant.length} unit kosong, mulai dari yang terbesar`),
      detail: L(
        `${pct(1 - k.occupancy, 1, lang)} of NLA is empty (${fmtSqm(k.vacantSqm, lang)} m²). ${top.map(lotLabel).join(", ")} make up ${fmtSqm(sqm, lang)} m² of it.`,
        `${pct(1 - k.occupancy, 1, lang)} NLA kosong (${fmtSqm(k.vacantSqm, lang)} m²). ${top.map(lotLabel).join(", ")} mencakup ${fmtSqm(sqm, lang)} m².`,
      ),
    });
  }

  // leases ending within a month, and leases already past their end date
  const soon = active.filter((t) => t.lease_end && t.lease_end >= today && t.lease_end <= addDays(today, 31));
  if (soon.length)
    out.push({
      page: "tenants",
      href: "/tenants?slice=ending",
      title: L(`Confirm renewals for ${soon.length} leases ending within a month`, `Pastikan perpanjangan ${soon.length} sewa yang berakhir dalam sebulan`),
      detail: L(`${list(soon.map((t) => t.name))}. Lock in terms before the end date so billing doesn't lapse.`, `${list(soon.map((t) => t.name))}. Kunci ketentuan sebelum tanggal berakhir agar penagihan tidak terputus.`),
    });
  const past = active.filter((t) => t.lease_end && t.lease_end < today);
  if (past.length)
    out.push({
      page: "tenants",
      href: "/tenants?sort=lease",
      title: L(`Update ${past.length} lease records past their end date`, `Perbarui ${past.length} data sewa yang sudah lewat tanggal berakhir`),
      detail: L(`${list(past.map((t) => t.name))} are listed as trading but their lease end date has passed. Record the renewal, extension or closing.`, `${list(past.map((t) => t.name))} tercatat beroperasi tetapi tanggal akhir sewanya sudah lewat. Catat perpanjangan atau penutupannya.`),
    });

  // concentration in one retail group
  const g = groupStats(units).sort((a, b) => b.sqm - a.sqm)[0];
  if (g && g.sqm / (k.let || 1) > 0.25)
    out.push({
      page: "tenants",
      href: `/tenants?group=${encodeURIComponent(g.group)}`,
      title: L(`${g.group} holds ${pct(g.sqm / k.let, 0, lang)} of let area`, `${g.group} menempati ${pct(g.sqm / k.let, 0, lang)} area tersewa`),
      detail: L(`${g.n} stores on ${fmtSqm(g.sqm, lang)} m². Group-wide terms (like the current discount) move a large share of income at once; keep group talks on one calendar.`, `${g.n} toko di ${fmtSqm(g.sqm, lang)} m². Ketentuan grup (seperti diskon saat ini) memengaruhi porsi pendapatan yang besar sekaligus; satukan jadwal negosiasi grup.`),
    });

  // relief: cost this month and terms to review
  const now = special.filter((s) => termActiveOn(s, byId.get(s.tenant_id), today));
  const cost = now.reduce((a, s) => a + impactNow(s, byId.get(s.tenant_id)), 0);
  if (cost > 0)
    out.push({
      page: "relief",
      href: "/relief",
      title: L(`Relief costs ${rp(cost, lang)} this month`, `Keringanan bernilai ${rp(cost, lang)} bulan ini`),
      detail: L(`That is ${pct(cost / (k.rent || 1), 0, lang)} of the monthly rent roll, across ${new Set(now.map((s) => s.tenant_id)).size} tenants. Check each one still has a signed document and an end date.`, `Setara ${pct(cost / (k.rent || 1), 0, lang)} dari total sewa bulanan, pada ${new Set(now.map((s) => s.tenant_id)).size} tenant. Pastikan setiap keringanan punya dokumen dan tanggal berakhir.`),
    });
  const openEnded = now.filter((s) => !s.end_date && impactNow(s, byId.get(s.tenant_id)) > 0);
  if (openEnded.length)
    out.push({
      page: "relief",
      href: "/relief",
      title: L(`Set review dates for ${openEnded.length} open-ended reliefs`, `Tetapkan tanggal tinjau untuk ${openEnded.length} keringanan tanpa batas`),
      detail: L(`${list(openEnded.map((s) => byId.get(s.tenant_id)?.name ?? ""))} have no end date, worth ${rp(openEnded.reduce((a, s) => a + impactNow(s, byId.get(s.tenant_id)), 0), lang)} a month.`, `${list(openEnded.map((s) => byId.get(s.tenant_id)?.name ?? ""))} tanpa tanggal berakhir, senilai ${rp(openEnded.reduce((a, s) => a + impactNow(s, byId.get(s.tenant_id)), 0), lang)} per bulan.`),
    });

  // rent changes: step-ups to bill in the next 60 days
  const ups = reminders.filter((r) => (r.kind === "rent_up" || r.kind === "pct_up") && r.date >= today && r.date <= addDays(today, 60));
  if (ups.length)
    out.push({
      page: "rent",
      href: "/rent-changes",
      title: L(`Bill ${ups.length} rent increases in the next 60 days`, `Tagihkan ${ups.length} kenaikan sewa dalam 60 hari`),
      detail: L(`${ups.slice(0, 4).map((r) => `${titleCase(r.tenant.name)} (${dateLabel(r.date, lang)})`).join(", ")}${ups.length > 4 ? ` +${ups.length - 4}` : ""}. Send the new rates to finance before the step date.`, `${ups.slice(0, 4).map((r) => `${titleCase(r.tenant.name)} (${dateLabel(r.date, lang)})`).join(", ")}${ups.length > 4 ? ` +${ups.length - 4}` : ""}. Kirim tarif baru ke finance sebelum tanggal kenaikan.`),
    });
  const ending90 = active.filter((t) => t.lease_end && t.lease_end >= today && t.lease_end <= addDays(today, 92));
  if (ending90.length)
    out.push({
      page: "rent",
      href: "/rent-changes#renewals",
      title: L(`${ending90.length} leases end in the next 3 months`, `${ending90.length} sewa berakhir dalam 3 bulan`),
      detail: L(`${list(ending90.map((t) => t.name), 6)}. Start renewal talks or line up replacements now.`, `${list(ending90.map((t) => t.name), 6)}. Mulai negosiasi perpanjangan atau siapkan pengganti sekarang.`),
    });

  // trends: churn over the last 12 months
  const yearAgo = addDays(today, -365);
  const closed = stays.filter((s) => s.end_date && s.end_date >= yearAgo && s.end_date < today && !stays.some((o) => o.store === s.store && o.start_date > s.start_date));
  const opened = stays.filter((s) => s.start_date >= yearAgo && s.start_date <= today && !stays.some((o) => o.store === s.store && o.start_date < s.start_date));
  if (closed.length || opened.length) {
    const net = opened.reduce((a, s) => a + s.sqm, 0) - closed.reduce((a, s) => a + s.sqm, 0);
    out.push({
      page: "trends",
      href: "/trends#insights",
      title: L(`${opened.length} openings vs ${closed.length} closings in 12 months`, `${opened.length} pembukaan vs ${closed.length} penutupan dalam 12 bulan`),
      detail: L(`Net ${net >= 0 ? "+" : ""}${fmtSqm(net, lang)} m² of trading area. Closed: ${list(closed.map((s) => s.store))}.`, `Net ${net >= 0 ? "+" : ""}${fmtSqm(net, lang)} m² area beroperasi. Tutup: ${list(closed.map((s) => s.store))}.`),
    });
  }
  return out;
}
