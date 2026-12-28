import os
from unittest import TestCase
from unittest.mock import patch
from fastapi.testclient import TestClient
from backend import app
from integrations import azure, gcp


class ApiTests(TestCase):
    def setUp(self):
        self.client=TestClient(app,base_url="http://localhost:8000")
        self.headers={"Origin":"http://localhost:8000","X-CloudSpend":"local"}

    def test_cost(self):
        self.assertEqual(self.client.get("/health").status_code,200)
        record=dict(app="Zoom",paid=5,active=2,price="9.70",renew="2027-05-21")
        self.assertEqual(self.client.post("/api/v1/analyze",json=[record]).json()["potential"],"29.10")
        self.assertEqual(self.client.post("/api/v1/analyze",json=[dict(record,active=10)]).status_code,422)

    @patch.dict(os.environ,{"CLOUDSPEND_PROVIDERS":"AWS"})
    @patch("backend.collect")
    def test_provider(self,mock):
        mock.return_value={"currency":"USD","lines":[["2026-12","AWS","EC2",20]]}
        self.assertEqual(self.client.post("/api/v1/sync/AWS").status_code,403)
        self.assertEqual(self.client.post("/api/v1/sync/GCP",headers=self.headers).status_code,403)
        self.assertEqual(self.client.post("/api/v1/sync/AWS",headers=self.headers).json(),mock.return_value)
        mock.assert_called_once_with("AWS")

    def test_azure(self):
        page={"properties":{"columns":[{"name":n} for n in ["UsageDate","ServiceName","PreTaxCost","Currency"]],
                            "rows":[[20261115,"Storage",6.8,"INR"]]}}
        self.assertEqual(azure("0"*36,lambda _:page),[("2026-11","Azure","Storage",6.8,"INR")])

    def test_gcp(self):
        self.assertRaises(ValueError,gcp,"bad")
        result=gcp("my-project.billing.export",lambda _:[dict(month="2026-11",service="Compute",amount="5",currency="USD")])
        self.assertEqual(result[0][1],"GCP")

    @patch.dict(os.environ,{"OLLAMA_MODEL":"test"})
    @patch("backend.urlopen")
    def test_model(self,mock):
        mock.return_value.__enter__.return_value.read.return_value=b'{"response":"sample answer"}'
        response=self.client.post("/api/v1/ask",headers=self.headers,json={"question":"Budget?","summary":"{}"})
        self.assertEqual(response.json(),{"answer":"sample answer"})
