# Helper: insert (or delete) a TEST_legacy study without new fields for UI tests. usage: legacy_helper.py insert|delete <id>
import base64, json, os, subprocess, sys, uuid
from datetime import datetime, timezone
from dotenv import load_dotenv
from pymongo import MongoClient

load_dotenv("/app/backend/.env")
db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
if sys.argv[1] == "insert":
    jwt = subprocess.check_output(["python3", "/app/scripts/clerk_ticket.py", "tester+clerk_test@example.com", "token"]).decode().strip()
    p = jwt.split(".")[1]
    uid = json.loads(base64.urlsafe_b64decode(p + "=" * (-len(p) % 4)))["sub"]
    sid = str(uuid.uuid4()); now = datetime.now(timezone.utc).isoformat()
    db.studies.insert_one({"id": sid, "user_id": uid, "title": "TEST_legacy", "employee_name": "TEST Legacy", "position": "",
                           "department": "", "date": "2025-06-01", "shift_minutes": 480, "unit": "Шт", "note": "",
                           "min_measurements": 9, "min_main_minutes": 50, "planned_pz_min": 20, "planned_rest_min": 30,
                           "planned_aux_min": 10, "status": "in_progress", "created_at": now, "updated_at": now, "completed_at": None})
    print(sid)
elif sys.argv[1] == "get":
    print(db.studies.find_one({"id": sys.argv[2]}, {"_id": 0}))
