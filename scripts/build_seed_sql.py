"""Turn tenants.csv + tenant_monthly.csv into an idempotent upsert SQL script.

Usage: python scripts/build_seed_sql.py out_dir > seed.sql
Run the SQL in the Supabase SQL editor (or via psql) to refresh the data.
"""
import csv, sys
from datetime import date

def q(v):
    if v is None or v == "":
        return "null"
    return "'" + str(v).replace("'", "''") + "'"

def main(d):
    tenants = list(csv.DictReader(open(f"{d}/tenants.csv")))
    monthly = list(csv.DictReader(open(f"{d}/tenant_monthly.csv")))
    last = max(r["month"] for r in monthly)
    ly, lm = int(last[:4]), int(last[5:7])
    cutoff = date(ly, lm, 1).replace(month=((lm - 3) % 12) + 1, year=ly if lm > 3 else ly - 1).isoformat()
    recent = {r["tenant"] for r in monthly if r["month"] >= cutoff and float(r["sales"] or 0) > 0}
    out = ["begin;"]
    vals = []
    for t in tenants:
        status = "ended" if t["status"] == "ended" or t["name"] not in recent else "active"
        vals.append("(" + ",".join([q(t["name"]), q(t["unit"]), q(t["sqm"]), q(t["zone"]), q(t["category"]),
                                    q(t["lease_start"]), q(t["lease_end"]), q(t["rent_terms"]), q(t["min_rent"]), q(status)]) + ")")
    out.append("insert into public.tenants (name,unit,sqm,zone,category,lease_start,lease_end,rent_terms,min_rent,status) values\n"
               + ",\n".join(vals) + "\non conflict (name) do update set unit=excluded.unit, sqm=excluded.sqm, zone=excluded.zone,"
               " category=excluded.category, lease_start=excluded.lease_start, lease_end=excluded.lease_end,"
               " rent_terms=excluded.rent_terms, min_rent=excluded.min_rent, status=excluded.status, updated_at=now();")
    cols = ["sales", "booked", "owed", "rental_income", "service_charge", "levy"]
    for i in range(0, len(monthly), 500):
        chunk = monthly[i:i + 500]
        rows = ["(" + ",".join([q(r["tenant"]), q(r["month"])] + [r[c] or "null" for c in cols]) + ")" for r in chunk]
        out.append("insert into public.tenant_monthly (tenant_id,month," + ",".join(cols) + ")\nselect t.id, v.month::date, "
                   + ", ".join(f"v.{c}::numeric" for c in cols) + "\nfrom (values\n" + ",\n".join(rows)
                   + f"\n) as v(name,month,{','.join(cols)}) join public.tenants t on t.name = v.name\n"
                   "on conflict (tenant_id, month) do update set " + ", ".join(f"{c}=excluded.{c}" for c in cols) + ", updated_at=now();")
    out.append("commit;")
    print("\n".join(out))

if __name__ == "__main__":
    main(sys.argv[1])
