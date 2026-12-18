"""Extract rent schedules (minimum rent steps and revenue sharing %) from the
footer of each tenant sheet in the decrypted revenue sharing workbook.

Usage: python scripts/parse_lease_terms.py decrypted.xlsx out_dir
Writes lease_terms.csv: tenant, kind (minimum|percentage), label, start_date,
end_date, min_rent, rent_pct, text.
"""
import csv, datetime, re, sys
import openpyxl

PCT = re.compile(r"(\d+(?:[.,]\d+)?)\s*%")
LABEL = re.compile(r"^(TH|BULAN)\b", re.I)
MRANGE = re.compile(r"([A-Za-z]{3})[a-z]*\s+(\d{4})\s*-\s*([A-Za-z]{3})[a-z]*\s+(\d{4})")
MONTHS = {m: i + 1 for i, m in enumerate(["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"])}
MONTHS.update({"mei": 5, "agu": 8, "okt": 10, "des": 12})

def parse(path, out):
    wb = openpyxl.load_workbook(path, data_only=True)
    rows_out = []
    for name in wb.sheetnames:
        if name.strip().lower() == "sheet":
            continue
        tname = name.strip().upper()
        block, started, last_label = None, False, None
        for r in wb[name].iter_rows(values_only=True):
            a = r[0]
            if isinstance(a, str):
                k = a.strip().upper()
                if k.startswith("SIZE OF AREA"):
                    started = True
                if k.startswith("MINIMUM RENTAL"):
                    block = "minimum"
                elif k.startswith("TOTAL RENTAL"):
                    block = "percentage"
                elif k.startswith(("NOTE", "SERVICE CHARGE", "LEVY")):
                    block = None if block == "minimum" else block
            if not started or block is None:
                continue
            cells = list(r[1:])
            dates = [c.date() for c in cells if isinstance(c, datetime.datetime)]
            texts = [c.strip() for c in cells if isinstance(c, str) and c.strip()]
            nums = [c for c in cells if isinstance(c, (int, float)) and not isinstance(c, bool)]
            own_label = next((t for t in texts if LABEL.match(t)), None)
            label = own_label or last_label
            if own_label:
                last_label = own_label
            if not dates:  # e.g. "Jan 2027 - Dec 2027"
                mr = next((MRANGE.search(t) for t in texts if MRANGE.search(t)), None)
                if mr:
                    m0, y0, m1, y1 = mr.groups()
                    d0 = datetime.date(int(y0), MONTHS[m0.lower()[:3]], 1)
                    nm, ny = (MONTHS[m1.lower()[:3]] % 12) + 1, int(y1) + (MONTHS[m1.lower()[:3]] == 12)
                    dates = [d0, datetime.date(ny, nm, 1) - datetime.timedelta(days=1)]
            free = any("bebas sewa" in t.lower() for t in texts)
            if block == "minimum":
                amount = 0.0 if free else next((float(n) for n in nums if n >= 100000), None)
                if amount is None or not dates:
                    continue
                rows_out.append(dict(tenant=tname, kind="minimum", label=label, start_date=dates[0],
                                     end_date=dates[1] if len(dates) > 1 else None, min_rent=amount, rent_pct=None,
                                     text="rent free" if free else ""))
            else:
                pct = None
                txt = next((t for t in texts if "%" in t or "bebas" in t.lower() or "penjualan" in t.lower()), "")
                m = PCT.search(txt)
                if m:
                    pct = float(m.group(1).replace(",", ".")) / 100
                elif free:
                    pct = 0.0
                else:
                    pct = next((float(n) for n in nums if 0 < n < 1), None)
                if pct is None:
                    continue
                rows_out.append(dict(tenant=tname, kind="percentage", label=own_label,
                                     start_date=dates[0] if dates else None, end_date=dates[1] if len(dates) > 1 else None,
                                     min_rent=None, rent_pct=pct, text=txt[:200]))
    with open(f"{out}/lease_terms.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows_out[0].keys()))
        w.writeheader(); w.writerows(rows_out)
    return rows_out

if __name__ == "__main__":
    parse(sys.argv[1], sys.argv[2])
