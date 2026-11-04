from datetime import datetime
from statistics import mean, pstdev

KINDS = ["main", "auxiliary", "rest", "pz", "other"]


def _dt(s: str) -> datetime:
    return datetime.fromisoformat(s)


def duration_sec(m: dict) -> float:
    if not m.get("end_at"):
        return 0.0
    return max(0.0, (_dt(m["end_at"]) - _dt(m["start_at"])).total_seconds())


def _r(x, n=2):
    return None if x is None else round(x, n)


def compute_report(study: dict, measurements: list, categories: list) -> dict:
    cat_map = {c["id"]: c for c in categories}
    shift_sec = study["shift_minutes"] * 60
    unit = study["unit"]
    finished = [m for m in measurements if m.get("end_at")]
    active = next((m for m in measurements if not m.get("end_at")), None)

    by_kind = {k: 0.0 for k in KINDS}
    by_cat: dict = {}
    for m in finished:
        cat = cat_map.get(m["category_id"], {})
        kind = cat.get("kind", "other")
        d = duration_sec(m)
        by_kind[kind] += d
        entry = by_cat.setdefault(m["category_id"], {
            "category_id": m["category_id"], "name": cat.get("name", "Удалённая категория"),
            "color": cat.get("color", "#64748B"), "kind": kind, "seconds": 0.0, "count": 0})
        entry["seconds"] += d
        entry["count"] += 1
    total = sum(by_kind.values())

    main_all = [m for m in finished if cat_map.get(m["category_id"], {}).get("kind") == "main"]
    main_no_volume = [m for m in main_all if m.get("volume") is None]
    main_valid = [m for m in main_all if m.get("volume") is not None and duration_sec(m) > 0]
    main_unit = [m for m in main_valid if m.get("unit") == unit]
    other_unit = [m for m in main_valid if m.get("unit") != unit]

    main_unit_sec = sum(duration_sec(m) for m in main_unit)
    main_unit_vol = sum(m["volume"] for m in main_unit)
    productivity = main_unit_vol / (main_unit_sec / 3600) if main_unit_sec > 0 else None
    sec_per_unit = main_unit_sec / main_unit_vol if main_unit_vol > 0 else None

    rates = [m["volume"] / (duration_sec(m) / 3600) for m in main_unit]
    cv = (pstdev(rates) / mean(rates) * 100) if len(rates) >= 2 and mean(rates) > 0 else None
    stability = (max(rates) / min(rates)) if len(rates) >= 2 and min(rates) > 0 else None

    planned_non_main = (study.get("planned_pz_min", 0) + study.get("planned_rest_min", 0)
                        + study.get("planned_aux_min", 0)) * 60
    v1_main_sec = max(0.0, shift_sec - planned_non_main)
    v2_share = by_kind["main"] / total if total > 0 else None
    v2_main_sec = shift_sec * v2_share if v2_share is not None else None

    def norm(prod, sec):
        return prod * sec / 3600 if prod is not None and sec is not None else None

    ops: dict = {}
    for m in main_valid:
        key = (m.get("operation") or "Без названия", m.get("unit") or unit)
        o = ops.setdefault(key, {"operation": key[0], "unit": key[1], "seconds": 0.0, "volume": 0.0,
                                 "count": 0, "numbers": []})
        o["seconds"] += duration_sec(m)
        o["volume"] += m["volume"]
        o["count"] += 1
        o["numbers"].append(m["number"])
    operations = []
    for o in ops.values():
        prod = o["volume"] / (o["seconds"] / 3600) if o["seconds"] > 0 else None
        operations.append({
            **o, "seconds": _r(o["seconds"], 1), "volume": _r(o["volume"], 3),
            "productivity": _r(prod, 3),
            "sec_per_unit": _r(o["seconds"] / o["volume"], 2) if o["volume"] > 0 else None,
            "norm_v1": _r(norm(prod, v1_main_sec), 2),
            "norm_v2": _r(norm(prod, v2_main_sec), 2),
        })
    operations.sort(key=lambda x: -x["seconds"])

    structure = [{
        "kind": k, "observed_sec": _r(by_kind[k], 1),
        "share": _r(by_kind[k] / total, 4) if total > 0 else None,
        "shift_sec": _r(shift_sec * by_kind[k] / total, 1) if total > 0 else None,
    } for k in KINDS]

    warnings = []
    min_n, min_min = study.get("min_measurements", 5), study.get("min_main_minutes", 30)
    if len(main_unit) < min_n:
        warnings.append({"level": "warning", "code": "few_measurements",
                         "text": f"Замеров основной работы с объёмом: {len(main_unit)} из минимально необходимых {min_n}. Прогноз недостаточно достоверен."})
    if main_unit_sec < min_min * 60:
        warnings.append({"level": "warning", "code": "short_main_time",
                         "text": f"Время основной работы в замерах: {round(main_unit_sec / 60, 1)} мин из минимально необходимых {min_min} мин."})
    if main_no_volume:
        warnings.append({"level": "info", "code": "no_volume",
                         "text": "Не указан объём для замеров № " + ", ".join(str(m["number"]) for m in main_no_volume) + " — они не участвуют в расчёте производительности."})
    if other_unit:
        warnings.append({"level": "info", "code": "other_unit",
                         "text": f"Замеры № {', '.join(str(m['number']) for m in other_unit)} имеют единицу измерения, отличную от «{unit}», и учитываются только в расчёте по операциям."})
    if active:
        warnings.append({"level": "info", "code": "active",
                         "text": f"Замер № {active['number']} ещё идёт — он будет учтён после завершения."})
    if cv is not None and cv > 20:
        warnings.append({"level": "warning", "code": "unstable",
                         "text": f"Высокий разброс производительности между замерами (коэффициент вариации {round(cv, 1)}%). Рекомендуется провести дополнительные замеры."})
    if planned_non_main >= shift_sec:
        warnings.append({"level": "warning", "code": "planned_too_big",
                         "text": "Нормативные затраты на вспомогательную работу, отдых и ПЗ-время не меньше продолжительности смены."})

    return {
        "shift_sec": shift_sec,
        "unit": unit,
        "total_sec": _r(total, 1),
        "finished_count": len(finished),
        "by_kind": {k: _r(v, 1) for k, v in by_kind.items()},
        "by_category": [{**c, "seconds": _r(c["seconds"], 1),
                         "share": _r(c["seconds"] / total, 4) if total > 0 else None} for c in by_cat.values()],
        "main": {
            "count": len(main_unit), "seconds": _r(main_unit_sec, 1), "volume": _r(main_unit_vol, 3),
            "productivity": _r(productivity, 3), "sec_per_unit": _r(sec_per_unit, 2),
            "cv_percent": _r(cv, 1), "stability": _r(stability, 2),
            "numbers": [m["number"] for m in main_unit],
        },
        "variant1": {
            "planned_pz_min": study.get("planned_pz_min", 0),
            "planned_rest_min": study.get("planned_rest_min", 0),
            "planned_aux_min": study.get("planned_aux_min", 0),
            "main_sec": _r(v1_main_sec, 1), "norm": _r(norm(productivity, v1_main_sec), 2),
        },
        "variant2": {"main_share": _r(v2_share, 4), "main_sec": _r(v2_main_sec, 1),
                     "norm": _r(norm(productivity, v2_main_sec), 2), "structure": structure},
        "operations": operations,
        "reliable": not any(w["level"] == "warning" for w in warnings),
        "warnings": warnings,
    }
