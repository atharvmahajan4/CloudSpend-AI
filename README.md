# CloudSpend AI

A FinOps dashboard for reviewing SaaS seats and monthly cloud charges. It separates estimated savings from actual spending and runs without a paid API.

## Try the dashboard

Run `python -m http.server 8000 --directory dist` from the project root and open http://localhost:8000. The hosted team instance is private. The local dashboard uses browser storage and works without an account.

1. Open **Cloud costs → View sample**. June shows $906 against an $850 monthly budget. Select AWS to see $646. Choose a month for its service breakdown.
2. Open **Explore costs** to inspect changes by service. These answers are computed locally from preset questions.
3. Open **Savings** and move the slider to compare estimated annual savings. Review renewal dates before changing licenses.
4. Import your own data using the templates. Each import replaces that dataset after review. Export a backup first. Print the selected view to save a PDF.

## Data contracts

| Dataset | CSV header | Example row |
| --- | --- | --- |
| Licenses | app,paid,active,price,renew | GitHub,10,6,200,2027-01-01 |
| Cloud | month,provider,service,cost | 2026-06,AWS,EC2,520 |

License price is INR per seat per month. Four unused seats at ₹200 represent ₹800 potential monthly savings before contract terms. Counts are supplied by the operator. Use simple CSV fields without embedded commas. The import limit is 500 KB.

Choose one currency per cloud history (USD, EUR, GBP or INR). No FX conversion is performed. Aggregate to one row per month/provider/service. Negative charges count as credits. The dashboard flags increases of at least 25% from a positive charge in the previous calendar month. It fits a least-squares line to the last 3–6 consecutive monthly totals. Incomplete months, one-off charges and seasonality can distort predictions. No training accuracy is claimed.

## Local tools

- **AWS export** — With your own configured AWS CLI and Cost Explorer read access, run `python aws_export.py --months 6`. This calls AWS and may incur API fees. Import aws-bills.csv in USD. It groups unblended costs by service for completed months. Never commit credentials or billing reports.
- **Invoice review** — Install Poppler's pdftotext locally and run `python invoice.py bill.pdf`. Review invoice-review.csv manually. Only labeled text totals are supported. Scans, unknown currencies and conflicting totals need manual entry. The script assumes $ is USD.
- **FastAPI** — With Python 3.12 run `python -m pip install -r requirements.txt`, then `python -m uvicorn backend:app`. The same-origin /api/v1/analyze endpoint checks seat totals using decimal arithmetic. See /docs. Keep this unauthenticated mode on localhost.
- **Docker** — Build with `docker build -t cloudspend .` and run `docker run --rm -p 127.0.0.1:8000:8000 cloudspend` for local FastAPI mode.

## Hosted architecture

Node 24 runs `node build.cjs` to generate dist/server/index.js from the UI, accounts.html and worker.mjs. The Worker serves both dashboard and team API. Apply schema.sql once to an empty Neon PostgreSQL database. Configure DATABASE_URL as a server secret. Retain an outer private access gate. The build bundles the UI without credentials.

Owner, Editor and Viewer share company records. Only owners issue single-use invite codes (24 hours). Viewers cannot write. Session cookies expire after 12 hours. Save the generated login key securely. Recovery, MFA, email invitations and public signup hardening are pending. Optimistic revision checks prevent stale updates. Local history is never synced automatically.

## Checks and limitations

Run `node build.cjs && node test.cjs && node finance.test.cjs && node check.mjs` and `python -m unittest test_tools`. Worker permission tests mock the database response. AWS tests simulate paginated charges. These checks do not verify live provider access. Live Azure/GCP sync, resource-level telemetry, automated remediation and an LLM copilot are outside the current build.
