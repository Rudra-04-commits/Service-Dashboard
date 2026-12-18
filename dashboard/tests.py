from django.test import SimpleTestCase


class DashboardTests(SimpleTestCase):
    def fetch(self, **filters):
        response = self.client.get("/api/dashboard/", filters)
        self.assertEqual(response.status_code, 200)
        return response.json()

    def test_page(self):
        self.assertContains(self.client.get("/"), "Service overview")

    def test_totals(self):
        result = self.fetch()
        self.assertEqual(len(result["issues"]), 6)
        self.assertEqual(len(result["breakdown"]), 8)
        total = result["total"]
        self.assertEqual(total["requests"], 44229319)
        self.assertEqual(total["errors"], 167518)
        self.assertEqual(total["cost"], 16713.25)
        self.assertEqual(total["rate"], round(100 * 167518 / 44229319, 4))

    def test_duplicates_and_conflicts(self):
        for day, count in [("2026-10-12", 92895), ("2026-10-19", 95398)]:
            result = self.fetch(service="Payments-API", start=day, end=day)
            self.assertEqual(result["total"]["requests"], count)
            self.assertEqual(len(result["issues"]), 1)

    def test_missing_day(self):
        result = self.fetch(service="web-gateway", start="2026-10-19", end="2026-10-19")
        self.assertFalse(result["breakdown"])
        self.assertIsNone(result["total"]["rate"])

    def test_missing_latency(self):
        result = self.fetch(service="auth-api", start="2026-10-15", end="2026-10-15")
        self.assertIsNone(result["total"]["peak_p95"])
        self.assertEqual(result["total"]["requests"], 179434)

    def test_negative_cost(self):
        result = self.fetch(service="search", start="2026-10-09", end="2026-10-09")
        self.assertIsNone(result["total"]["cost"])
        self.assertEqual(result["total"]["errors"], 1695)

    def test_invalid_filters(self):
        for params in [{"service": "unknown"}, {"start": "bad"},
                       {"start": "2026-10-12", "end": "2026-10-01"}]:
            self.assertEqual(self.client.get("/api/dashboard/", params).status_code, 400)
