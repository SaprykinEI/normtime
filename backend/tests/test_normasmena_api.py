# НормаСмена API regression tests: auth, studies CRUD, measurements, norms calc, categories, isolation
import os
import subprocess
import time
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


def _token(email):
    return subprocess.check_output(["python3", "/app/scripts/clerk_ticket.py", email, "token"]).decode().strip()


@pytest.fixture(scope="module")
def s1():
    s = requests.Session()
    s.headers.update({"Authorization": f"Bearer {_token('tester+clerk_test@example.com')}"})
    return s


@pytest.fixture(scope="module")
def s2():
    s = requests.Session()
    s.headers.update({"Authorization": f"Bearer {_token('tester2+clerk_test@example.com')}"})
    return s


@pytest.fixture(scope="module")
def created(s1):
    ids = {"studies": [], "cats": []}
    yield ids
    for sid in ids["studies"]:
        s1.delete(f"{API}/studies/{sid}")
    for cid in ids["cats"]:
        s1.delete(f"{API}/categories/{cid}")


@pytest.fixture(scope="module")
def cats(s1):
    r = s1.get(f"{API}/categories")
    assert r.status_code == 200
    return {c["kind"]: c for c in r.json() if c["is_default"]}


def study_payload(**kw):
    p = {"title": "TEST_Study", "employee_name": "Иванов И.И.", "position": "Упаковщик",
         "department": "TEST_Цех1", "date": "2026-01-15", "shift_minutes": 480, "unit": "шт",
         "note": "", "min_measurements": 3, "min_main_minutes": 1,
         "planned_pz_min": 20, "planned_rest_min": 30, "planned_aux_min": 10}
    p.update(kw)
    return p


def mk_study(s1, created, **kw):
    r = s1.post(f"{API}/studies", json=study_payload(**kw))
    assert r.status_code == 200, r.text
    created["studies"].append(r.json()["id"])
    return r.json()


def iso(dt):
    return dt.astimezone(timezone.utc).isoformat()


def add_measure(s1, sid, cat_id, start, end, volume=None, operation="Упаковка"):
    r = s1.post(f"{API}/studies/{sid}/measurements/start", json={"category_id": cat_id, "operation": operation})
    assert r.status_code == 200, r.text
    r = s1.post(f"{API}/studies/{sid}/measurements/stop")
    assert r.status_code == 200, r.text
    mid = r.json()["stopped_id"]
    body = {"start_at": iso(start), "end_at": iso(end)}
    if volume is not None:
        body["volume"] = volume
    r = s1.put(f"{API}/measurements/{mid}", json=body)
    assert r.status_code == 200, r.text
    return mid, r.json()


class TestAuth:
    def test_unauth_401(self):
        assert requests.get(f"{API}/studies").status_code == 401
        assert requests.get(f"{API}/categories").status_code == 401

    def test_auth_ok(self, s1):
        r = s1.get(f"{API}/studies")
        assert r.status_code == 200 and isinstance(r.json(), list)


class TestStudyValidation:
    def test_empty_title(self, s1):
        assert s1.post(f"{API}/studies", json=study_payload(title="  ")).status_code == 422

    def test_empty_name(self, s1):
        assert s1.post(f"{API}/studies", json=study_payload(employee_name="")).status_code == 422

    def test_invalid_shift(self, s1):
        assert s1.post(f"{API}/studies", json=study_payload(shift_minutes=0)).status_code == 422
        assert s1.post(f"{API}/studies", json=study_payload(shift_minutes=60, planned_pz_min=60)).status_code == 422


class TestMeasurements:
    def test_start_conflict_stop_switch(self, s1, created, cats):
        st = mk_study(s1, created)
        sid = st["id"]
        r = s1.post(f"{API}/studies/{sid}/measurements/start", json={"category_id": cats["main"]["id"]})
        assert r.status_code == 200
        d = r.json()
        assert len(d["measurements"]) == 1 and d["measurements"][0]["end_at"] is None
        r2 = s1.post(f"{API}/studies/{sid}/measurements/start", json={"category_id": cats["main"]["id"]})
        assert r2.status_code == 409
        time.sleep(1.2)
        r = s1.post(f"{API}/studies/{sid}/measurements/switch", json={"category_id": cats["rest"]["id"]})
        assert r.status_code == 200
        ms = r.json()["measurements"]
        assert len(ms) == 2
        assert ms[0]["end_at"] == ms[1]["start_at"]
        assert r.json()["stopped_id"] == ms[0]["id"]
        assert ms[1]["category_id"] == cats["rest"]["id"] and ms[1]["end_at"] is None
        r = s1.post(f"{API}/studies/{sid}/measurements/stop")
        assert r.status_code == 200
        assert s1.post(f"{API}/studies/{sid}/measurements/stop").status_code == 409
        assert s1.post(f"{API}/studies/{sid}/measurements/switch", json={"category_id": cats["main"]["id"]}).status_code == 409

    def test_start_invalid_category(self, s1, created):
        st = mk_study(s1, created)
        r = s1.post(f"{API}/studies/{st['id']}/measurements/start", json={"category_id": "nope"})
        assert r.status_code == 400

    def test_edit_validation_and_delete(self, s1, created, cats):
        st = mk_study(s1, created)
        sid = st["id"]
        now = datetime.now(timezone.utc)
        m1, _ = add_measure(s1, sid, cats["main"]["id"], now - timedelta(hours=3), now - timedelta(hours=2), 10)
        m2, _ = add_measure(s1, sid, cats["main"]["id"], now - timedelta(hours=2), now - timedelta(hours=1), 20)
        # end <= start
        r = s1.put(f"{API}/measurements/{m1}", json={"start_at": iso(now - timedelta(hours=3)), "end_at": iso(now - timedelta(hours=4))})
        assert r.status_code == 422
        # overlap
        r = s1.put(f"{API}/measurements/{m1}", json={"end_at": iso(now - timedelta(minutes=90))})
        assert r.status_code == 422
        # future
        r = s1.put(f"{API}/measurements/{m2}", json={"end_at": iso(now + timedelta(hours=1))})
        assert r.status_code == 422
        # category change + volume
        r = s1.put(f"{API}/measurements/{m2}", json={"category_id": cats["rest"]["id"], "volume": 5})
        assert r.status_code == 200
        m = next(x for x in r.json()["measurements"] if x["id"] == m2)
        assert m["category_id"] == cats["rest"]["id"] and m["volume"] == 5
        # delete
        r = s1.delete(f"{API}/measurements/{m2}")
        assert r.status_code == 200 and len(r.json()["measurements"]) == 1
        assert s1.delete(f"{API}/measurements/{m2}").status_code == 404


class TestNorms:
    def test_productivity_and_variants(self, s1, created, cats):
        st = mk_study(s1, created, min_measurements=5)
        sid = st["id"]
        now = datetime.now(timezone.utc)
        t = now - timedelta(hours=5)
        # main 60 min vol 30, rest 30 min, main 30 min vol 15, aux 30 min, pz 30 min
        add_measure(s1, sid, cats["main"]["id"], t, t + timedelta(minutes=60), 30)
        add_measure(s1, sid, cats["rest"]["id"], t + timedelta(minutes=60), t + timedelta(minutes=90))
        add_measure(s1, sid, cats["main"]["id"], t + timedelta(minutes=90), t + timedelta(minutes=120), 15)
        add_measure(s1, sid, cats["auxiliary"]["id"], t + timedelta(minutes=120), t + timedelta(minutes=150))
        _, d = add_measure(s1, sid, cats["pz"]["id"], t + timedelta(minutes=150), t + timedelta(minutes=180))
        rep = d["report"]
        # productivity = 45 / 1.5h = 30/h
        assert abs(rep["main"]["productivity"] - 30) < 0.01
        # v1 = 30 * (480-60)/60 = 210
        assert abs(rep["variant1"]["norm"] - 210) < 0.1
        # v2 = 30 * 8h * (90/180) = 120
        assert abs(rep["variant2"]["main_share"] - 0.5) < 0.001
        assert abs(rep["variant2"]["norm"] - 120) < 0.1
        codes = [w["code"] for w in rep["warnings"]]
        assert "few_measurements" in codes and rep["reliable"] is False
        # Change planned → variant1 changes
        r = s1.put(f"{API}/studies/{sid}", json=study_payload(planned_pz_min=0, planned_rest_min=0, planned_aux_min=0, min_measurements=5))
        assert r.status_code == 200
        assert abs(r.json()["report"]["variant1"]["norm"] - 240) < 0.1

    def test_no_volume_info(self, s1, created, cats):
        st = mk_study(s1, created)
        now = datetime.now(timezone.utc)
        _, d = add_measure(s1, st["id"], cats["main"]["id"], now - timedelta(hours=1), now - timedelta(minutes=30))
        assert "no_volume" in [w["code"] for w in d["report"]["warnings"]]


class TestLifecycle:
    def test_complete_reopen(self, s1, created, cats):
        st = mk_study(s1, created)
        sid = st["id"]
        s1.post(f"{API}/studies/{sid}/measurements/start", json={"category_id": cats["main"]["id"]})
        r = s1.post(f"{API}/studies/{sid}/complete")
        assert r.status_code == 200
        d = r.json()
        assert d["study"]["status"] == "completed"
        assert all(m["end_at"] for m in d["measurements"])
        assert s1.post(f"{API}/studies/{sid}/measurements/start", json={"category_id": cats["main"]["id"]}).status_code == 409
        r = s1.post(f"{API}/studies/{sid}/reopen")
        assert r.json()["study"]["status"] == "in_progress"

    def test_search_copy_delete(self, s1, created, cats):
        st = mk_study(s1, created, title="TEST_Search", employee_name="TEST_Петров Уникальный", department="TEST_ОтделX", date="2025-12-01")
        sid = st["id"]
        now = datetime.now(timezone.utc)
        add_measure(s1, sid, cats["main"]["id"], now - timedelta(hours=1), now - timedelta(minutes=30), 5)
        r = s1.get(f"{API}/studies", params={"q": "Петров Уник"})
        assert any(x["id"] == sid for x in r.json())
        r = s1.get(f"{API}/studies", params={"date": "2025-12-01"})
        assert any(x["id"] == sid for x in r.json()) and all(x["date"] == "2025-12-01" for x in r.json())
        r = s1.get(f"{API}/studies", params={"department": "отделx"})
        assert any(x["id"] == sid for x in r.json())
        r = s1.post(f"{API}/studies/{sid}/copy")
        assert r.status_code == 200
        cid = r.json()["id"]
        created["studies"].append(cid)
        assert r.json()["title"] == "TEST_Search (копия)"
        g = s1.get(f"{API}/studies/{cid}").json()
        assert len(g["measurements"]) == 1 and g["measurements"][0]["volume"] == 5
        assert s1.delete(f"{API}/studies/{cid}").status_code == 200
        assert s1.get(f"{API}/studies/{cid}").status_code == 404
        # original measurements intact
        assert len(s1.get(f"{API}/studies/{sid}").json()["measurements"]) == 1


class TestCategories:
    def test_crud_and_protection(self, s1, created, cats):
        r = s1.post(f"{API}/categories", json={"name": "TEST_Наладка", "color": "#123456", "icon": "wrench", "kind": "auxiliary"})
        assert r.status_code == 200
        cid = r.json()["id"]
        created["cats"].append(cid)
        assert r.json()["is_default"] is False and r.json()["kind"] == "auxiliary"
        r = s1.put(f"{API}/categories/{cid}", json={"name": "TEST_Наладка2", "color": "#654321", "icon": "wrench", "kind": "rest"})
        assert r.status_code == 200 and r.json()["name"] == "TEST_Наладка2"
        assert any(c["name"] == "TEST_Наладка2" and c["kind"] == "rest" for c in s1.get(f"{API}/categories").json())
        assert s1.delete(f"{API}/categories/{cats['main']['id']}").status_code == 409
        # in use
        st = mk_study(s1, created)
        s1.post(f"{API}/studies/{st['id']}/measurements/start", json={"category_id": cid})
        s1.post(f"{API}/studies/{st['id']}/measurements/stop")
        assert s1.delete(f"{API}/categories/{cid}").status_code == 409
        s1.delete(f"{API}/studies/{st['id']}")
        assert s1.delete(f"{API}/categories/{cid}").status_code == 200
        created["cats"].remove(cid)

    def test_invalid_color(self, s1):
        assert s1.post(f"{API}/categories", json={"name": "X", "color": "red", "icon": "x"}).status_code == 422


class TestIsolation:
    def test_other_user_404(self, s1, s2, created):
        st = mk_study(s1, created)
        assert s2.get(f"{API}/studies/{st['id']}").status_code == 404
        assert s2.delete(f"{API}/studies/{st['id']}").status_code == 404
        assert all(x["id"] != st["id"] for x in s2.get(f"{API}/studies").json())
