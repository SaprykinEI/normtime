"""Copy НормаСмена data (studies, measurements, categories) from the current MongoDB into another one.

Source is read-only. Target records are upserted by `id`; nothing in the target is deleted.

  python3 scripts/transfer_data.py --list-users
  python3 scripts/transfer_data.py --target-url "mongodb+srv://..." --target-db normtime \
      --map-user user_OLD=user_NEW [--map-user ...] [--dry-run]
"""
import argparse
import os
from pathlib import Path

from dotenv import load_dotenv
from pymongo import MongoClient, ReplaceOne

COLLECTIONS = ["categories", "studies", "measurements"]


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--source-url", default=None)
    p.add_argument("--source-db", default=None)
    p.add_argument("--target-url")
    p.add_argument("--target-db")
    p.add_argument("--map-user", action="append", default=[], help="OLD_CLERK_ID=NEW_CLERK_ID")
    p.add_argument("--list-users", action="store_true")
    p.add_argument("--dry-run", action="store_true")
    a = p.parse_args()

    load_dotenv(Path(__file__).resolve().parent.parent / "backend" / ".env")
    src = MongoClient(a.source_url or os.environ["MONGO_URL"])[a.source_db or os.environ["DB_NAME"]]

    if a.list_users:
        for row in src.studies.aggregate([{"$group": {"_id": "$user_id", "n": {"$sum": 1}}}]):
            print(f"{row['_id']}: исследований {row['n']}")
        return
    if not a.target_url or not a.target_db:
        p.error("--target-url и --target-db обязательны")

    if any("=" not in m for m in a.map_user):
        p.error("--map-user должен иметь вид СТАРЫЙ_ID=НОВЫЙ_ID")
    mapping = dict(m.split("=", 1) for m in a.map_user)
    dst = MongoClient(a.target_url)[a.target_db]
    # Default categories already auto-created in the target are reused instead of duplicated.
    existing = {(c["user_id"], c["kind"]): c["id"] for c in dst.categories.find({"is_default": True}, {"_id": 0})}
    cat_remap = {}
    for name in COLLECTIONS:
        ops = []
        for doc in src[name].find({}, {"_id": 0}):
            doc["user_id"] = mapping.get(doc.get("user_id"), doc.get("user_id"))
            if name == "categories" and doc.get("is_default"):
                target_id = existing.get((doc["user_id"], doc["kind"]))
                if target_id and target_id != doc["id"]:
                    cat_remap[doc["id"]] = target_id
                    continue
            if name == "measurements":
                doc["category_id"] = cat_remap.get(doc["category_id"], doc["category_id"])
            ops.append(ReplaceOne({"id": doc["id"]}, doc, upsert=True))
        print(f"{name}: {len(ops)} документов")
        if ops and not a.dry_run:
            dst[name].bulk_write(ops, ordered=False)
    print("Готово" if not a.dry_run else "Пробный запуск — ничего не записано")


if __name__ == "__main__":
    main()
