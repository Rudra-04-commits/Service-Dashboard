import json
from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal

from django.conf import settings
from django.http import JsonResponse
from django.shortcuts import render
from django.views.decorators.http import require_GET


def index(request):
    return render(request, "dashboard/index.html")


def clean(records):
    groups = defaultdict(list)
    for row in records:
        groups[row["date"], row["service"].strip().lower(), row["region"]].append(row)

    for (day, service, region), rows in groups.items():
        row = next((r for r in rows if r["service"] == service), rows[0])
        notes = []
        for extra in rows:
            if extra is not row:
                notes.append("Duplicate removed" if extra == row else
                             f"Conflicting {extra['service']} row excluded")
        if row["p95_ms"] is None:
            notes.append("Missing P95 latency")
        cost = row["cost_usd"]
        if cost is None or cost < 0:
            notes.append("Invalid cost excluded")
            cost = None
        yield dict(row, service=service, cost_usd=cost, notes=notes)


def summary(rows):
    requests = sum(r["requests"] for r in rows)
    errors = sum(r["errors"] for r in rows)
    costs = [Decimal(str(r["cost_usd"])) for r in rows if r["cost_usd"] is not None]
    latency = [r["p95_ms"] for r in rows if r["p95_ms"] is not None]
    return {
        "requests": requests, "errors": errors,
        "rate": round(100 * errors / requests, 4) if requests else None,
        "cost": float(sum(costs)) if costs else None,
        "peak_p95": max(latency, default=None),
    }


@require_GET
def dashboard(request):
    try:
        records = json.loads((settings.BASE_DIR / "service-usage.json").read_text(encoding="utf8"))
    except (OSError, ValueError):
        return JsonResponse({"error": "Cannot read usage data."}, status=503)
    rows = list(clean(records))
    services = sorted({r["service"] for r in rows})
    dates = sorted({r["date"] for r in rows})
    service = request.GET.get("service", "").strip().lower()
    if service and service not in services:
        return JsonResponse({"error": "Unknown service."}, status=400)
    try:
        start = date.fromisoformat(request.GET.get("start") or dates[0])
        end = date.fromisoformat(request.GET.get("end") or dates[-1])
        if not dates[0] <= start.isoformat() <= end.isoformat() <= dates[-1]:
            raise ValueError
    except ValueError:
        return JsonResponse({"error": "Choose a valid range within the dataset."}, status=400)

    days = [(start + timedelta(days=i)).isoformat() for i in range((end - start).days + 1)]
    selected = [service] if service else services
    filtered = [r for r in rows if r["service"] in selected and r["date"] in days]
    issues = [f"{r['date']} / {r['service']} / {note}" for r in filtered for note in r["notes"]]
    breakdown = []
    for name in selected:
        subset = [r for r in filtered if r["service"] == name]
        missing = set(days) - {r["date"] for r in subset}
        issues.extend(f"{day} / {name} / No record" for day in missing)
        if subset:
            breakdown.append(dict(service=name, region=subset[0]["region"], **summary(subset)))
    daily = []
    for day in days:
        subset = [r for r in filtered if r["date"] == day]
        daily.append({"date": day, **(summary(subset) if subset else {})})
    return JsonResponse({
        "services": services, "min": dates[0], "max": dates[-1],
        "total": summary(filtered), "daily": daily,
        "breakdown": breakdown, "issues": sorted(issues),
    })
