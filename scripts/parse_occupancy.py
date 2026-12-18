"""Read the occupancy database (DATABASE sheet) and write SQL that loads
non revenue sharing tenants (stepped, flat, short flat rental) and their yearly
rent schedule into Supabase.

Usage: python scripts/parse_occupancy.py decrypted_occupancy.xlsx out.sql [tenant_names.txt]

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


def is_contract_start(label) -> bool:
    """A lease year that opens a new contract: 'TH 1', 'TH 1 - 5', 'TH 1-2' or an unnumbered term."""
    lab = (label or "").replace(" ", "").upper()
    return lab == "" or lab.startswith("TH1")


def contracts(rows):
    """Per store: first opening, start of the contract running now (or next), and whether that
    contract is a renewal (the store had an earlier contract) or its first one.
    Reads every row of the sheet, whatever the TIMELINE filter in Excel shows."""
    by = defaultdict(list)
    for r in rows:
        if r[C["store"]] and r[C["scheme"]] not in (None, "VACANT") and d(r[C["start"]]):
            by[r[C["store"]].strip().upper()].append(r)
    out = {}
    for name, rs in by.items():
        rs.sort(key=lambda r: d(r[C["start"]]))
        if not any(r[C["timeline"]] in ("PRESENT", "FUTURE") for r in rs):
            continue
        starts, cur_start = [], None
        for i, r in enumerate(rs):
            if i == 0 or is_contract_start(r[C["year"]]):
                starts.append(d(r[C["start"]]))
            if cur_start is None and r[C["timeline"]] in ("PRESENT", "FUTURE"):
                cur_start = starts[-1]
        # several stores repeat the first contract (same start); count distinct contract starts
        first = starts[0]
        out[name] = {"first_opened": first, "contract_start": cur_start, "contract_type": "renewal" if cur_start > first else "new"}
    return out


ALIASES = {"MARKS & SPENCER": "M&S", "HOOPS INDONESIA": "HOOPS I", "JACK NICKLAUS & JOBB": "JACK NICKLAUS & JOBBS"}


def match(occ_name: str, names: list[str]):
    """Map an occupancy store name to a tenant name in Supabase (longest prefix match either way)."""
    if occ_name in ALIASES:
        return ALIASES[occ_name]
    if occ_name in names:
        return occ_name
    hits = [n for n in names if occ_name.startswith(n + " ") or n.startswith(occ_name)]
    return max(hits, key=len) if hits else None


def main(src: str, out: str, names_file: str | None = None):
    ws = openpyxl.load_workbook(src, data_only=True, read_only=True)["DATABASE"]
    groups = defaultdict(list)
    all_rows = list(ws.iter_rows(min_row=10, values_only=True))
    for r in all_rows:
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
    # renewal vs first contract, for every live tenant (revenue sharing ones too)
    names = [t[0] for t in tenants] + (open(names_file).read().split("\n") if names_file else [])
    names = [n for n in names if n]
    info = []
    for occ, c in sorted(contracts(all_rows).items()):
        n = match(occ, names)
        if n:
            info.append([n, c["contract_type"], c["contract_start"].isoformat(), c["first_opened"].isoformat()])
    sql.append(
        "update tenants t set contract_type=v.ct, contract_start=v.cs::date, first_opened=v.fo::date from (values\n"
        + ",\n".join(row(i) for i in info) + "\n) v(n,ct,cs,fo) where t.name=v.n;"
    )
    open(out, "w").write("\n".join(sql) + "\n")
    print(f"{len(tenants)} tenants, {len(rents)} rent terms -> {out}")


if __name__ == "__main__":
    # optional third argument: text file with the tenant names already in Supabase, one per line
    main(sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else None)
