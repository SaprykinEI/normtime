# НормаСмена: net working time (чистое рабочее время) — validation, norm calc, recalc on edit, export, legacy, copy
import io
import os
import subprocess
from datetime import datetime, timedelta, timezone

import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "").rstrip("/")
if not BASE_URL:
    with open("/app/frontend/.env") as f:
        for line in f:
            if line.startswith("REACT_APP_BACKEND_URL="):
                BASE_URL = line.split("=", 1)[1].strip().rstrip("/")
API = f"{BASE_URL}/api"


@pytest.fixture(scope="module")
def s1():
    tok = subprocess.check_output(["python3", "/app/scripts/clerk_ticket.py", "tester+clerk_test@example.com", "token"]).decode().strip()
    s = requests.Session()
    s.headers.update({"Authorization": f"Bearer {tok}"})
    return s


@pytest.fixture(scope="module")
def created(s1):
    ids = []
    yield ids
    for sid in ids:
        s1.delete(f"{API}/studies/{sid}")


@pytest.fixture(scope="module")
def cats(s1):
    return {c["kind"]: c for c in s1.get(f"{API}/categories").json() if c["is_default"]}


def payload(**kw):
    p = {"title": "TEST_Worktime", "employee_name": "Сидоров С.С.", "date": "2026-01-15",
         "shift_minutes": 420, "net_minutes": 360, "other_time_comment": "TEST_наряды и переезд",
         "unit": "шт", "min_measurements": 1, "min_main_minutes": 1}
    p.update(kw)
    return p


def mk(s1, created, **kw):
    r = s1.post(f"{API}/studies", json=payload(**kw))
    assert r.status_code == 200, r.text
    created.append(r.json()["id"])
    return r.json()


def add_main_2h(s1, sid, cat_id, volume=200):
    s1.post(f"{API}/studies/{sid}/measurements/start", json={"category_id": cat_id, "operation": "Упаковка"})
    mid = s1.post(f"{API}/studies/{sid}/measurements/stop").json()["stopped_id"]
    end = datetime.now(timezone.utc).replace(microsecond=0) - timedelta(hours=1)
    r = s1.put(f"{API}/measurements/{mid}", json={"start_at": (end - timedelta(hours=2)).isoformat(),
                                                   "end_at": end.isoformat(), "volume": volume})
    assert r.status_code == 200, r.text
    return mid, r.json()


class TestValidation:
    def test_net_gt_shift_422(self, s1):
        r = s1.post(f"{API}/studies", json=payload(net_minutes=421))
        assert r.status_code == 422 and "превышать" in r.text

    def test_other_without_comment_422(self, s1):
        assert s1.post(f"{API}/studies", json=payload(other_time_comment="")).status_code == 422
        assert s1.post(f"{API}/studies", json=payload(other_time_comment="   ")).status_code == 422

    def test_net_required_422(self, s1):
        p = payload()
        p.pop("net_minutes")
        assert s1.post(f"{API}/studies", json=p).status_code == 422

    def test_net_zero_422(self, s1):
        assert s1.post(f"{API}/studies", json=payload(net_minutes=0)).status_code == 422

    def test_net_eq_shift_no_comment_ok(self, s1, created):
        st = mk(s1, created, net_minutes=420, other_time_comment="should be dropped")
        assert st["net_minutes"] == 420 and st["other_time_comment"] == ""

    def test_put_validation(self, s1, created):
        st = mk(s1, created)
        assert s1.put(f"{API}/studies/{st['id']}", json=payload(net_minutes=500)).status_code == 422
        assert s1.put(f"{API}/studies/{st['id']}", json=payload(net_minutes=300, other_time_comment="")).status_code == 422


class TestNormCalc:
    def test_example_600_and_recalc_500(self, s1, created, cats):
        st = mk(s1, created)
        sid = st["id"]
        mid, d = add_main_2h(s1, sid, cats["main"]["id"])
        rep = d["report"]
        assert abs(rep["main"]["productivity"] - 100) < 1e-6
        assert abs(rep["variant1"]["norm"] - 600) < 1e-6
        assert abs(rep["variant2"]["norm"] - 600) < 1e-6
        wt = rep["worktime"]
        assert wt == {"shift_sec": 25200, "net_sec": 21600, "other_sec": 3600, "net_share": round(6 / 7, 4),
                      "comment": "TEST_наряды и переезд"}
        # edit net time 5h → norm 500, measurements unchanged
        before = d["measurements"]
        r = s1.put(f"{API}/studies/{sid}", json=payload(net_minutes=300))
        assert r.status_code == 200
        d2 = r.json()
        assert abs(d2["report"]["variant1"]["norm"] - 500) < 1e-6
        assert d2["report"]["worktime"]["other_sec"] == 7200
        assert [(m["id"], m["start_at"], m["end_at"], m["volume"]) for m in d2["measurements"]] == \
               [(m["id"], m["start_at"], m["end_at"], m["volume"]) for m in before]
        # GET persists
        g = s1.get(f"{API}/studies/{sid}").json()
        assert g["study"]["net_minutes"] == 300 and abs(g["report"]["variant1"]["norm"] - 500) < 1e-6

    def test_variant2_uses_net_share(self, s1, created, cats):
        st = mk(s1, created)
        sid = st["id"]
        add_main_2h(s1, sid, cats["main"]["id"])
        # add 2h rest earlier → main share 50%
        s1.post(f"{API}/studies/{sid}/measurements/start", json={"category_id": cats["rest"]["id"]})
        mid = s1.post(f"{API}/studies/{sid}/measurements/stop").json()["stopped_id"]
        end = datetime.now(timezone.utc).replace(microsecond=0) - timedelta(hours=4)
        r = s1.put(f"{API}/measurements/{mid}", json={"start_at": (end - timedelta(hours=2)).isoformat(), "end_at": end.isoformat()})
        assert r.status_code == 200, r.text
        rep = r.json()["report"]
        assert abs(rep["variant2"]["main_share"] - 0.5) < 1e-6
        assert abs(rep["variant2"]["norm"] - 300) < 1e-6
        assert abs(rep["variant1"]["norm"] - 600) < 1e-6


class TestExportAndCopy:
    def test_xlsx_pdf_worktime(self, s1, created, cats):
        st = mk(s1, created, other_time_comment="TEST_наряды <i> & переезд")
        add_main_2h(s1, st["id"], cats["main"]["id"])
        r = s1.get(f"{API}/studies/{st['id']}/export/pdf")
        assert r.status_code == 200 and r.content[:4] == b"%PDF"
        import fitz
        text = "".join(p.get_text() for p in fitz.open(stream=r.content, filetype="pdf"))
        assert "Рабочее время смены" in text
        assert "TEST_наряды <i> & переезд" in text.replace("\n", " ")
        assert "600" in text
        r = s1.get(f"{API}/studies/{st['id']}/export/xlsx")
        assert r.status_code == 200
        import openpyxl
        wb = openpyxl.load_workbook(io.BytesIO(r.content))
        vals = [str(c.value) for ws in wb for row in ws.iter_rows() for c in row if c.value is not None]
        joined = " | ".join(vals)
        assert "Чистое рабочее время" in joined and "TEST_наряды <i> & переезд" in joined
        assert any(v in ("600", "600.0") for v in vals)

    def test_copy_keeps_worktime(self, s1, created):
        st = mk(s1, created)
        r = s1.post(f"{API}/studies/{st['id']}/copy")
        assert r.status_code == 200
        created.append(r.json()["id"])
        assert r.json()["net_minutes"] == 360 and r.json()["other_time_comment"] == "TEST_наряды и переезд"

    def test_list_contains_net(self, s1, created):
        st = mk(s1, created)
        lst = s1.get(f"{API}/studies", params={"q": "TEST_Worktime"}).json()
        item = next(x for x in lst if x["id"] == st["id"])
        assert item["net_minutes"] == 360
