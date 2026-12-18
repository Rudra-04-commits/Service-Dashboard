# Pulse — Service Monitoring Dashboard

Explore historical traffic, errors, latency and spend across eight services for October 1–30, 2026. The dashboard reads the included JSON on each API request. No database, migrations or frontend build are required.

## Run locally

From the project directory on Windows with Python 3.13 on PATH, run

```powershell
.\start.cmd
```

The launcher creates a local virtual environment if needed, installs Django if missing or mismatched, and starts the development server. The first installation requires internet access. Open [the dashboard](http://127.0.0.1:8000/) and stop the server with Ctrl+C. Use `.\start.cmd 8001` if port 8000 is occupied.

On macOS or Linux with Python 3.13, run

```sh
python3 -m venv .venv && .venv/bin/python -m pip install -r requirements.txt && .venv/bin/python manage.py runserver
```

## Explore the data

Service and inclusive date filters update the full dashboard. Choose requests, errors or error rate in the trend chart. Search by region or service to narrow only the table. Click a column heading to sort. Expand **Data quality** for the selected records.

The full dataset yields **44,229,319 requests**, **167,518 errors**, **0.38% error rate** and **$16,713.25 in valid costs**. Totals reflect available observations and may understate actual usage.

## API and calculations

[GET /api/dashboard/](http://127.0.0.1:8000/api/dashboard/?service=search&start=2026-10-01&end=2026-10-10) accepts optional `service`, `start` and `end` parameters. Dates use YYYY-MM-DD. Unknown services, reversed ranges and dates outside the dataset return HTTP 400. An unreadable JSON file returns 503.

The JSON response includes available services and date bounds, totals, daily series, service breakdown and quality notes. Error rate is 100 × total errors / total requests, rounded to four decimal places in the API and two on screen. Zero requests give an undefined rate. Peak daily P95 is the largest reported daily 95th percentile. Computing a pooled percentile would require the underlying latency distribution.

## Data quality

The source file stays unchanged. The API assumes one record per date, normalized service and region, with one region per service in this dataset. Of 241 rows, 239 contribute to traffic totals.

| Observation | Decision |
| --- | --- |
| Oct 12 duplicate payments-api | Count once. |
| Oct 19 Payments-API conflicts with payments-api | Prefer the usual lowercase spelling and exclude the conflicting 588,035 requests, 737 errors and $147.03. This is an assumption pending source confirmation. |
| Oct 19 web-gateway absent | Leave a gap. Do not assign the conflicting record to another service. |
| Oct 5 media-resize and Oct 15 auth-api missing P95 | Exclude only from latency calculations. |
| Oct 9 search cost of −$130.28 | Assume costs must be nonnegative. Exclude only the cost pending clarification about credits. |

Costs use decimal arithmetic. A missing cost or latency with no valid observations appears as a dash. Aggregate days with partial coverage include only available services.

## Implementation and tests

- `dashboard/views.py` cleans and aggregates the small dataset in memory.
- `dashboard/templates/dashboard/index.html` and `dashboard/static/dashboard/` contain the interface, vanilla JavaScript and locally bundled [Chart.js 4.4.9](dashboard/static/dashboard/Chart-LICENSE.md).
- `dashboard/tests.py` checks the page, dataset totals, filters, invalid input and quality decisions. Expected totals are specific to the included dataset.

Run the tests after setup with

```powershell
.\.venv\Scripts\python.exe manage.py test
```

## Configuration

Local runserver and test commands enable debug by default and generate a temporary secret if none is supplied. Other entry points default to debug off. For deployment, set a private `DJANGO_SECRET_KEY`, `DJANGO_DEBUG=0` and comma-separated `DJANGO_ALLOWED_HOSTS` in the environment. Use a production server and configure static file hosting. The dashboard and API are public read-only views without authentication. Only publish datasets you are authorized to share.
