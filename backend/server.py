import asyncio
import os
import re
import logging
import uuid
from contextlib import asynccontextmanager, suppress
from datetime import datetime, timezone, date as date_type
from pathlib import Path
from typing import Optional, Literal

from dotenv import load_dotenv
from urllib.parse import quote
from fastapi import FastAPI, APIRouter, Depends, HTTPException, Query, Response
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field, field_validator, model_validator
from pymongo import ASCENDING, DESCENDING, IndexModel
from pymongo.errors import DuplicateKeyError
from starlette.middleware.cors import CORSMiddleware

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

try:
    from backend.clerk_auth import clerk_router, require_user
    from backend.calc import compute_report, duration_sec
    from backend.export import build_pdf, build_xlsx
except ModuleNotFoundError:
    from clerk_auth import clerk_router, require_user
    from calc import compute_report, duration_sec
    from export import build_pdf, build_xlsx

client = AsyncIOMotorClient(os.environ['MONGO_URL'])
db = client[os.environ['DB_NAME']]

INDEXES: dict[str, list[IndexModel]] = {
    "categories": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("user_id", ASCENDING), ("order", ASCENDING)], name="user_order"),
        IndexModel([("user_id", ASCENDING), ("kind", ASCENDING)], name="one_default_per_kind", unique=True,
                   partialFilterExpression={"is_default": True}),
    ],
    "studies": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)], name="user_created"),
    ],
    "measurements": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("study_id", ASCENDING), ("start_at", ASCENDING)], name="study_start"),
        IndexModel([("study_id", ASCENDING)], name="one_active_per_study", unique=True,
                   partialFilterExpression={"active": True}),
        IndexModel([("user_id", ASCENDING), ("category_id", ASCENDING)], name="user_category"),
    ],
}


async def ensure_indexes() -> None:
    for collection, models in INDEXES.items():
        for model in models:
            try:
                await db[collection].create_indexes([model])
            except Exception as exc:
                logging.getLogger(__name__).error("ensure_indexes(%s.%s): %s", collection, model.document["name"], exc)

@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.index_task = asyncio.create_task(ensure_indexes())
    yield
    app.state.index_task.cancel()
    with suppress(asyncio.CancelledError):
        await app.state.index_task
    client.close()


app = FastAPI(lifespan=lifespan)
api = APIRouter(prefix="/api")

Kind = Literal["main", "auxiliary", "rest", "pz", "other"]
DEFAULT_CATEGORIES = [
    ("main", "Основная работа", "#2563EB", "briefcase"),
    ("auxiliary", "Вспомогательная работа", "#10B981", "wrench"),
    ("rest", "Отдых", "#F59E0B", "coffee"),
    ("pz", "Подготовительно-заключительное время", "#8B5CF6", "clipboard-check"),
]
HEX = r"^#[0-9A-Fa-f]{6}$"


def now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def strip(v):
    return v.strip() if isinstance(v, str) else v


# ---------- Models ----------
class CategoryIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    color: str = Field(pattern=HEX)
    icon: str = Field(min_length=1, max_length=40)
    kind: Kind = "other"
    strip_text = field_validator("name", mode="before")(strip)


class StudyIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    employee_name: str = Field(min_length=1, max_length=200)
    position: str = Field(default="", max_length=200)
    department: str = Field(default="", max_length=200)
    equipment_name: str = Field(default="", max_length=200)
    trailer_name: str = Field(default="", max_length=200)
    field_number: str = Field(default="", max_length=200)
    date: date_type
    shift_minutes: int = Field(ge=1, le=1440)
    unit: str = Field(min_length=1, max_length=40)
    note: str = Field(default="", max_length=2000)
    min_measurements: int = Field(default=5, ge=1, le=1000)
    min_main_minutes: int = Field(default=30, ge=1, le=1440)
    net_minutes: int = Field(ge=1, le=1440)
    other_time_comment: str = Field(default="", max_length=1000)
    strip_text = field_validator("title", "employee_name", "position", "department", "equipment_name", "trailer_name",
                                 "field_number", "unit", "note",
                                 "other_time_comment", mode="before")(strip)

    @model_validator(mode="after")
    def check_worktime(self):
        if self.net_minutes > self.shift_minutes:
            raise ValueError("Чистое рабочее время не может превышать продолжительность смены")
        if self.net_minutes < self.shift_minutes and not self.other_time_comment:
            raise ValueError("Укажите, что входит в прочее время смены")
        if self.net_minutes == self.shift_minutes:
            self.other_time_comment = ""
        return self


class StartIn(BaseModel):
    category_id: str
    operation: str = Field(default="", max_length=200)
    unit: str = Field(default="", max_length=40)
    comment: str = Field(default="", max_length=1000)
    strip_text = field_validator("operation", "unit", "comment", mode="before")(strip)


class MeasurementUpdate(BaseModel):
    category_id: Optional[str] = None
    operation: Optional[str] = Field(default=None, max_length=200)
    unit: Optional[str] = Field(default=None, max_length=40)
    volume: Optional[float] = Field(default=None, ge=0, le=1e9)
    clear_volume: bool = False
    comment: Optional[str] = Field(default=None, max_length=1000)
    start_at: Optional[datetime] = None
    end_at: Optional[datetime] = None
    strip_text = field_validator("operation", "unit", "comment", mode="before")(strip)


# ---------- Helpers ----------
async def user_categories(uid: str) -> list:
    cats = await db.categories.find({"user_id": uid}, {"_id": 0}).sort("order", 1).to_list(500)
    if not cats:
        for i, (kind, name, color, icon) in enumerate(DEFAULT_CATEGORIES):
            doc = {"id": str(uuid.uuid4()), "user_id": uid, "name": name, "color": color, "icon": icon,
                   "kind": kind, "is_default": True, "order": i, "created_at": now_iso()}
            with suppress(DuplicateKeyError):
                await db.categories.insert_one(doc)
        cats = await db.categories.find({"user_id": uid}, {"_id": 0}).sort("order", 1).to_list(500)
    return cats


def with_worktime(s: dict) -> dict:
    for k in ("equipment_name", "trailer_name", "field_number"):
        s.setdefault(k, "")
    # Legacy studies (before net time existed): derive it from the old planned allowances, read-only.
    if "net_minutes" not in s:
        pz, rest, aux = (s.get(k, 0) for k in ("planned_pz_min", "planned_rest_min", "planned_aux_min"))
        s["net_minutes"] = max(1, s["shift_minutes"] - pz - rest - aux)
        s["other_time_comment"] = (f"Нормативные затраты: ПЗ-время {pz} мин, отдых {rest} мин, "
                                   f"вспомогательная работа {aux} мин") if pz + rest + aux else ""
    return s


async def get_study(study_id: str, uid: str) -> dict:
    s = await db.studies.find_one({"id": study_id, "user_id": uid}, {"_id": 0})
    if not s:
        raise HTTPException(404, "Исследование не найдено")
    return with_worktime(s)


async def get_measurements(study_id: str) -> list:
    ms = await db.measurements.find({"study_id": study_id}, {"_id": 0}).sort("start_at", 1).to_list(10000)
    for i, m in enumerate(ms):
        m["number"] = i + 1
        m["duration_sec"] = round(duration_sec(m), 1) if m.get("end_at") else None
    return ms


async def touch(study_id: str):
    await db.studies.update_one({"id": study_id}, {"$set": {"updated_at": now_iso()}})


async def study_summary(s: dict) -> dict:
    ms = await db.measurements.find({"study_id": s["id"]}, {"_id": 0, "start_at": 1, "end_at": 1}).to_list(10000)
    return {**s, "measurement_count": len(ms), "total_sec": round(sum(duration_sec(m) for m in ms), 1),
            "has_active": any(not m.get("end_at") for m in ms)}


async def full_study(study_id: str, uid: str) -> dict:
    s = await get_study(study_id, uid)
    ms = await get_measurements(study_id)
    cats = await user_categories(uid)
    return {"study": s, "measurements": ms, "report": compute_report(s, ms, cats),
            "server_now": now_iso()}


async def start_measurement(s: dict, body: StartIn, uid: str, at: str) -> None:
    cat = await db.categories.find_one({"id": body.category_id, "user_id": uid})
    if not cat:
        raise HTTPException(400, "Выберите тип процесса")
    doc = {"id": str(uuid.uuid4()), "study_id": s["id"], "user_id": uid, "category_id": body.category_id,
           "operation": body.operation, "unit": body.unit or s["unit"], "volume": None,
           "comment": body.comment, "start_at": at, "end_at": None, "active": True, "created_at": now_iso()}
    if await db.measurements.find_one({"study_id": s["id"], "active": True}, {"_id": 1}):
        raise HTTPException(409, "В исследовании уже идёт замер. Завершите его перед началом нового.")
    try:
        await db.measurements.insert_one(doc)
    except DuplicateKeyError:
        raise HTTPException(409, "В исследовании уже идёт замер. Завершите его перед началом нового.")


async def stop_active(study_id: str, at: str) -> Optional[dict]:
    return await db.measurements.find_one_and_update(
        {"study_id": study_id, "active": True}, {"$set": {"end_at": at, "active": False}},
        projection={"_id": 0})


def ensure_open(s: dict):
    if s["status"] == "completed":
        raise HTTPException(409, "Исследование завершено. Продолжите его, чтобы добавлять замеры.")


# ---------- Categories ----------
@api.get("/categories")
async def list_categories(user=Depends(require_user)):
    return await user_categories(user["user_id"])


@api.post("/categories")
async def create_category(body: CategoryIn, user=Depends(require_user)):
    cats = await user_categories(user["user_id"])
    doc = {"id": str(uuid.uuid4()), "user_id": user["user_id"], **body.model_dump(), "is_default": False,
           "order": max(c["order"] for c in cats) + 1, "created_at": now_iso()}
    await db.categories.insert_one(doc)
    doc.pop("_id", None)
    return doc


@api.put("/categories/{cid}")
async def update_category(cid: str, body: CategoryIn, user=Depends(require_user)):
    cat = await db.categories.find_one({"id": cid, "user_id": user["user_id"]}, {"_id": 0})
    if not cat:
        raise HTTPException(404, "Категория не найдена")
    data = body.model_dump()
    if cat["is_default"]:
        data["kind"] = cat["kind"]
    await db.categories.update_one({"id": cid}, {"$set": data})
    return {**cat, **data}


@api.delete("/categories/{cid}")
async def delete_category(cid: str, user=Depends(require_user)):
    cat = await db.categories.find_one({"id": cid, "user_id": user["user_id"]}, {"_id": 0})
    if not cat:
        raise HTTPException(404, "Категория не найдена")
    if cat["is_default"]:
        raise HTTPException(409, "Стандартную категорию удалить нельзя")
    used = await db.measurements.count_documents({"user_id": user["user_id"], "category_id": cid})
    if used:
        raise HTTPException(409, f"Категория используется в {used} замерах. Сначала измените их тип процесса.")
    await db.categories.delete_one({"id": cid})
    return {"ok": True}


# ---------- Studies ----------
@api.get("/studies")
async def list_studies(q: str = "", date: str = "", department: str = "", status: str = "",
                       user=Depends(require_user)):
    flt: dict = {"user_id": user["user_id"]}
    if q.strip():
        rx = {"$regex": re.escape(q.strip()), "$options": "i"}
        flt["$or"] = [{"employee_name": rx}, {"title": rx}, {"department": rx}, {"position": rx}]
    if department.strip():
        flt["department"] = {"$regex": re.escape(department.strip()), "$options": "i"}
    if date:
        flt["date"] = date
    if status in ("in_progress", "completed"):
        flt["status"] = status
    studies = await db.studies.find(flt, {"_id": 0}).sort("created_at", -1).to_list(1000)
    return await asyncio.gather(*(study_summary(with_worktime(s)) for s in studies))


@api.post("/studies")
async def create_study(body: StudyIn, user=Depends(require_user)):
    doc = {"id": str(uuid.uuid4()), "user_id": user["user_id"], **body.model_dump(mode="json"),
           "status": "in_progress", "created_at": now_iso(), "updated_at": now_iso(), "completed_at": None}
    await db.studies.insert_one(doc)
    doc.pop("_id", None)
    return doc


@api.get("/studies/{sid}")
async def read_study(sid: str, user=Depends(require_user)):
    return await full_study(sid, user["user_id"])


@api.put("/studies/{sid}")
async def update_study(sid: str, body: StudyIn, user=Depends(require_user)):
    await get_study(sid, user["user_id"])
    await db.studies.update_one({"id": sid}, {"$set": {**body.model_dump(mode="json"), "updated_at": now_iso()}})
    return await full_study(sid, user["user_id"])


@api.delete("/studies/{sid}")
async def delete_study(sid: str, user=Depends(require_user)):
    await get_study(sid, user["user_id"])
    await db.measurements.delete_many({"study_id": sid})
    await db.studies.delete_one({"id": sid})
    return {"ok": True}


@api.post("/studies/{sid}/copy")
async def copy_study(sid: str, user=Depends(require_user)):
    s = await get_study(sid, user["user_id"])
    new_id = str(uuid.uuid4())
    doc = {**s, "id": new_id, "title": f"{s['title']} (копия)", "status": "in_progress",
           "created_at": now_iso(), "updated_at": now_iso(), "completed_at": None}
    await db.studies.insert_one(doc)
    ms = await db.measurements.find({"study_id": sid, "active": False}, {"_id": 0}).to_list(10000)
    if ms:
        await db.measurements.insert_many([{**m, "id": str(uuid.uuid4()), "study_id": new_id} for m in ms])
    doc.pop("_id", None)
    return doc


@api.post("/studies/{sid}/complete")
async def complete_study(sid: str, user=Depends(require_user)):
    await get_study(sid, user["user_id"])
    at = now_iso()
    await stop_active(sid, at)
    await db.studies.update_one({"id": sid}, {"$set": {"status": "completed", "completed_at": at, "updated_at": at}})
    return await full_study(sid, user["user_id"])


@api.post("/studies/{sid}/reopen")
async def reopen_study(sid: str, user=Depends(require_user)):
    await get_study(sid, user["user_id"])
    await db.studies.update_one({"id": sid}, {"$set": {"status": "in_progress", "completed_at": None,
                                                       "updated_at": now_iso()}})
    return await full_study(sid, user["user_id"])


EXPORTS = {
    "pdf": (build_pdf, "application/pdf"),
    "xlsx": (build_xlsx, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
}


@api.get("/studies/{sid}/export/{fmt}")
async def export_study(sid: str, fmt: Literal["pdf", "xlsx"], tz: int = Query(0, ge=-840, le=840),
                       user=Depends(require_user)):
    d = await full_study(sid, user["user_id"])
    cats = await user_categories(user["user_id"])
    build, mime = EXPORTS[fmt]
    content = await asyncio.to_thread(build, d["study"], d["measurements"], d["report"], cats, tz)
    name = f"Хронометраж_{d['study']['employee_name']}_{d['study']['date']}.{fmt}".replace(" ", "_")
    return Response(content, media_type=mime, headers={
        "Content-Disposition": f"attachment; filename=\"report.{fmt}\"; filename*=UTF-8''{quote(name)}"})


# ---------- Measurements ----------
@api.post("/studies/{sid}/measurements/start")
async def start(sid: str, body: StartIn, user=Depends(require_user)):
    s = await get_study(sid, user["user_id"])
    ensure_open(s)
    await start_measurement(s, body, user["user_id"], now_iso())
    await touch(sid)
    return await full_study(sid, user["user_id"])


@api.post("/studies/{sid}/measurements/stop")
async def stop(sid: str, user=Depends(require_user)):
    await get_study(sid, user["user_id"])
    stopped = await stop_active(sid, now_iso())
    if not stopped:
        raise HTTPException(409, "Нет активного замера")
    await touch(sid)
    return {**await full_study(sid, user["user_id"]), "stopped_id": stopped["id"]}


@api.post("/studies/{sid}/measurements/switch")
async def switch(sid: str, body: StartIn, user=Depends(require_user)):
    s = await get_study(sid, user["user_id"])
    ensure_open(s)
    if not await db.categories.find_one({"id": body.category_id, "user_id": user["user_id"]}):
        raise HTTPException(400, "Выберите тип процесса")
    at = now_iso()
    stopped = await stop_active(sid, at)
    if not stopped:
        raise HTTPException(409, "Нет активного замера для переключения")
    await start_measurement(s, body, user["user_id"], at)
    await touch(sid)
    return {**await full_study(sid, user["user_id"]), "stopped_id": stopped["id"]}


@api.put("/measurements/{mid}")
async def update_measurement(mid: str, body: MeasurementUpdate, user=Depends(require_user)):
    m = await db.measurements.find_one({"id": mid, "user_id": user["user_id"]}, {"_id": 0})
    if not m:
        raise HTTPException(404, "Замер не найден")
    upd: dict = {}
    if body.category_id is not None:
        if not await db.categories.find_one({"id": body.category_id, "user_id": user["user_id"]}):
            raise HTTPException(400, "Тип процесса не найден")
        upd["category_id"] = body.category_id
    for f in ("operation", "comment"):
        if getattr(body, f) is not None:
            upd[f] = getattr(body, f)
    if body.unit is not None:
        if not body.unit:
            raise HTTPException(422, "Укажите единицу измерения")
        upd["unit"] = body.unit
    if body.clear_volume:
        upd["volume"] = None
    elif body.volume is not None:
        upd["volume"] = body.volume

    start_at = body.start_at.astimezone(timezone.utc).replace(microsecond=0).isoformat() if body.start_at else m["start_at"]
    end_at = m["end_at"]
    if body.end_at is not None:
        if m["active"]:
            raise HTTPException(409, "Нельзя изменить время окончания идущего замера")
        end_at = body.end_at.astimezone(timezone.utc).replace(microsecond=0).isoformat()
    if body.start_at or body.end_at:
        now = datetime.now(timezone.utc)
        if datetime.fromisoformat(start_at) > now or (end_at and datetime.fromisoformat(end_at) > now):
            raise HTTPException(422, "Время замера не может быть в будущем")
        if end_at and datetime.fromisoformat(end_at) <= datetime.fromisoformat(start_at):
            raise HTTPException(422, "Время окончания должно быть позже времени начала")
        others = await db.measurements.find({"study_id": m["study_id"], "id": {"$ne": mid}}, {"_id": 0}).to_list(10000)
        s1, e1 = datetime.fromisoformat(start_at), datetime.fromisoformat(end_at) if end_at else now
        for o in others:
            s2 = datetime.fromisoformat(o["start_at"])
            e2 = datetime.fromisoformat(o["end_at"]) if o.get("end_at") else now
            if s1 < e2 and s2 < e1:
                raise HTTPException(422, "Интервал пересекается с другим замером этого исследования")
        upd["start_at"], upd["end_at"] = start_at, end_at
    if upd:
        await db.measurements.update_one({"id": mid}, {"$set": upd})
    await touch(m["study_id"])
    return await full_study(m["study_id"], user["user_id"])


@api.delete("/measurements/{mid}")
async def delete_measurement(mid: str, user=Depends(require_user)):
    m = await db.measurements.find_one({"id": mid, "user_id": user["user_id"]}, {"_id": 0})
    if not m:
        raise HTTPException(404, "Замер не найден")
    await db.measurements.delete_one({"id": mid})
    await touch(m["study_id"])
    return await full_study(m["study_id"], user["user_id"])


app.include_router(api)
app.include_router(clerk_router)

CORS_ORIGINS = [o.strip().rstrip("/") for o in os.environ.get('CORS_ORIGINS', '*').split(',') if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_credentials=CORS_ORIGINS != ["*"],
    allow_origins=CORS_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
