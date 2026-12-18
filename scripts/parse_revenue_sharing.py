"""Parse the decrypted 'Rekap Revenue Sharing' workbook into tidy CSVs.

Usage: python scripts/parse_revenue_sharing.py path/to/decrypted.xlsx out_dir
Writes tenants.csv and tenant_monthly.csv, ready to upsert into Supabase.
"""
import csv, datetime, re, sys
import openpyxl

SECTIONS = {
    "OMZET": "sales",
    "OWNER'S REVENUE FINANCE": "booked",
    "OWNER'S REVENUE BASED ON LA": "owed",
    "RENTAL INCOME": "rental_income",
    "SERVICE CHARGE INCOME": "service_charge",
    "LEVY": "levy",
}
ENDED = {"SUPERGA", "RED TAG", "BPI", "MANGO", "PUMA"}
CATEGORY = {
    "sports": ["ADIDAS", "PUMA", "REEBOK", "NEW BALANCE", "SKECHERS", "HOKA", "HOOPS", "HOOPS I", "NEW ERA", "CONVERSE", "ATMOS", "LOCUS", "SUPERGA", "DYNAMIC"],
    "footwear": ["CROCS", "GEOX", "HUSH PUPPIES", "HAVAIANAS", "STACCATO", "STEVE MADDEN", "ALDO"],
    "bags & accessories": ["AIGNER", "BONIA", "COACH", "FURLA", "GUESS ACC", "KATE SPADE", "KIPLING", "BRAUN", "WATCH ZONE", "SWAROVSKI", "TRAVELOGUE"],
    "f&b": ["BASO AFUNG", "HOKBEN", "HONG TANG", "JAVA KITCHEN", "LET'S GO GELATO", "PEPPER LUNCH", "STARBUCKS", "SUBWAY", "KIMUKATSU"],
    "kids & entertainment": ["BABYZ", "KIDZ STATION", "TIMEZONE"],
    "home & lifestyle": ["CASA DOLCE (K)", "CASA DOLCE (IC)", "BOOTS", "MODINITY OUTLET", "THE STOCKROOM", "RED TAG", "TRANS"],
}
def category(name):
    for k, v in CATEGORY.items():
        if name in v:
            return k
    return "apparel"

def num(v):
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else None

def parse(path, out):
    wb = openpyxl.load_workbook(path, data_only=True)
    tenants, monthly = [], {}
    for name in wb.sheetnames:
        if name.strip().lower() == "sheet":
            continue
        ws = wb[name]
        rows = list(ws.iter_rows(values_only=True))
        tname = name.strip().upper()
        unit, sqm, start, end, terms, min_rent = None, None, None, None, None, None
        section = None
        for r in rows:
            a = r[0]
            if isinstance(a, str):
                key = a.strip().upper()
                if key in SECTIONS:
                    section = SECTIONS[key]; continue
                if key.startswith("BASE RENT"):
                    section = None; continue
                if key.startswith("SIZE OF AREA"):
                    unit = str(r[1]).strip() if r[1] else None
                    sqm = num(r[2]); section = None
                if key.startswith("MINIMUM RENTAL"):
                    min_rent = str(r[1]) if r[1] is not None else None
                if key.startswith("TOTAL RENTAL"):
                    terms = str(r[1]) if r[1] is not None else None
            if section is None:
                for x in r:
                    if isinstance(x, datetime.datetime):
                        d = x.date()
                        start = d if start is None or d < start else start
                        end = d if end is None or d > end else end
            elif isinstance(a, int) and 2020 <= a <= 2035 and section:
                for m in range(12):
                    v = num(r[1 + m])
                    if v is None:
                        continue
                    k = (tname, f"{a}-{m+1:02d}-01")
                    monthly.setdefault(k, {})[section] = round(v, 2)
        zone = None
        if unit:
            mm = re.match(r"\s*([A-Za-z]+)", unit)
            zone = mm.group(1).upper() if mm else None
        tenants.append(dict(name=tname, unit=unit, sqm=sqm, zone=zone, category=category(tname),
                            lease_start=start, lease_end=end, rent_terms=terms, min_rent=min_rent,
                            status="ended" if tname in ENDED else "active"))
    with open(f"{out}/tenants.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(tenants[0].keys())); w.writeheader(); w.writerows(tenants)
    cols = list(SECTIONS.values())
    with open(f"{out}/tenant_monthly.csv", "w", newline="") as f:
        w = csv.writer(f); w.writerow(["tenant", "month"] + cols)
        for (t, mo), d in sorted(monthly.items()):
            if not any(d.get(c) for c in cols):
                continue
            w.writerow([t, mo] + [d.get(c) for c in cols])

if __name__ == "__main__":
    parse(sys.argv[1], sys.argv[2])
