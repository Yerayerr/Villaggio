# Villaggio Outlets · Leasing dashboard

A live leasing and revenue sharing dashboard for Summarecon Villaggio Outlets.
Next.js (App Router) on Vercel, data in Supabase. Every page load reads Supabase directly, so a change to the tables shows up on the next refresh.

## What it shows

- **Dashboard** (`/`, pick any month with `?month=YYYY-MM`): tenant sales, booked revenue, lease-owed revenue and trading tenants vs the same month last year; a 7-month sales bar chart; upcoming lease expiries; top tenants; revenue collection (booked ÷ owed); the revenue gap; historical trends since Oct 2023 (sales, booked vs owed, gap, sales/sqm, booked % of sales, trading tenants); tenant movers vs last year; and the analyst action list.
- **Tenants** (`/tenants`): every tenant with 12-month sales, growth, sales per sqm, booked revenue, gap and lease end. Filter by status, search, and sort.

## Data model (Supabase)

See [`supabase/schema.sql`](supabase/schema.sql).

| Table / view | What it holds |
| --- | --- |
| `tenants` | One row per tenant: unit, sqm, zone, category, lease dates, rent terms, `status` (`active` / `ended`) |
| `tenant_monthly` | One row per tenant per month: `sales` (OMZET), `booked` (owner's revenue, finance), `owed` (owner's revenue per lease agreement) |
| `recommendations` | Analyst actions shown on the dashboard: rank, title, detail, owner, due date, status (`open` / `in_progress` / `done`) |
| `monthly_kpis` (view) | Monthly totals used by the KPI cards and charts |
| `tenant_monthly_named` (view) | `tenant_monthly` joined to tenant name, category and sqm |

Row level security is on; the anon key can only read.

## Updating the data

**Small changes** (a renewal, a new tenant, a new action, marking an action done): edit the rows in the Supabase Table Editor.

**Monthly refresh from the revenue sharing workbook:**

```bash
pip install openpyxl msoffcrypto-tool
# decrypt the workbook first (it is password protected), then:
python scripts/parse_revenue_sharing.py decrypted.xlsx data/
python scripts/build_seed_sql.py data/ > data/seed.sql
```

Paste `data/seed.sql` into the Supabase SQL editor and run it. It upserts, so re-running is safe. `data/` and `*.xlsx` are git-ignored so no figures end up in this repository.

## Local development

```bash
cp .env.example .env.local   # fill in the Supabase URL and publishable key
npm install
npm run dev
```

Environment variables (also set in Vercel): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`.

## Non revenue sharing tenants (occupancy database)

Stepped, flat and short flat rental tenants come from the DATABASE sheet of the occupancy database.
Decrypt the workbook locally, then run `python scripts/parse_occupancy.py occupancy.xlsx out.sql`
and run `out.sql` in the Supabase SQL editor. It fills `tenants` (scheme, monthly_rent, monthly_sc)
and the yearly rent schedule in `lease_terms` (kind = 'rent'), which drives the "Rent changes" list.

## Language

The EN / ID toggle in the top bar stores a `lang` cookie; all labels live in `lib/i18n.ts`.

## Weekly upload

The "Update data" tab (/upload) takes this week's occupancy and renewal databases plus the file password.
The server reads them (lib/ingest.ts), and calls the Supabase function `ingest_snapshot`, which stores a
snapshot (snapshots, snapshot_stores, snapshot_renewals) and refreshes tenants and stepped rents.
The function only runs with the upload key in the Vercel env var `UPLOAD_TOKEN` (its sha256 sits in
private.upload_keys). "What changed" (/changes) compares the latest upload with the one before.
Local run: `XLSX_PASSWORD=... node scripts/build_snapshot.mjs occ.xlsx ren.xlsx names.txt out.json`.

## Pages (Dec 2026 layout)

- **Dashboard**: NLA, operational occupancy, monthly rental and service charge of active tenants (totals and per m²), tenancy mix by scheme and by theme, big retail groups (MAP, Erajaya, Boga, Kanmo, Ismaya), event and lease expiry reminders, top performing tenants and recommended analyst actions. Figures come from the `units` table (the PRESENT rows of the occupancy database).
- **Tenants**: filters for scheme, experience based, area type, theme and retail group, then a slice for active, ended or lease ending within a month. Search by name, unit or category.
- **Relief & special terms**: this month's rent and service charge relief, counts of tenants on special terms, the list, and a "+" form that saves a new relief document through `/api/relief` (needs `UPLOAD_TOKEN`).
- **Rent changes**: openings, closings, rent increases and renewals / leases ending, plus renewals and terminations confirmed after the lease end date (table `renewal_log`, reloaded from the RENEWAL sheet on each weekly upload).
- **Rankings** (`/rankings`): revenue sharing tenants ranked by sales per m² per month, overall and within peer groups of the same area type and theme (or class). Logic in `lib/perf.ts`.
- **Trends**: sales and revenue history, occupancy over time (from `unit_history`), tenancy movement by quarter, the interactive layout (today, or with the next phase from the new or old master plan drawn in, `lib/expansion.ts`), written insights, and the tenants whose rent and service charge are too heavy for their sales.
- **Budget vs actual** (`/budget`): the monthly report. KPI actual vs Budget 2026 per month or year to date, the reasons for the variance (from the Leasing Income Report lot lines), the analyst notes from the KPI report, a 2025–2027 chart and the Budget 2027 year view. Tables `kpi_monthly`, `kpi_lot`, `kpi_notes`; logic in `lib/bva.ts`. These tables are loaded by hand when a new monthly report or budget arrives.

Recommended actions on each page are worked out from the data in `lib/insights.ts`.

## Letters and memos (Upload page)

- The browser reads the PDF or photo itself (`lib/scan.ts`: pdf.js + Tesseract Indonesian, served from `public/ocr`, copied there by `scripts/copy-ocr.mjs` before dev and build). The file is never uploaded.
- `lib/letters.ts` turns the text into draft changes (tenant, dates, relief, % and minimum rent). `components/DocumentForm.tsx` shows them next to the page for editing and asks which value to use when the dashboard already has another.
- `/api/documents` saves through `save_document` (undo with `undo_document`). Dates go into `confirmed_overrides`, so the weekly Excel upload doesn't put the old ones back.
- `/api/upload` first calls `check_upload`: if the Excel now gives a new date for something saved from a letter, the page asks before `ingest_with_choices` runs.
- Letters, their text and figures stay out of this repository.
