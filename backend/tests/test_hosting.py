# НормаСмена: independent-hosting prep — CORS, clerk config/env overrides, active-measurement race, requirements
import os
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

import pytest
import requests
from fastapi import HTTPException

sys.path.insert(0, "/app/backend")
import clerk_auth  # noqa: E402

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
def study(s1):
    r = s1.post(f"{API}/studies", json={"title": "TEST_Hosting", "employee_name": "Тест Т.Т.", "date": "2026-01-15",
                                        "shift_minutes": 420, "net_minutes": 420, "unit": "шт"})
    assert r.status_code == 200, r.text
    yield r.json()
    s1.delete(f"{API}/studies/{r.json()['id']}")


class TestRemoteHosting:
    def test_requirements_public_only(self):
        txt = open("/app/backend/requirements.txt").read()
        assert "emergentintegrations" not in txt and "litellm" not in txt and "http" not in txt

    def test_clerk_config_dev(self):
        d = requests.get(f"{API}/clerk/config").json()
        assert d["enabled"] is True and d["publishable_key"].startswith("pk_test_") and d["proxy_url"] == ""

    def test_unauth_401(self):
        assert requests.get(f"{API}/studies").status_code == 401

    def test_cors_preflight(self):
        r = requests.options(f"{API}/studies", headers={"Origin": "https://example.vercel.app",
                                                        "Access-Control-Request-Method": "GET",
                                                        "Access-Control-Request-Headers": "authorization"})
        assert r.status_code == 200
        assert r.headers.get("access-control-allow-origin") in ("*", "https://example.vercel.app")

    def test_export_exposes_content_disposition(self, s1, study):
        r = s1.get(f"{API}/studies/{study['id']}/export/xlsx", headers={"Origin": "https://example.vercel.app"})
        assert r.status_code == 200
        assert "content-disposition" in r.headers.get("access-control-expose-headers", "").lower()
        assert "attachment" in r.headers["content-disposition"]

    def test_concurrent_start_only_one(self, s1, study, ):
        cat = next(c for c in s1.get(f"{API}/categories").json() if c["kind"] == "main" and c["is_default"])
        url = f"{API}/studies/{study['id']}/measurements/start"
        with ThreadPoolExecutor(6) as ex:
            codes = list(ex.map(lambda _: s1.post(url, json={"category_id": cat["id"]}).status_code, range(6)))
        assert codes.count(200) == 1 and codes.count(409) == 5, codes
        ms = s1.get(f"{API}/studies/{study['id']}").json()["measurements"]
        assert sum(1 for m in ms if not m["end_at"]) == 1
        assert s1.post(f"{API}/studies/{study['id']}/measurements/stop").status_code == 200


class TestClerkEnvUnit:
    def _env(self, mp, pk="pk_test_x", **kw):
        for k in ("CLERK_USE_PROXY", "CLERK_PROXY_URL", "CLERK_AUTHORIZED_PARTIES"):
            mp.delenv(k, raising=False)
        mp.setenv("CLERK_PUBLISHABLE_KEY", pk)
        mp.setenv("CLERK_SECRET_KEY", "sk_x")
        for k, v in kw.items():
            mp.setenv(k, v)

    def test_defaults(self, monkeypatch):
        self._env(monkeypatch)
        assert clerk_auth._is_production() is False
        assert clerk_auth.clerk_config()["proxy_url"] == ""
        self._env(monkeypatch, pk="pk_live_x")
        assert clerk_auth._is_production() is True
        assert clerk_auth.clerk_config()["proxy_url"] == "/api/__clerk"

    def test_use_proxy_override(self, monkeypatch):
        self._env(monkeypatch, pk="pk_live_x", CLERK_USE_PROXY="false")
        assert clerk_auth._is_production() is False
        self._env(monkeypatch, CLERK_USE_PROXY="TRUE")
        assert clerk_auth._is_production() is True
        self._env(monkeypatch, pk="pk_live_x", CLERK_USE_PROXY="garbage")
        assert clerk_auth._is_production() is True

    def test_public_proxy_url(self, monkeypatch):
        self._env(monkeypatch, pk="pk_live_x", CLERK_PROXY_URL=" https://api.example.com/api/__clerk/ ")
        assert clerk_auth.clerk_config()["proxy_url"] == "https://api.example.com/api/__clerk"
        self._env(monkeypatch, CLERK_PROXY_URL="https://api.example.com/api/__clerk")
        assert clerk_auth.clerk_config()["proxy_url"] == ""

    def _verify(self, monkeypatch, claims):
        class K:
            key = "k"
        class C:
            def get_signing_key_from_jwt(self, t):
                return K()
        monkeypatch.setattr(clerk_auth, "_jwks_client", lambda sk: C())
        monkeypatch.setattr(clerk_auth.jwt, "decode", lambda *a, **k: dict(claims))
        return clerk_auth.verify_session_token("tok")

    def test_azp_unset_accepts_any(self, monkeypatch):
        self._env(monkeypatch)
        assert self._verify(monkeypatch, {"sub": "u", "azp": "https://evil.com"})["sub"] == "u"

    def test_azp_check(self, monkeypatch):
        self._env(monkeypatch, CLERK_AUTHORIZED_PARTIES="https://a.com/, https://b.com")
        assert self._verify(monkeypatch, {"sub": "u", "azp": "https://b.com/"})["sub"] == "u"
        assert self._verify(monkeypatch, {"sub": "u"})["sub"] == "u"
        with pytest.raises(HTTPException) as e:
            self._verify(monkeypatch, {"sub": "u", "azp": "https://evil.com"})
        assert e.value.status_code == 401
