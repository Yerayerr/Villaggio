"""Read the occupancy database (DATABASE sheet) and write SQL that loads
non revenue sharing tenants (stepped, flat, short flat rental) and their yearly
rent schedule into Supabase.

Usage: python scripts/parse_occupancy.py decrypted_occupancy.xlsx out.sql

The workbook is password protected: decrypt it first (msoffcrypto) to a local
file outside the repo. No figures are committed; out.sql stays local.
"""
import sys
from collections import defaultdict
from datetime import date, datetime

import openpyxl

SCHEMES = {"STEPPED RENTAL": "stepped", "FLAT RENTAL": "flat", "FLAT SHORT RENTAL": "flat_short", "MULTI RENTAL": "flat"}
# columns (0-based) in the DATABASE sheet, header row 9
C = dict(timeline=8, store=10, year=12, start=18, end=19, unit=27, sqm=28, cls=29, theme=30, scheme=33, sc=41, br=42, mr=43)
CUTOFF = date(2026, 1, 1)  # keep tenants whose lease ran into 2026 or later


def category(cls: str, theme: str) -> str:
    cls, theme = (cls or "").upper(), (theme or "").upper()
    if "FOOD" in theme:
        return "f&b"
    if "SERVICE" in theme:
        return "services"
    if "SPORT" in cls:
        return "sports"
    if "SHOES" in cls:
        return "footwear"
    if any(k in cls for k in ("EYEWEAR", "WATCH", "JEWEL", "ACCESSOR")):
        return "bags & accessories"
    if "BEAUTY" in cls:
        return "beauty"
    if "FASHION" in cls:
        return "apparel"
    return "home & lifestyle"


def zone(unit: str) -> str:
    u = (unit or "").upper()
    for p in ("FC", "IC", "ATM", "F", "I", "K"):
        if u.startswith(p):
            return p
    return ""


def d(v):
    return v.date() if isinstance(v, datetime) else None


def q(v):
    if v is None:
        return "null"
    if isinstance(v, (int, float)):
        return repr(round(v, 2))
    return "'" + str(v).replace("'", "''") + "'"


def main(src: str, out: str):
    ws = openpyxl.load_workbook(src, data_only=True, read_only=True)["DATABASE"]
    groups = defaultdict(list)
    for r in ws.iter_rows(min_row=10, values_only=True):
        if not r[C["store"]] or r[C["scheme"]] not in SCHEMES:
            continue
        if not d(r[C["start"]]) or not d(r[C["end"]]) or not r[C["mr"]]:
            continue
        groups[r[C["store"]].strip().upper()].append(r)

    tenants, rents = [], []
    for name, rows in sorted(groups.items()):
        rows.sort(key=lambda r: d(r[C["start"]]))
        # de-duplicate identical periods (some rows repeat with zero rent)
        seen, terms = set(), []
        for r in rows:
            k = (d(r[C["start"]]), d(r[C["end"]]))
            if k not in seen:
                seen.add(k)
                terms.append(r)
        end = max(d(r[C["end"]]) for r in terms)
        if end < CUTOFF:
            continue
        live = [r for r in terms if r[C["timeline"]] in ("PRESENT", "FUTURE")]
        cur = next((r for r in terms if r[C["timeline"]] == "PRESENT"), live[0] if live else terms[-1])
        units = {r[C["unit"]]: r[C["sqm"]] or 0 for r in live or terms}
        unit = " / ".join(sorted(units))
        tenants.append([name, unit, sum(units.values()), zone(unit), category(cur[C["cls"]], cur[C["theme"]]),
                        d(terms[0][C["start"]]).isoformat(), end.isoformat(), f"{cur[C['scheme']].title()}, Rp {cur[C['br']]:,.0f}/sqm/month",
                        "active" if live else "ended", SCHEMES[cur[C["scheme"]]], cur[C["mr"]], cur[C["sc"]]])
        for r in terms:
            rents.append([name, r[C["year"]], d(r[C["start"]]).isoformat(), d(r[C["end"]]).isoformat(), r[C["mr"]], f"Rp {r[C['br']]:,.0f}/sqm/month"])

    row = lambda xs: "(" + ",".join(q(x) for x in xs) + ")"
    cols = "name,unit,sqm,zone,category,lease_start,lease_end,rent_terms,status,scheme,monthly_rent,monthly_sc"
    sql = [
        f"insert into tenants ({cols}) values\n" + ",\n".join(row(t) for t in tenants)
        + "\non conflict (name) do update set " + ",".join(f"{c}=excluded.{c}" for c in cols.split(",")[1:]) + ",updated_at=now();",
        "delete from lease_terms where kind='rent';",
        "insert into lease_terms (tenant_id,kind,label,start_date,end_date,min_rent,text) select t.id,'rent',v.l,v.s::date,v.e::date,v.r,v.x from (values\n"
        + ",\n".join(row(r) for r in rents) + "\n) v(n,l,s,e,r,x) join tenants t on t.name=v.n;",
    ]
    open(out, "w").write("\n".join(sql) + "\n")
    print(f"{len(tenants)} tenants, {len(rents)} rent terms -> {out}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
