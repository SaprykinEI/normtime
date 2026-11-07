from datetime import datetime, timedelta, timezone
from io import BytesIO
from pathlib import Path
from xml.sax.saxutils import escape as E

from openpyxl import Workbook
from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import KeepTogether, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

FONT_DIR = Path(__file__).parent / "fonts"
pdfmetrics.registerFont(TTFont("Sans", str(FONT_DIR / "LiberationSans-Regular.ttf")))
pdfmetrics.registerFont(TTFont("Sans-Bold", str(FONT_DIR / "LiberationSans-Bold.ttf")))
pdfmetrics.registerFontFamily("Sans", normal="Sans", bold="Sans-Bold", italic="Sans", boldItalic="Sans-Bold")

KIND_LABELS = {"main": "Основная работа", "auxiliary": "Вспомогательная работа", "rest": "Отдых",
               "pz": "Подготовительно-заключительное время", "other": "Прочее"}
STATUS = {"in_progress": "В работе", "completed": "Завершено"}
NAVY = colors.HexColor("#0F172A")
GREY = colors.HexColor("#E2E8F0")


def hms(sec):
    if sec is None:
        return "—"
    s = int(sec)
    return f"{s // 3600:02d}:{s % 3600 // 60:02d}:{s % 60:02d}"


def hm(sec):
    if sec is None:
        return "—"
    m = round(sec / 60)
    return f"{m // 60} ч {m % 60:02d} мин"


def num(x, d=2):
    if x is None:
        return "—"
    s = f"{x:,.{d}f}".replace(",", " ").replace(".", ",")
    return s.rstrip("0").rstrip(",") if "," in s else s


def pct(x):
    return "—" if x is None else f"{num(x * 100, 1)}%"


def local(iso, tz_min):
    if not iso:
        return None
    return datetime.fromisoformat(iso).astimezone(timezone(timedelta(minutes=tz_min))).replace(tzinfo=None)


def fmt_date(d):
    y, m, day = d.split("-")
    return f"{day}.{m}.{y}"


def rows_data(study, ms, cats, tz_min):
    cat_map = {c["id"]: c for c in cats}
    out = []
    for m in ms:
        cat = cat_map.get(m["category_id"], {})
        dur = m.get("duration_sec")
        prod = (m["volume"] / (dur / 3600) if cat.get("kind") == "main" and m.get("volume") is not None and dur else None)
        out.append({"n": m["number"], "cat": cat.get("name", "Удалённая категория"), "op": m.get("operation") or "",
                    "start": local(m["start_at"], tz_min), "end": local(m.get("end_at"), tz_min), "dur": dur,
                    "vol": m.get("volume"), "unit": m.get("unit", ""), "prod": prod, "comment": m.get("comment") or ""})
    return out


# ---------- PDF ----------
def _styles():
    base = dict(fontName="Sans", fontSize=9, leading=12, textColor=NAVY)
    return {
        "h1": ParagraphStyle("h1", **{**base, "fontName": "Sans-Bold", "fontSize": 18, "leading": 22}),
        "h2": ParagraphStyle("h2", **{**base, "fontName": "Sans-Bold", "fontSize": 12, "leading": 16, "spaceBefore": 10, "spaceAfter": 5}),
        "p": ParagraphStyle("p", **base),
        "small": ParagraphStyle("small", **{**base, "fontSize": 8, "leading": 10, "textColor": colors.HexColor("#475569")}),
        "cell": ParagraphStyle("cell", **{**base, "fontSize": 8, "leading": 10}),
        "big": ParagraphStyle("big", **{**base, "fontName": "Sans-Bold", "fontSize": 16, "leading": 20}),
    }


def _table(data, widths, header=True, zebra=True):
    t = Table(data, colWidths=widths, repeatRows=1 if header else 0)
    st = [("FONTNAME", (0, 0), (-1, -1), "Sans"), ("FONTSIZE", (0, 0), (-1, -1), 8),
          ("VALIGN", (0, 0), (-1, -1), "TOP"), ("GRID", (0, 0), (-1, -1), 0.4, GREY),
          ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 3)]
    if header:
        st += [("BACKGROUND", (0, 0), (-1, 0), NAVY), ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
               ("FONTNAME", (0, 0), (-1, 0), "Sans-Bold")]
    if zebra:
        st += [("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")])]
    t.setStyle(TableStyle(st))
    return t


def build_pdf(study, ms, report, cats, tz_min):
    S = _styles()
    r = report
    u = E(r["unit"])
    buf = BytesIO()
    page = landscape(A4)
    gen = datetime.now(timezone(timedelta(minutes=tz_min))).strftime("%d.%m.%Y %H:%M")

    def footer(canvas, doc):
        canvas.saveState()
        canvas.setFont("Sans", 7)
        canvas.setFillColor(colors.HexColor("#64748B"))
        canvas.drawString(15 * mm, 8 * mm, f"НормаСмена · {study['title']} · сформировано {gen}")
        canvas.drawRightString(page[0] - 15 * mm, 8 * mm, f"Стр. {doc.page}")
        canvas.restoreState()

    doc = SimpleDocTemplate(buf, pagesize=page, leftMargin=15 * mm, rightMargin=15 * mm,
                            topMargin=12 * mm, bottomMargin=14 * mm, title=f"Отчёт — {study['title']}")
    W = page[0] - 30 * mm
    P = lambda t, s="cell": Paragraph(str(t), S[s])  # noqa: E731
    el = [Paragraph("Отчёт о хронометраже и расчёте нормы выработки", S["h1"]), Spacer(1, 2 * mm),
          Paragraph(E(study["title"]), S["p"]), Spacer(1, 4 * mm)]

    info = [["Сотрудник", study["employee_name"], "Дата замеров", fmt_date(study["date"])],
            ["Должность", study.get("position") or "—", "Продолжительность смены", hm(r["shift_sec"])],
            ["Подразделение", study.get("department") or "—", "Единица измерения", u],
            ["Техника", study.get("equipment_name") or "—", "Прицепное устройство", study.get("trailer_name") or "—"],
            ["Участок / поле", study.get("field_number") or "—", "", ""],
            ["Статус", STATUS.get(study["status"], study["status"]), "Замеров / общее время", f"{r['finished_count']} / {hms(r['total_sec'])}"]]
    t = Table(info, colWidths=[W * 0.15, W * 0.35, W * 0.2, W * 0.3])
    t.setStyle(TableStyle([("FONTNAME", (0, 0), (-1, -1), "Sans"), ("FONTSIZE", (0, 0), (-1, -1), 9),
                           ("FONTNAME", (0, 0), (0, -1), "Sans-Bold"), ("FONTNAME", (2, 0), (2, -1), "Sans-Bold"),
                           ("LINEBELOW", (0, 0), (-1, -1), 0.4, GREY), ("TOPPADDING", (0, 0), (-1, -1), 4)]))
    el.append(t)
    if study.get("note"):
        el += [Spacer(1, 2 * mm), P(f"<b>Примечание:</b> {E(study['note'])}", "p")]

    if r["warnings"]:
        el.append(Paragraph("Замечания к достоверности", S["h2"]))
        for w in r["warnings"]:
            el.append(P(("Внимание: " if w["level"] == "warning" else "• ") + E(w["text"]), "p"))
    else:
        el += [Spacer(1, 3 * mm), P("Данных достаточно для прогноза по заданным критериям достоверности.", "p")]

    v1, v2 = r["variant1"], r["variant2"]
    wt = r["worktime"]
    prod = f"{num(r['main']['productivity'])} {u}/ч"
    el.append(Paragraph("Рабочее время смены", S["h2"]))
    data = [["Показатель", "Значение"],
            ["Продолжительность смены", hm(wt["shift_sec"])],
            ["Чистое рабочее время, принятое для расчёта нормы", f"{hm(wt['net_sec'])} ({pct(wt['net_share'])} смены)"],
            ["Прочее время смены", hm(wt["other_sec"])],
            ["Что входит в прочее время", P(E(wt["comment"]) or "—")],
            ["Фактическая производительность в час", P(prod)],
            ["Норма выработки за смену (производительность × чистое время)", P(f"<b>{num(v1['norm'], 1)} {u}</b>")]]
    el.append(KeepTogether(_table(data, [W * 0.45, W * 0.55], zebra=False)))

    el.append(Paragraph("Расчёт нормы выработки за смену", S["h2"]))
    left = [[P("<b>Вариант 1. По чистому времени основной работы</b>", "p")],
            [P(f"Чистое рабочее время {hm(wt['net_sec'])} полностью принимается как время основной работы (смена {hm(wt['shift_sec'])} для умножения не используется)")],
            [P(f"Норма = {prod} × {hm(v1['main_sec'])}")],
            [P(f"{num(v1['norm'], 1)} {u}", "big")]]
    right = [[P("<b>Вариант 2. По фактической структуре смены</b>", "p")],
             [P(f"Доля основной работы в замерах {pct(v2['main_share'])} × чистое время {hm(wt['net_sec'])} = {hm(v2['main_sec'])} основной работы")],
             [P(f"Норма = {prod} × {hm(v2['main_sec'])}")],
             [P(f"{num(v2['norm'], 1)} {u}", "big")]]
    box = lambda d, c: Table(d, colWidths=[W / 2 - 4 * mm], style=TableStyle([  # noqa: E731
        ("BOX", (0, 0), (-1, -1), 1.2, colors.HexColor(c)), ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("LEFTPADDING", (0, 0), (-1, -1), 6)]))
    el.append(Table([[box(left, "#2563EB"), box(right, "#10B981")]], colWidths=[W / 2, W / 2],
                    style=TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 0)])))
    m = r["main"]
    basis = (f"Основание: производительность {prod} рассчитана по {m['count']} замерам основной работы "
             f"(№ {', '.join(map(str, m['numbers'])) or '—'}) общей длительностью {hms(m['seconds'])}, объём {num(m['volume'], 3)} {u}; "
             f"время на единицу: {num(m['sec_per_unit'], 1)} с; коэффициент вариации: {pct(m['cv_percent'] / 100) if m['cv_percent'] is not None else '—'}. "
             "Время отдыха, вспомогательной работы, ПЗ и прочих процессов в производительность не включается.")
    if v1["norm"] is not None and v2["norm"] is not None:
        basis += f" Разница вариантов (Вариант 1 − Вариант 2): {num(v1['norm'] - v2['norm'], 1)} {u}"
    el += [Spacer(1, 2 * mm), P(basis, "small")]

    el.append(Paragraph("Структура времени по замерам", S["h2"]))
    data = [["Тип процесса", "Время в замерах", "Доля", "Прогноз в чистом времени"]]
    for s in v2["structure"]:
        if s["observed_sec"] or s["kind"] != "other":
            data.append([KIND_LABELS[s["kind"]], hms(s["observed_sec"]), pct(s["share"]), hm(s["net_sec"])])
    el.append(KeepTogether(_table(data, [W * 0.4, W * 0.2, W * 0.15, W * 0.25])))

    el.append(Paragraph("Расчёт по операциям основной работы", S["h2"]))
    data = [["Операция", "Замеры №", "Время", "Объём", "Произв./ч", "Время на ед., с", "Норма В1", "Норма В2"]]
    for o in r["operations"]:
        data.append([P(E(o["operation"])), P(", ".join(map(str, o["numbers"]))), hms(o["seconds"]),
                     f"{num(o['volume'], 3)} {o['unit']}", num(o["productivity"]), num(o["sec_per_unit"], 1),
                     num(o["norm_v1"], 1), num(o["norm_v2"], 1)])
    if not r["operations"]:
        data.append(["Нет данных", "", "", "", "", "", "", ""])
    el.append(_table(data, [W * f for f in (0.26, 0.14, 0.09, 0.12, 0.1, 0.11, 0.09, 0.09)]))

    el.append(Paragraph("Замеры", S["h2"]))
    data = [["№", "Тип процесса", "Операция", "Начало", "Окончание", "Длит.", "Объём", "Ед.", "Произв./ч", "Комментарий"]]
    for x in rows_data(study, ms, cats, tz_min):
        data.append([x["n"], P(E(x["cat"])), P(E(x["op"]) or "—"), x["start"].strftime("%H:%M:%S"),
                     x["end"].strftime("%H:%M:%S") if x["end"] else "идёт", hms(x["dur"]),
                     num(x["vol"], 3), x["unit"], num(x["prod"]), P(E(x["comment"]) or "—")])
    el.append(_table(data, [W * f for f in (0.04, 0.2, 0.17, 0.075, 0.075, 0.075, 0.075, 0.06, 0.08, 0.15)]))

    sign = [["Нормировщик", "_______________ / _______________", "Дата ___________"],
            ["Руководитель подразделения", "_______________ / _______________", "Дата ___________"],
            ["С результатами ознакомлен(а)", f"_______________ / {study['employee_name']}", "Дата ___________"]]
    st = Table(sign, colWidths=[W * 0.3, W * 0.45, W * 0.25], style=TableStyle([
        ("FONTNAME", (0, 0), (-1, -1), "Sans"), ("FONTSIZE", (0, 0), (-1, -1), 9), ("TOPPADDING", (0, 0), (-1, -1), 10)]))
    el.append(KeepTogether([Paragraph("Согласование", S["h2"]), st]))
    doc.build(el, onFirstPage=footer, onLaterPages=footer)
    return buf.getvalue()


# ---------- Excel ----------
HEAD_FILL = PatternFill("solid", fgColor="0F172A")
HEAD_FONT = Font(bold=True, color="FFFFFF")
THIN = Border(*(Side(style="thin", color="E2E8F0"),) * 4)
DUR = "[h]:mm:ss"


def _sheet(wb, title, headers, rows, widths, formats=None, first=False):
    ws = wb.active if first else wb.create_sheet()
    ws.title = title
    ws.append(headers)
    for c in ws[1]:
        c.fill, c.font, c.alignment = HEAD_FILL, HEAD_FONT, Alignment(wrap_text=True, vertical="center")
    for row in rows:
        ws.append([ILLEGAL_CHARACTERS_RE.sub("", v) if isinstance(v, str) else v for v in row])
    for i, w in enumerate(widths, 1):
        ws.column_dimensions[get_column_letter(i)].width = w
    for row in ws.iter_rows(min_row=2):
        for c in row:
            c.border = THIN
            if formats and c.column in formats:
                c.number_format = formats[c.column]
    ws.freeze_panes = "A2"
    return ws


def _d(sec):
    return None if sec is None else round(sec) / 86400


def build_xlsx(study, ms, report, cats, tz_min):
    r, u = report, report["unit"]
    v1, v2, m = r["variant1"], r["variant2"], r["main"]
    wt = r["worktime"]
    wb = Workbook()
    summary = [
        ["Исследование", study["title"]], ["Сотрудник", study["employee_name"]],
        ["Должность", study.get("position") or ""], ["Подразделение", study.get("department") or ""],
        ["Наименование техники", study.get("equipment_name") or ""],
        ["Наименование прицепного устройства", study.get("trailer_name") or ""],
        ["Номер участка или поля", study.get("field_number") or ""],
        ["Дата замеров", fmt_date(study["date"])], ["Статус", STATUS.get(study["status"], "")],
        ["Единица измерения", u], ["Примечание", study.get("note") or ""], [],
        ["РАБОЧЕЕ ВРЕМЯ СМЕНЫ"],
        ["Продолжительность смены", _d(wt["shift_sec"])],
        ["Чистое рабочее время (база расчёта нормы)", _d(wt["net_sec"])],
        ["Прочее время смены", _d(wt["other_sec"])],
        ["Доля чистого рабочего времени", wt["net_share"]],
        ["Что входит в прочее время", wt["comment"] or "—"], [],
        ["Количество завершённых замеров", r["finished_count"]], ["Общее время замеров", _d(r["total_sec"])],
        ["Время основной работы (с объёмом)", _d(m["seconds"])], ["Выполненный объём", m["volume"]],
        [f"Фактическая производительность, {u}/ч", m["productivity"]], ["Время на единицу, с", m["sec_per_unit"]],
        ["Коэффициент вариации, %", m["cv_percent"]], [],
        ["ВАРИАНТ 1. По чистому времени основной работы"],
        ["Время основной работы в смене", _d(v1["main_sec"])], [f"Норма выработки за смену, {u}", v1["norm"]], [],
        ["ВАРИАНТ 2. По фактической структуре смены"],
        ["Доля основной работы", v2["main_share"]], ["Время основной работы в смене", _d(v2["main_sec"])],
        [f"Норма выработки за смену, {u}", v2["norm"]], [],
        ["Замечания к достоверности"],
    ]
    summary += [[w["text"]] for w in r["warnings"]] or [["Данных достаточно"]]
    ws = _sheet(wb, "Сводка", ["Показатель", "Значение"], summary, [48, 60], first=True)
    dur_labels = {"Продолжительность смены", "Общее время замеров", "Время основной работы (с объёмом)",
                  "Чистое рабочее время (база расчёта нормы)", "Прочее время смены",
                  "Время основной работы в смене"}
    for row in ws.iter_rows(min_row=2):
        label = row[0].value or ""
        if label in dur_labels:
            row[1].number_format = DUR
        elif label in ("Доля основной работы", "Доля чистого рабочего времени"):
            row[1].number_format = "0.0%"
        elif isinstance(row[1].value, float):
            row[1].number_format = "#,##0.00"
        if label.startswith("ВАРИАНТ") or label in ("Замечания к достоверности", "РАБОЧЕЕ ВРЕМЯ СМЕНЫ"):
            row[0].font = Font(bold=True)
        row[1].alignment = Alignment(horizontal="left", wrap_text=True)
        row[0].alignment = Alignment(wrap_text=True)

    rows = [[x["n"], x["cat"], x["op"], x["start"], x["end"], _d(x["dur"]), x["vol"], x["unit"], x["prod"], x["comment"]]
            for x in rows_data(study, ms, cats, tz_min)]
    _sheet(wb, "Замеры", ["№", "Тип процесса", "Операция", "Начало", "Окончание", "Длительность", "Объём", "Ед. изм.",
                          "Производительность/ч", "Комментарий"], rows, [6, 30, 30, 20, 20, 14, 12, 10, 18, 40],
           {4: "dd.mm.yyyy hh:mm:ss", 5: "dd.mm.yyyy hh:mm:ss", 6: DUR, 7: "#,##0.###", 9: "#,##0.00"})

    rows = [[o["operation"], ", ".join(map(str, o["numbers"])), _d(o["seconds"]), o["volume"], o["unit"],
             o["productivity"], o["sec_per_unit"], o["norm_v1"], o["norm_v2"]] for o in r["operations"]]
    _sheet(wb, "Операции", ["Операция", "Замеры №", "Время", "Объём", "Ед. изм.", "Производительность/ч",
                            "Время на ед., с", "Норма В1", "Норма В2"], rows, [34, 16, 12, 12, 10, 18, 14, 12, 12],
           {3: DUR, 4: "#,##0.###", 6: "#,##0.00", 7: "#,##0.0", 8: "#,##0.0", 9: "#,##0.0"})

    rows = [[KIND_LABELS[s["kind"]], _d(s["observed_sec"]), s["share"], _d(s["net_sec"])] for s in v2["structure"]]
    _sheet(wb, "Структура смены", ["Тип процесса", "Время в замерах", "Доля", "Прогноз в чистом времени"], rows,
           [40, 16, 10, 16], {2: DUR, 3: "0.0%", 4: DUR})

    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()
