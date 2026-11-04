import os, json, urllib.request, urllib.parse, sys
from dotenv import load_dotenv; load_dotenv("/app/backend/.env")
SK = os.environ["CLERK_SECRET_KEY"]


def bapi(path, body=None, method="POST"):
    req = urllib.request.Request("https://api.clerk.com/v1" + path, data=json.dumps(body).encode() if body is not None else None,
                                 method=method, headers={"Authorization": "Bearer " + SK, "Content-Type": "application/json",
                                                         "User-Agent": "emergent-test"})
    return json.load(urllib.request.urlopen(req))


# usage: python3 clerk_ticket.py <email> [token|ticket]
email, mode = sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else "ticket")
users = bapi("/users?email_address=" + urllib.parse.quote(email), method="GET")
user = users[0] if users else bapi("/users", {"email_address": [email], "password": "Test-pass-12345!", "skip_password_checks": True})
if mode == "token":
    s = bapi("/sessions", {"user_id": user["id"]})
    print(bapi(f"/sessions/{s['id']}/tokens", {"expires_in_seconds": 3600})["jwt"])
else:
    print(bapi("/sign_in_tokens", {"user_id": user["id"], "expires_in_seconds": 600})["token"])
