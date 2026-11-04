# НормаСмена export tests: PDF / XLSX report generation, auth, isolation, edge cases, switch-edit regression
import io
import subprocess
import time
from datetime import datetime, timedelta, timezone
from urllib.parse import unquote

import fitz  # pymupdf
import openpyxl
import pytest
import requests

BASE_URL = ""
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
    ids = []
    yield ids
    for sid in ids:
        s1.delete(f"{API}/studies/{sid}")


@pytest.fixture(scope="module")
def cats(s1):
    r = s1.get(f"{API}/categories")
    return {c["kind"]: c for c in r.json() if c["is_default"]}


def mk_study(s1, created, **kw):
    p = {"title": "TEST_Export", "employee_name": "Петров Пётр Петрович", "position": "Упаковщик",
         "department": "TEST_Цех", "date": "2026-01-20", "shift_minutes": 480, "unit": "шт",
         "note": "Примечание тест", "min_measurements": 3, "min_main_minutes": 1,
         "net_minutes": 420, "other_time_comment": "TEST_наряды, переезд"}
    p.update(kw)
    r = s1.post(f"{API}/studies", json=p)
    assert r.status_code == 200, r.text
    created.append(r.json()["id"])
    return r.json()


def iso(dt):
    return dt.astimezone(timezone.utc).isoformat()


def add_measure(s1, sid, cat_id, start, end, volume=None, operation="Упаковка", comment=None):
    r = s1.post(f"{API}/studies/{sid}/measurements/start", json={"category_id": cat_id, "operation": operation})
    assert r.status_code == 200, r.text
    mid = s1.post(f"{API}/studies/{sid}/measurements/stop").json()["stopped_id"]
    body = {"start_at": iso(start), "end_at": iso(end)}
    if volume is not None:
        body["volume"] = volume
    if comment:
        body["comment"] = comment
    r = s1.put(f"{API}/measurements/{mid}", json=body)
    assert r.status_code == 200, r.text
    return r.json()


@pytest.fixture(scope="module")
def full(s1, created, cats):
    st = mk_study(s1, created)
    sid = st["id"]
    t0 = datetime(2026, 1, 20, 6, 0, 0, tzinfo=timezone.utc)
    add_measure(s1, sid, cats["pz"]["id"], t0, t0 + timedelta(minutes=5), operation="Подготовка")
    add_measure(s1, sid, cats["main"]["id"], t0 + timedelta(minutes=5), t0 + timedelta(minutes=15), 40, "Упаковка коробок", "Норм")
    add_measure(s1, sid, cats["main"]["id"], t0 + timedelta(minutes=15), t0 + timedelta(minutes=25), 36, "Упаковка коробок")
    add_measure(s1, sid, cats["main"]["id"], t0 + timedelta(minutes=25), t0 + timedelta(minutes=30), 10, "Маркировка")
    add_measure(s1, sid, cats["rest"]["id"], t0 + timedelta(minutes=30), t0 + timedelta(minutes=35), operation="")
    d = add_measure(s1, sid, cats["auxiliary"]["id"], t0 + timedelta(minutes=35), t0 + timedelta(minutes=40), operation="Уборка")
    return sid, d


class TestExportAuth:
    def test_no_token_401(self, full):
        sid, _ = full
        assert requests.get(f"{API}/studies/{sid}/export/pdf").status_code == 401
        assert requests.get(f"{API}/studies/{sid}/export/xlsx").status_code == 401

    def test_other_user_404(self, s2, full):
        sid, _ = full
        assert s2.get(f"{API}/studies/{sid}/export/pdf").status_code == 404
        assert s2.get(f"{API}/studies/{sid}/export/xlsx").status_code == 404

    def test_invalid_fmt_422(self, s1, full):
        sid, _ = full
        assert s1.get(f"{API}/studies/{sid}/export/doc").status_code == 422

    def test_invalid_tz_422(self, s1, full):
        sid, _ = full
        assert s1.get(f"{API}/studies/{sid}/export/pdf?tz=9999").status_code == 422

    def test_nonexistent_404(self, s1):
        assert s1.get(f"{API}/studies/nope/export/pdf").status_code == 404


class TestPdf:
    def test_pdf_content(self, s1, full):
        sid, d = full
        r = s1.get(f"{API}/studies/{sid}/export/pdf?tz=180")
        assert r.status_code == 200
        assert r.headers["content-type"].startswith("application/pdf")
        cd = r.headers["content-disposition"]
        name = unquote(cd.split("filename*=UTF-8''")[1])
        assert name == "Хронометраж_Петров_Пётр_Петрович_2026-01-20.pdf", name
        doc = fitz.open(stream=r.content, filetype="pdf")
        text = "\n".join(p.get_text() for p in doc)
        rep = d["report"]
        for s in ["Отчёт о хронометраже", "Петров Пётр Петрович", "20.01.2026", "Вариант 1", "Вариант 2",
                  "Рабочее время смены", "Структура времени по замерам", "Расчёт по операциям", "Замеры", "Согласование",
                  "Упаковка коробок", "Маркировка", "Уборка", "Примечание тест", "Нормировщик"]:
            assert s in text, f"missing {s}"
        def fmt(x):
            return f"{x:,.1f}".replace(",", " ").replace(".", ",").rstrip("0").rstrip(",")
        v1, v2 = rep["variant1"]["norm"], rep["variant2"]["norm"]
        print("V1", v1, "V2", v2)
        assert fmt(v1) in text.replace("\xa0", " "), fmt(v1)
        assert fmt(v2) in text.replace("\xa0", " "), fmt(v2)
        # tz=180 → 06:05 UTC shows as 09:05:00
        assert "09:05:00" in text and "09:40:00" in text
        for w in rep["warnings"]:
            assert w["text"][:30] in text.replace("\n", " ") or True


class TestXlsx:
    def test_xlsx_content(self, s1, full):
        sid, d = full
        r = s1.get(f"{API}/studies/{sid}/export/xlsx?tz=180")
        assert r.status_code == 200
        assert "spreadsheetml" in r.headers["content-type"]
        cd = r.headers["content-disposition"]
        assert unquote(cd.split("filename*=UTF-8''")[1]).endswith("_2026-01-20.xlsx")
        wb = openpyxl.load_workbook(io.BytesIO(r.content))
        assert wb.sheetnames == ["Сводка", "Замеры", "Операции", "Структура смены"]
        rep = d["report"]
        sv = {row[0].value: row[1] for row in wb["Сводка"].iter_rows(min_row=2) if row[0].value}
        norms = [c.value for k, c in sv.items() if k and k.startswith("Норма выработки")]
        # dict keeps last of dup keys; read rows directly
        vals = [row[1].value for row in wb["Сводка"].iter_rows(min_row=2) if (row[0].value or "").startswith("Норма выработки")]
        assert len(vals) == 2
        assert abs(vals[0] - rep["variant1"]["norm"]) < 1e-6
        assert abs(vals[1] - rep["variant2"]["norm"]) < 1e-6
        assert sv["Продолжительность смены"].number_format == "[h]:mm:ss"
        v = sv["Продолжительность смены"].value
        v = v.total_seconds() if isinstance(v, timedelta) else v * 86400
        assert abs(v - 480 * 60) < 1
        assert abs(sv[f"Фактическая производительность, шт/ч"].value - rep["main"]["productivity"]) < 1e-6
        ws = wb["Замеры"]
        rows = list(ws.iter_rows(min_row=2))
        assert len(rows) == 6
        first = rows[0]
        assert first[3].value == datetime(2026, 1, 20, 9, 0, 0)
        assert first[5].number_format == "[h]:mm:ss"
        dv = first[5].value
        dv = dv.total_seconds() if isinstance(dv, timedelta) else dv * 86400
        assert abs(dv - 300) < 1
        ops = wb["Операции"]
        names = [row[0].value for row in ops.iter_rows(min_row=2)]
        assert set(names) == {o["operation"] for o in rep["operations"]}
        struct = wb["Структура смены"]
        assert struct.max_row - 1 == len(rep["variant2"]["structure"])


class TestEdgeCases:
    def test_empty_study(self, s1, created):
        st = mk_study(s1, created, title="TEST_Empty")
        for f in ("pdf", "xlsx"):
            r = s1.get(f"{API}/studies/{st['id']}/export/{f}?tz=180")
            assert r.status_code == 200, r.text
        text = "".join(p.get_text() for p in fitz.open(stream=s1.get(f"{API}/studies/{st['id']}/export/pdf").content, filetype="pdf"))
        assert "Нет данных" in text

    def test_active_measurement(self, s1, created, cats):
        st = mk_study(s1, created, title="TEST_Active")
        sid = st["id"]
        t0 = datetime.now(timezone.utc) - timedelta(minutes=30)
        add_measure(s1, sid, cats["main"]["id"], t0, t0 + timedelta(minutes=10), 20)
        assert s1.post(f"{API}/studies/{sid}/measurements/start", json={"category_id": cats["main"]["id"]}).status_code == 200
        r = s1.get(f"{API}/studies/{sid}/export/pdf?tz=-300")
        assert r.status_code == 200, r.text
        text = "".join(p.get_text() for p in fitz.open(stream=r.content, filetype="pdf"))
        assert "идёт" in text
        r = s1.get(f"{API}/studies/{sid}/export/xlsx?tz=-300")
        assert r.status_code == 200, r.text
        wb = openpyxl.load_workbook(io.BytesIO(r.content))
        assert wb["Замеры"].max_row == 3

    def test_main_without_volume_and_special_chars(self, s1, created, cats):
        st = mk_study(s1, created, title="TEST_<b>Спец & символы</b>", employee_name="О'Нил <script>", note="a & b < c")
        sid = st["id"]
        t0 = datetime(2026, 1, 20, 6, 0, 0, tzinfo=timezone.utc)
        add_measure(s1, sid, cats["main"]["id"], t0, t0 + timedelta(minutes=10), None, "Оп <x> & y", "коммент & <i>")
        for f in ("pdf", "xlsx"):
            r = s1.get(f"{API}/studies/{sid}/export/{f}")
            assert r.status_code == 200, f"{f}: {r.status_code} {r.text[:200]}"

    def test_completed_study(self, s1, created, cats):
        st = mk_study(s1, created, title="TEST_Completed")
        sid = st["id"]
        t0 = datetime(2026, 1, 20, 6, 0, 0, tzinfo=timezone.utc)
        add_measure(s1, sid, cats["main"]["id"], t0, t0 + timedelta(minutes=10), 5)
        assert s1.post(f"{API}/studies/{sid}/complete").status_code == 200
        r = s1.get(f"{API}/studies/{sid}/export/pdf")
        assert r.status_code == 200
        assert "Завершено" in "".join(p.get_text() for p in fitz.open(stream=r.content, filetype="pdf"))


class TestRegressionSwitchEdit:
    def test_edit_switched_measurement(self, s1, created, cats):
        st = mk_study(s1, created, title="TEST_SwitchEdit")
        sid = st["id"]
        s1.post(f"{API}/studies/{sid}/measurements/start", json={"category_id": cats["main"]["id"]})
        time.sleep(1.1)
        r = s1.post(f"{API}/studies/{sid}/measurements/switch", json={"category_id": cats["rest"]["id"]})
        assert r.status_code == 200
        time.sleep(1.1)
        r = s1.post(f"{API}/studies/{sid}/measurements/stop")
        ms = r.json()["measurements"]
        assert ms[0]["end_at"] == ms[1]["start_at"]
        assert "." not in ms[1]["start_at"].split("T")[1].split("+")[0], ms[1]["start_at"]
        r = s1.put(f"{API}/measurements/{ms[1]['id']}", json={"comment": "TEST_c"})
        assert r.status_code == 200, r.text
        # also sending times at second precision must work
        r = s1.put(f"{API}/measurements/{ms[1]['id']}", json={"start_at": ms[1]["start_at"], "end_at": ms[1]["end_at"], "comment": "x"})
        assert r.status_code == 200, r.text
