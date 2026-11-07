# Verify UI-created TEST_ studies via API then delete them (by id)
import subprocess, sys, requests
BASE = [l.split("=", 1)[1].strip() for l in open("/app/frontend/.env") if l.startswith("REACT_APP_BACKEND_URL=")][0]
tok = subprocess.check_output(["python3", "/app/scripts/clerk_ticket.py", "tester+clerk_test@example.com", "token"]).decode().strip()
s = requests.Session(); s.headers["Authorization"] = f"Bearer {tok}"
studies = [x for x in s.get(f"{BASE}/api/studies").json() if x["title"].startswith("TEST_")]
for x in studies:
    print(x["id"], x["title"], repr(x["equipment_name"]), repr(x["trailer_name"]), repr(x["field_number"]), x["min_measurements"], x["min_main_minutes"], x["net_minutes"])
    if "legacy" in x["title"]:
        for f in ("pdf", "xlsx"):
            print("  export", f, s.get(f"{BASE}/api/studies/{x['id']}/export/{f}").status_code)
if len(sys.argv) > 1 and sys.argv[1] == "delete":
    for x in studies:
        print("delete", x["id"], s.delete(f"{BASE}/api/studies/{x['id']}").status_code)
