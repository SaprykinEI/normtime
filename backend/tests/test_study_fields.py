# Iteration 5: optional equipment_name / trailer_name / field_number on studies (create, edit, copy, legacy, export)
import base64
import io
import json
import os
import subprocess
import uuid
from datetime import datetime, timezone

import fitz
import openpyxl
import pytest
import requests
from dotenv import load_dotenv
from pymongo import MongoClient

BASE_URL = ""
with open("/app/frontend/.env") as f:
    for line in f:
        if line.startswith("REACT_APP_BACKEND_URL="):
            BASE_URL = line.split("=", 1)[1].strip().rstrip("/")
API = f"{BASE_URL}/api"
EMAIL = "tester+clerk_test@example.com"


def _token(email):
    return subprocess.check_output(["python3", "/app/scripts/clerk_ticket.py", email, "token"]).decode().strip()


def _sub(jwt):
    p = jwt.split(".")[1]
    return json.loads(base64.urlsafe_b64decode(p + "=" * (-len(p) % 4)))["sub"]


@pytest.fixture(scope="module")
def tok():
    return _token(EMAIL)


@pytest.fixture(scope="module")
def s1(tok):
    s = requests.Session()
    s.headers.update({"Authorization": f"Bearer {tok}"})
    return s


@pytest.fixture(scope="module")
def ids(s1):
    lst = []
    yield lst
    for i in lst:
        s1.delete(f"{API}/studies/{i}")


@pytest.fixture(scope="module")
def mdb():
    load_dotenv("/app/backend/.env")
    c = MongoClient(os.environ["MONGO_URL"])
    return c[os.environ["DB_NAME"]]


BASE = {"title": "TEST_fields", "employee_name": "TEST Иванов", "date": "2026-01-15", "shift_minutes": 480,
        "net_minutes": 480, "unit": "Га", "min_measurements": 7, "min_main_minutes": 45}
F3 = {"equipment_name": "трактор МТЗ-82", "trailer_name": "борона БДТ-3", "field_number": "поле №7"}


def test_create_with_fields_and_get(s1, ids):
    r = s1.post(f"{API}/studies", json={**BASE, **F3})
    assert r.status_code == 200, r.text
    d = r.json(); ids.append(d["id"])
    for k, v in F3.items():
        assert d[k] == v
    g = s1.get(f"{API}/studies/{d['id']}").json()["study"]
    for k, v in F3.items():
        assert g[k] == v
    assert g["min_measurements"] == 7 and g["min_main_minutes"] == 45


def test_create_without_fields(s1, ids):
    r = s1.post(f"{API}/studies", json={**BASE, "title": "TEST_nofields"})
    assert r.status_code == 200, r.text
    d = r.json(); ids.append(d["id"])
    g = s1.get(f"{API}/studies/{d['id']}").json()["study"]
    assert g["equipment_name"] == "" and g["trailer_name"] == "" and g["field_number"] == ""


def test_whitespace_stripped_and_maxlen(s1, ids):
    r = s1.post(f"{API}/studies", json={**BASE, "equipment_name": "  МТЗ  "})
    assert r.status_code == 200
    ids.append(r.json()["id"])
    assert r.json()["equipment_name"] == "МТЗ"
    r = s1.post(f"{API}/studies", json={**BASE, "field_number": "x" * 201})
    assert r.status_code == 422


def test_update_and_copy(s1, ids):
    sid = s1.post(f"{API}/studies", json={**BASE, **F3}).json()["id"]; ids.append(sid)
    upd = {**BASE, "equipment_name": "К-700", "trailer_name": "", "field_number": "12"}
    r = s1.put(f"{API}/studies/{sid}", json=upd)
    assert r.status_code == 200, r.text
    g = s1.get(f"{API}/studies/{sid}").json()["study"]
    assert (g["equipment_name"], g["trailer_name"], g["field_number"]) == ("К-700", "", "12")
    assert g["min_measurements"] == 7 and g["min_main_minutes"] == 45
    c = s1.post(f"{API}/studies/{sid}/copy").json(); ids.append(c["id"])
    gc = s1.get(f"{API}/studies/{c['id']}").json()["study"]
    assert (gc["equipment_name"], gc["trailer_name"], gc["field_number"]) == ("К-700", "", "12")


def test_export_contains_fields(s1, ids):
    sid = s1.post(f"{API}/studies", json={**BASE, **F3}).json()["id"]; ids.append(sid)
    pdf = s1.get(f"{API}/studies/{sid}/export/pdf")
    assert pdf.status_code == 200
    text = "".join(p.get_text() for p in fitz.open(stream=pdf.content, filetype="pdf"))
    for label in ("Техника", "Прицепное устройство", "Участок / поле", *F3.values()):
        assert label in text, label
    x = s1.get(f"{API}/studies/{sid}/export/xlsx")
    assert x.status_code == 200
    wb = openpyxl.load_workbook(io.BytesIO(x.content))
    vals = [str(c.value) for ws in wb.worksheets for row in ws.iter_rows() for c in row if c.value is not None]
    for label in ("Наименование техники", "Наименование прицепного устройства", "Номер участка или поля", *F3.values()):
        assert label in vals, label


def test_legacy_study(s1, tok, ids, mdb):
    sid = str(uuid.uuid4())
    now = datetime.now(timezone.utc).isoformat()
    mdb.studies.insert_one({"id": sid, "user_id": _sub(tok), "title": "TEST_legacy", "employee_name": "TEST Legacy",
                            "position": "", "department": "", "date": "2025-06-01", "shift_minutes": 480,
                            "unit": "Шт", "note": "", "min_measurements": 5, "min_main_minutes": 30,
                            "planned_pz_min": 20, "planned_rest_min": 30, "planned_aux_min": 10,
                            "status": "in_progress", "created_at": now, "updated_at": now, "completed_at": None})
    ids.append(sid)
    lst = s1.get(f"{API}/studies")
    assert lst.status_code == 200
    item = next(s for s in lst.json() if s["id"] == sid)
    assert item["equipment_name"] == ""
    g = s1.get(f"{API}/studies/{sid}")
    assert g.status_code == 200
    st = g.json()["study"]
    assert (st["equipment_name"], st["trailer_name"], st["field_number"]) == ("", "", "")
    assert st["net_minutes"] == 420
    for fmt in ("pdf", "xlsx"):
        assert s1.get(f"{API}/studies/{sid}/export/{fmt}").status_code == 200
    c = s1.post(f"{API}/studies/{sid}/copy")
    assert c.status_code == 200
    ids.append(c.json()["id"])
    assert c.json()["equipment_name"] == ""
    body = {k: st[k] for k in ("title", "employee_name", "position", "department", "date", "shift_minutes", "unit",
                               "note", "min_measurements", "min_main_minutes", "net_minutes", "other_time_comment")}
    body["equipment_name"] = "TEST МТЗ"
    r = s1.put(f"{API}/studies/{sid}", json=body)
    assert r.status_code == 200, r.text
    assert s1.get(f"{API}/studies/{sid}").json()["study"]["equipment_name"] == "TEST МТЗ"
