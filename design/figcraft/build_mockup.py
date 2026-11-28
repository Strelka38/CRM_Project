#!/usr/bin/env python3
"""FigCraft mockup of the real BaikalStageGroup CRM screens.

Visual tokens only. Navigation, calendar and page structure follow the app.
"""

import json
from pathlib import Path

ROOT = Path("/Users/rite_nuto/CRM_Project/design/figcraft")
FONT = ROOT / "fonts" / "GolosText-variable.ttf"

SHM, DK, NE, NIV = "#c4881c", "#0088c2", "#7d5bb5", "#2a8f86"
RENT, TASK, OFF = "#c9a882", "#8d939c", "#b2222e"
INK_ON = "#0b0c0e"
W, H = 1440, 900


class Doc:
    def __init__(self):
        self.cmds = []
        self.i = 0

    def name(self, hint):
        self.i += 1
        safe = "".join(ch if ch.isalnum() else "_" for ch in hint)[:20]
        return f"{safe}_{self.i}"

    def add(self, command, params, as_name=None):
        step = {"command": command, "params": params}
        if as_name:
            step["as"] = as_name
        self.cmds.append(step)
        return {"$ref": as_name} if as_name else None


d = Doc()


def V(name):
    return {"$var": f"Цвет/{name}"}


def frame(parent, label, *, w=None, h=None, x=None, y=None, fill="none", direction="vertical", gap=0, pad=0, radius=0, clip=False, stroke=None, sizing=None, cross=None, main=None, absolute=False):
    props = {
        "layout": direction,
        "gap": gap,
        "padding": pad,
        "cornerRadius": radius,
        "clip": clip,
        "fill": fill,
    }
    if stroke is not None:
        props["stroke"] = stroke
        props["strokeWeight"] = 1
        props["strokeAlign"] = "inside"
    if sizing:
        props["sizingH"], props["sizingV"] = sizing
    if cross:
        props["crossAlign"] = cross
    if main:
        props["mainAlign"] = main
    if absolute:
        props["absolute"] = True
    params = {"type": "frame", "name": label, "props": props}
    if parent is not None:
        params["parent"] = parent
    if w is not None:
        params["width"] = w
    if h is not None:
        params["height"] = h
    if x is not None:
        params["x"] = x
    if y is not None:
        params["y"] = y
    key = d.name(label)
    d.add("node.create", params, key)
    return {"$ref": key}


def free(parent, label, *, w, h, x=None, y=None, fill="none", radius=0, clip=False, stroke=None):
    props = {"fill": fill, "cornerRadius": radius, "clip": clip}
    if stroke is not None:
        props["stroke"] = stroke
        props["strokeWeight"] = 1
        props["strokeAlign"] = "inside"
    params = {"type": "frame", "name": label, "width": w, "height": h, "props": props}
    if parent is not None:
        params["parent"] = parent
    if x is not None:
        params["x"] = x
    if y is not None:
        params["y"] = y
    key = d.name(label)
    d.add("node.create", params, key)
    return {"$ref": key}


def text(parent, value, *, size=14, style="Regular", color=None, align=None, tracking=None, case=None, tnum=False, sizing=None, wrap=False, x=None, y=None, name="t"):
    props = {
        "fontFamily": "Golos Text",
        "fontStyle": style,
        "fontSize": size,
        "fill": V("ink") if color is None else color,
        "lineHeight": "140%" if wrap else "130%",
    }
    if align:
        props["textAlign"] = align
    if tracking is not None:
        props["letterSpacing"] = tracking
    if case:
        props["textCase"] = case
    if tnum:
        props["features"] = {"tnum": True}
    if wrap:
        props["sizingH"] = "fill"
        props["sizingV"] = "hug"
        props["textAutoResize"] = "height"
    elif sizing:
        props["sizingH"], props["sizingV"] = sizing
    else:
        props["sizingH"] = "hug"
        props["sizingV"] = "hug"
    params = {"type": "text", "parent": parent, "name": name, "text": value, "props": props}
    if x is not None:
        params["x"] = x
    if y is not None:
        params["y"] = y
    key = d.name(name)
    d.add("node.create", params, key)
    return {"$ref": key}


def dot(parent, color, size=6):
    key = d.name("dot")
    d.add("node.create", {
        "type": "ellipse", "parent": parent, "name": "dot",
        "width": size, "height": size,
        "props": {"fill": color, "sizingH": "fixed", "sizingV": "fixed"},
    }, key)


def button(parent, label, kind="primary"):
    primary = kind == "primary"
    box = frame(parent, label, direction="horizontal", pad=[6, 12], radius=8, fill=V("accent") if primary else "none", stroke=None if primary else V("line"), sizing=("hug", "hug"), cross="center")
    text(box, label, size=13, style="Medium", color="#ffffff" if primary else V("ink"))
    return box


def chip(parent, label, *, color=None, active=True, outline=False):
    box = frame(
        parent, label, direction="horizontal", gap=6, pad=[3, 8], radius=6,
        fill="none" if outline else (V("selected") if active else V("panel")),
        stroke=color if outline else None,
        sizing=("hug", "hug"), cross="center",
    )
    if color and not outline:
        dot(box, color, 6)
    text(box, label, size=12, style="Medium", color=color if outline else (V("ink") if active else V("muted")))
    return box


def topnav(root, section):
    bar = frame(root, "topnav", h=48, fill=V("elevated"), direction="horizontal", gap=2, pad=[0, 12], sizing=("fill", "fixed"), cross="center", stroke=V("line"))
    brand = frame(bar, "brand", direction="horizontal", gap=8, pad=[0, 8, 0, 0], sizing=("hug", "hug"), cross="center")
    mark = frame(brand, "mark", w=28, h=28, radius=8, fill=V("accent"), direction="horizontal", sizing=("fixed", "fixed"), main="center", cross="center")
    text(mark, "Б", size=14, style="SemiBold", color="#ffffff")
    names = frame(brand, "names", direction="vertical", gap=0, sizing=("hug", "hug"))
    text(names, "BaikalStageGroup", size=13, style="Medium")
    text(names, "CRM", size=10, style="Medium", color=V("muted"), tracking=1.4, case="upper")
    for label, key, caret in (
        ("Календарь", "cal", False),
        ("Учёт", "acc", True),
        ("Склад", "wh", True),
        ("База данных", "db", True),
        ("Настройки", "set", True),
    ):
        on = key == section
        item = frame(bar, label, direction="horizontal", gap=4, pad=[6, 10], radius=6, fill=V("selected") if on else "none", sizing=("hug", "hug"), cross="center")
        text(item, label, size=13, style="Medium" if on else "Regular", color=V("ink") if on else V("muted"))
        if caret:
            text(item, "▾", size=10, color=V("muted"))
    frame(bar, "sp", fill="none", h=8, sizing=("fill", "fixed"))
    tools = frame(bar, "tools", direction="horizontal", gap=14, sizing=("hug", "hug"), cross="center")
    text(tools, "Табель", size=13, color=V("muted"))
    text(tools, "Продюсер", size=13, color=V("muted"))
    text(tools, "Выйти", size=13, color=V("muted"))


def screen(title, x, y, section):
    key = d.name("caption")
    d.add("node.create", {
        "type": "text", "name": "caption", "x": x, "y": y - 26,
        "text": title.split(" ", 1)[-1],
        "props": {"fontFamily": "Golos Text", "fontStyle": "Medium", "fontSize": 13, "fill": "#8a8f98"},
    }, key)
    root = frame(None, title, w=W, h=H, x=x, y=y, fill=V("bg"), direction="vertical", radius=12, clip=True, stroke=V("line"))
    topnav(root, section)
    return frame(root, "main", fill=V("bg"), direction="vertical", sizing=("fill", "fill"), clip=True)


def head(parent, title, subtitle, actions=()):
    row = frame(parent, "head", direction="horizontal", pad=[16, 20, 8, 20], sizing=("fill", "hug"), cross="center")
    copy = frame(row, "copy", direction="vertical", gap=3, sizing=("fill", "hug"))
    text(copy, title, size=26, style="Medium")
    if subtitle:
        text(copy, subtitle, size=13, color=V("muted"), wrap=True)
    if actions:
        acts = frame(row, "acts", direction="horizontal", gap=8, sizing=("hug", "hug"), cross="center")
        for label, kind in actions:
            button(acts, label, kind)
    return row


def search(parent, placeholder):
    box = frame(parent, "search", h=32, direction="horizontal", pad=[0, 10], radius=8, fill=V("panel"), stroke=V("line"), sizing=("fill", "fixed"), cross="center")
    text(box, placeholder, size=13, color=V("muted"))
    return box


def table(parent, columns, rows):
    """columns: (label, width or None). rows: list of list of strings."""
    wrap = frame(parent, "table", direction="vertical", radius=8, clip=True, stroke=V("line"), fill=V("elevated"), sizing=("fill", "hug"))
    header = frame(wrap, "thead", h=32, direction="horizontal", gap=8, pad=[0, 12], fill=V("mutedSurface"), sizing=("fill", "fixed"), cross="center")
    for label, width in columns:
        cell = frame(header, label, w=width, direction="horizontal", sizing=("fill", "hug") if width is None else ("fixed", "hug"))
        text(cell, label, size=11, style="Medium", color=V("muted"), case="upper", tracking=0.4)
    for row in rows:
        line = frame(wrap, row[0][:18], h=40, direction="horizontal", gap=8, pad=[0, 12], sizing=("fill", "fixed"), cross="center", stroke=V("line"))
        for i, (value, (_, width)) in enumerate(zip(row, columns)):
            cell = frame(line, f"c{i}", w=width, direction="horizontal", sizing=("fill", "hug") if width is None else ("fixed", "hug"))
            text(cell, value, size=13, style="Medium" if i == 0 else "Regular", tnum=any(ch.isdigit() for ch in value))
    return wrap


def form_fields(parent, fields):
    stack = frame(parent, "fields", direction="vertical", gap=10, pad=[8, 20, 20, 20], sizing=("fill", "hug"))
    for label, value in fields:
        block = frame(stack, label, direction="vertical", gap=4, sizing=("fill", "hug"))
        text(block, label, size=11, style="Medium", color=V("muted"), case="upper", tracking=0.4)
        box = frame(block, "value", h=36, direction="horizontal", pad=[0, 10], radius=8, fill=V("panel"), stroke=V("line"), sizing=("fill", "fixed"), cross="center")
        text(box, value, size=14)


def list_page(title, x, y, section, heading, subtitle, actions, columns, rows, search_label):
    main = screen(title, x, y, section)
    head(main, heading, subtitle, actions)
    tools = frame(main, "tools", direction="horizontal", gap=8, pad=[0, 20, 8, 20], sizing=("fill", "hug"), cross="center")
    search(frame(tools, "sbox", w=320, direction="vertical", sizing=("fixed", "hug")), search_label)
    body = frame(main, "body", direction="vertical", pad=[0, 20, 16, 20], sizing=("fill", "fill"))
    table(body, columns, rows)


def form_page(title, x, y, section, heading, lede, fields):
    main = screen(title, x, y, section)
    wrap = frame(main, "wrap", direction="vertical", pad=[8, 360, 20, 360], sizing=("fill", "hug"))
    text(wrap, heading, size=26, style="Medium")
    text(wrap, lede, size=13, color=V("muted"), wrap=True)
    form_fields(wrap, fields)
    return wrap


def tokens():
    d.add("text.loadFont", {"path": str(FONT)})
    d.add("page.rename", {"name": "Макет"})
    d.add("page.setBackground", {"color": "#101114"})
    d.add("variable.createCollection", {"name": "Цвет"})
    for name, value in {
        "bg": "#0b0c0e", "elevated": "#121314", "panel": "#161719", "mutedSurface": "#1c1d20",
        "ink": "#f4f5f6", "muted": "#8a8f98", "line": "#26272b", "accent": "#009ee3",
        "selected": "#102833", "success": "#4cb782", "warning": "#e2b203", "warningBg": "#2a230f",
        "danger": "#eb5757",
    }.items():
        d.add("variable.create", {"collection": "Цвет", "name": name, "type": "color", "value": value})


def calendar(x, y):
    main = screen("01 Календарь", x, y, "cal")
    header = frame(main, "cal-head", direction="horizontal", pad=[10, 16, 4, 16], sizing=("fill", "hug"), cross="center")
    title = frame(header, "month", direction="horizontal", gap=8, sizing=("hug", "hug"), cross="center")
    text(title, "ноябрь", size=26, style="Medium")
    text(title, "2026 г.", size=26, style="Regular", color=V("muted"), tnum=True)
    frame(header, "sp", fill="none", h=8, sizing=("fill", "fixed"))
    nav = frame(header, "nav", direction="horizontal", gap=6, sizing=("hug", "hug"), cross="center")
    button(nav, "Сегодня", "ghost")
    for arrow in ("←", "→"):
        b = frame(nav, arrow, w=32, h=32, radius=16, fill="none", stroke=V("line"), direction="horizontal", sizing=("fixed", "fixed"), main="center", cross="center")
        text(b, arrow, size=14, color=V("ink"))

    filters = frame(main, "filters", direction="horizontal", gap=8, pad=[4, 16, 8, 16], sizing=("fill", "hug"), cross="center")
    chip(filters, "Посчитано", color=V("accent"), outline=True)
    chip(filters, "Отменено", color=V("muted"), outline=True)
    frame(filters, "div", w=1, h=12, fill=V("line"), sizing=("fixed", "fixed"))
    for label, color in (("SHM", SHM), ("DK", DK), ("NE", NE)):
        chip(filters, label, color=color)
    frame(filters, "div2", w=1, h=12, fill=V("line"), sizing=("fixed", "fixed"))
    chip(filters, "Аренда", color=RENT)
    chip(filters, "Задача", color=TASK)
    chip(filters, "Выходной", color=OFF)

    body = frame(main, "cal-body", direction="horizontal", sizing=("fill", "fill"))
    grid_col = frame(body, "grid-col", direction="vertical", sizing=("fill", "fill"))
    days = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]
    wd = frame(grid_col, "weekdays", h=24, direction="horizontal", pad=[0, 8, 0, 8], sizing=("fill", "fixed"), cross="center")
    frame(wd, "wn", w=28, sizing=("fixed", "fixed"), h=10, fill="none")
    for i, name in enumerate(days):
        cell = frame(wd, name, direction="horizontal", sizing=("fill", "hug"), main="center")
        text(cell, name, size=11, style="Medium", color="#e08a9a" if i >= 5 else V("muted"), case="upper", tracking=0.5)

    weeks_box = frame(grid_col, "weeks", direction="vertical", pad=[0, 8, 8, 8], sizing=("fill", "fill"))
    # Nov 2026, Monday-first. Today is Wednesday 18.
    weeks = [
        (44, [(26, 0), (27, 0), (28, 0), (29, 0), (30, 0), (31, 0), (1, 1)]),
        (45, [(2, 1), (3, 1), (4, 1), (5, 1), (6, 1), (7, 1), (8, 1)]),
        (46, [(9, 1), (10, 1), (11, 1), (12, 1), (13, 1), (14, 1), (15, 1)]),
        (47, [(16, 1), (17, 1), (18, 1), (19, 1), (20, 1), (21, 1), (22, 1)]),
        (48, [(23, 1), (24, 1), (25, 1), (26, 1), (27, 1), (28, 1), (29, 1)]),
        (49, [(30, 1), (1, 0), (2, 0), (3, 0), (4, 0), (5, 0), (6, 0)]),
    ]
    bars = {
        1: [(0, 2, 0, "Черновик корпоратива", None, V("accent"))],
        2: [(1, 3, 0, "Аренда света", RENT, INK_ON)],
        3: [
            (0, 2, 0, "Байкал Форум", DK, "#ffffff"),
            (2, 1, 0, "Свадьба Волкова", SHM, "#ffffff"),
            (2, 2, 1, "Корпоратив Сбера", NE, "#ffffff"),
            (4, 3, 0, "Фестиваль огня", NIV, "#ffffff"),
        ],
        4: [(5, 2, 0, "Выходной", OFF, "#ffffff")],
    }
    cell_w = 140
    for idx, (week_no, nums) in enumerate(weeks):
        row = frame(weeks_box, f"w{week_no}", h=108, direction="horizontal", gap=0, sizing=("fill", "fixed"), stroke=V("line"))
        num = frame(row, "wn", w=28, fill="none", direction="horizontal", sizing=("fixed", "fill"), main="center", cross="max")
        text(num, str(week_no), size=10, color=V("muted"), tnum=True)
        grid = free(row, "cells", w=cell_w * 7, h=108)
        for col, (n, inside) in enumerate(nums):
            today = inside and n == 18 and idx == 3
            if today:
                free(grid, "today", w=cell_w, h=108, x=col * cell_w, y=0, fill=V("selected"))
            text(
                grid, str(n), x=col * cell_w + 8, y=6, size=12,
                style="SemiBold" if today else "Regular",
                color=V("accent") if today else (V("ink") if inside else V("muted")),
                tnum=True, name="day",
            )
        for start, span, lane, title, fill, fg in bars.get(idx, []):
            bar = frame(
                grid, title,
                x=start * cell_w + 3,
                y=30 + lane * 24,
                w=span * cell_w - 6,
                h=20,
                direction="horizontal",
                pad=[0, 6],
                radius=4,
                fill="none" if fill is None else fill,
                stroke=fg if fill is None else None,
                clip=True,
                cross="center",
            )
            text(bar, title, size=11, style="Medium", color=fg)
    peek = frame(body, "peek", w=360, fill=V("elevated"), direction="vertical", gap=8, pad=12, sizing=("fixed", "fill"), stroke=V("line"))
    top = frame(peek, "peek-h", direction="horizontal", sizing=("fill", "hug"), cross="center")
    text(top, "среда, 18 ноября", size=12, style="Medium", color=V("muted"), case="upper", tracking=0.4)
    frame(top, "sp", fill="none", h=8, sizing=("fill", "fixed"))
    plus = frame(top, "add", w=28, h=28, radius=6, fill="none", direction="horizontal", sizing=("fixed", "fixed"), main="center", cross="center")
    text(plus, "+", size=18, color=V("ink"))
    for title, meta, color in (
        ("Свадьба Волкова", "SHM · Подтверждено · Ольхон", SHM),
        ("Корпоратив Сбера", "NE · Подтверждено · не хватает 8 ферм", NE),
    ):
        card = frame(peek, title, direction="horizontal", gap=8, pad=8, radius=8, fill=V("panel"), sizing=("fill", "hug"))
        frame(card, "bar", w=3, h=32, radius=2, fill=color, sizing=("fixed", "fixed"))
        copy = frame(card, "copy", direction="vertical", gap=2, sizing=("fill", "hug"))
        text(copy, title, size=14, style="Medium")
        text(copy, meta, size=12, color=V("muted"), wrap=True)

    dash = frame(weeks_box, "dashboard", w=300, direction="vertical", gap=8, pad=12, radius=12, fill=V("panel"), stroke=V("line"), absolute=True, x=12, y=12)
    text(dash, "Добрый вечер", size=18, style="Medium")
    text(dash, "23:44   UTC+8", size=13, color=V("muted"), tnum=True)
    text(dash, "−7° · Иркутск", size=13, color=V("ink"))
    for section, rows in (
        ("Неоплаченные счета", ["Байкал Форум · 16 ноя"]),
        ("Не назначены", ["Фестиваль огня · 2 слота"]),
        ("Задачи", ["Счёт Волкову · 18 ноя"]),
        ("Аренды", ["Свет · 12–14 ноя"]),
    ):
        block = frame(dash, section, direction="vertical", gap=2, sizing=("fill", "hug"))
        text(block, section, size=12, style="Medium")
        for row in rows:
            text(block, row, size=12, color=V("muted"))


def quote_panes(origin_x, origin_y):
    panes = ["Основное", "Смета", "Спека", "Команда", "Документы", "История"]

    def shell(name, x, y, active):
        main = screen(name, x, y, "acc")
        ident = frame(main, "ident", direction="vertical", gap=2, pad=[12, 20, 0, 20], sizing=("fill", "hug"))
        text(ident, "КП-184 · Подтверждено", size=12, style="Medium", color=V("muted"), tracking=0.4, case="upper")
        text(ident, "Свадьба Волкова", size=26, style="Medium")
        tabs = frame(main, "tabs", direction="horizontal", gap=4, pad=[8, 16, 0, 16], sizing=("fill", "hug"))
        for label in panes:
            on = label == active
            tab = frame(tabs, label, direction="vertical", gap=6, pad=[6, 8, 0, 8], sizing=("hug", "hug"))
            text(tab, label, size=13, style="Medium" if on else "Regular", color=V("ink") if on else V("muted"))
            frame(tab, "u", h=2, w=56, fill=V("accent") if on else "none", sizing=("fixed", "fixed"))
        return main

    # Основное
    x, y = origin_x, origin_y
    main = shell("02 Основное", x, y, "Основное")
    form_fields(main, [
        ("Название", "Свадьба Волкова"),
        ("Дата", "18 ноября 2026 · 1 день"),
        ("Клиент", "Волковы"),
        ("Площадка", "Усадьба на Ольхоне"),
        ("Юрлицо документа", "ИП Волков"),
        ("Статус", "Подтверждено"),
    ])

    # Смета
    x, y = origin_x + 1568, origin_y
    main = shell("03 Смета", x, y, "Смета")
    body = frame(main, "quote-body", direction="horizontal", gap=12, pad=[8, 16, 12, 16], sizing=("fill", "fill"))
    lines = frame(body, "lines", direction="vertical", gap=8, sizing=("fill", "fill"))
    banner = frame(lines, "banner", direction="horizontal", gap=8, pad=[8, 10], radius=8, fill=V("warningBg"), sizing=("fill", "hug"), cross="center")
    text(banner, "Не хватает 8 ферм. Смета сохраняется, закрываем субарендой.", size=13, color=V("warning"), wrap=True)
    zones = frame(lines, "zones", direction="horizontal", gap=6, sizing=("fill", "hug"), cross="center")
    for label, on in (("Сцена", False), ("Свет", True), ("Звук", False), ("Люди", False)):
        z = frame(zones, label, direction="horizontal", pad=[4, 8], radius=6, fill=V("selected") if on else "none", sizing=("hug", "hug"))
        text(z, label, size=13, style="Medium" if on else "Regular", color=V("ink") if on else V("muted"))
    text(zones, "+", size=16, color=V("muted"))
    table(lines, [("Позиция", None), ("Владелец", 80), ("Склад", 120), ("Клиент", 80), ("Закуп", 80), ("Маржа", 80)], [
        ["Линейный массив Kara II ×4", "NIVENT", "на складе", "180 000", "110 000", "70 000"],
        ["Пульт Yamaha QL1 ×1", "DK", "на складе", "45 000", "28 000", "17 000"],
        ["Ферма 2 м ×24", "SHM", "−8 субаренда", "72 000", "48 000", "24 000"],
        ["Звукорежиссёр, 2 смены", "NIVENT", "услуга", "32 000", "0", "32 000"],
    ])
    side = frame(body, "catalog", w=240, direction="vertical", gap=6, pad=10, radius=8, fill=V("elevated"), stroke=V("line"), sizing=("fixed", "fill"))
    text(side, "Каталог", size=13, style="Medium")
    text(side, "Добавление в «Свет»", size=12, color=V("muted"), wrap=True)
    search(side, "Поиск · ⌘K")
    for name in ("Звук", "Свет", "Сцена", "Фермы"):
        text(side, name, size=13, color=V("ink") if name == "Свет" else V("muted"))
    totals = frame(body, "totals", w=200, direction="vertical", gap=6, pad=12, radius=8, fill=V("elevated"), stroke=V("line"), sizing=("fixed", "hug"))
    text(totals, "Маржа", size=11, style="Medium", color=V("muted"), case="upper", tracking=0.4)
    text(totals, "143 000", size=26, style="Medium", tnum=True, color=V("accent"))
    text(totals, "Клиент 329 000", size=12, color=V("muted"), tnum=True)
    text(totals, "Закуп 186 000", size=12, color=V("muted"), tnum=True)

    # Спека
    x, y = origin_x, origin_y + 980
    main = shell("04 Спека", x, y, "Спека")
    head(main, "Снимок спецификации", "Статус сметы её не пересобирает. Импорт — отдельная кнопка.", [("Импорт из сметы", "primary")])
    body = frame(main, "body", direction="vertical", pad=[0, 20, 16, 20], sizing=("fill", "hug"))
    table(body, [("Позиция", None), ("Кол-во", 80), ("Ед.", 60), ("Зона", 100)], [
        ["Линейный массив Kara II", "4", "шт", "Свет"],
        ["Пульт Yamaha QL1", "1", "шт", "Звук"],
        ["Ферма 2 м", "24", "шт", "Сцена"],
        ["Звукорежиссёр", "2", "смена", "Люди"],
    ])

    # Команда
    x, y = origin_x + 1568, origin_y + 980
    main = shell("05 Команда", x, y, "Команда")
    body = frame(main, "body", direction="vertical", gap=8, pad=[12, 20, 16, 20], sizing=("fill", "hug"))
    text(body, "Назначения на смену. Зарплата здесь не закуп строки.", size=13, color=V("muted"), wrap=True)
    table(body, [("Роль", None), ("Зона", 100), ("Кто", 180), ("Смена", 80)], [
        ["Звукорежиссёр", "Звук", "не назначен", "18 ноя"],
        ["Свет", "Свет", "Илья С.", "18 ноя"],
        ["Монтаж", "—", "бригада", "18 ноя"],
    ])

    # Документы
    x, y = origin_x, origin_y + 1960
    main = shell("06 Документы", x, y, "Документы")
    body = frame(main, "body", direction="vertical", gap=8, pad=[12, 20, 16, 20], sizing=("fill", "hug"))
    table(body, [("Документ", None), ("Статус", 160)], [
        ["Коммерческое предложение", "готово к отправке"],
        ["Счёт", "не выставлен"],
        ["Спецификация PDF", "из снимка"],
    ])

    # История
    x, y = origin_x + 1568, origin_y + 1960
    main = shell("07 История", x, y, "История")
    body = frame(main, "body", direction="vertical", gap=8, pad=[12, 20], sizing=("fill", "hug"))
    for when, what in (
        ("18 ноя, 14:12", "Статус: Подтверждено. Спека не пересобрана."),
        ("18 ноя, 11:02", "В зоне «Сцена» фермы 24. Склад: −8, субаренда."),
        ("17 ноя, 19:40", "Создана из календаря на 18 ноября."),
    ):
        row = frame(body, when, direction="vertical", gap=2, pad=[8, 0], sizing=("fill", "hug"), stroke=V("line"))
        text(row, when, size=12, color=V("muted"), tnum=True)
        text(row, what, size=14, wrap=True)


def roster(x, y):
    main = screen("08 Срост", x, y, "acc")
    header = frame(main, "head", direction="horizontal", pad=[12, 16, 4, 16], sizing=("fill", "hug"), cross="center")
    copy = frame(header, "copy", direction="vertical", gap=2, sizing=("fill", "hug"))
    text(copy, "16–22 ноября", size=26, style="Medium")
    text(copy, "Кто занят на мероприятии, аренде и задаче. Тяните человека на слот или край слота.", size=12, color=V("muted"), wrap=True)
    nav = frame(header, "nav", direction="horizontal", gap=6, sizing=("hug", "hug"), cross="center")
    button(nav, "Сегодня", "ghost")
    for arrow in ("←", "→"):
        b = frame(nav, arrow, w=32, h=32, radius=16, stroke=V("line"), direction="horizontal", sizing=("fixed", "fixed"), main="center", cross="center")
        text(b, arrow, size=14)
    filters = frame(main, "filters", direction="horizontal", gap=8, pad=[4, 16, 8, 16], sizing=("fill", "hug"), cross="center")
    for label in ("Мероприятие", "Аренда", "Задача"):
        chip(filters, label)
    frame(filters, "d", w=1, h=12, fill=V("line"), sizing=("fixed", "fixed"))
    for label, color in (("SHM", SHM), ("DK", DK), ("NE", NE)):
        chip(filters, label, color=color)
    chip(filters, "Сотрудники", active=True)
    chip(filters, "Фрилансеры", active=False)
    body = frame(main, "body", direction="horizontal", sizing=("fill", "fill"))
    board = frame(body, "board", direction="vertical", pad=[0, 12, 12, 12], sizing=("fill", "fill"))
    cw = 118
    days = frame(board, "days", h=36, direction="horizontal", sizing=("fill", "fixed"), cross="center")
    frame(days, "gutter", w=168, fill="none", sizing=("fixed", "fixed"), h=10)
    day_track = free(days, "daynums", w=cw * 7, h=36)
    for i, (n, today) in enumerate((("16", False), ("17", False), ("18", True), ("19", False), ("20", False), ("21", False), ("22", False))):
        bubble = frame(day_track, n, x=i * cw + (cw - 28) / 2, y=4, w=28, h=28, radius=14, fill=V("ink") if today else "none", direction="horizontal", main="center", cross="center")
        text(bubble, n, size=13, style="SemiBold" if today else "Regular", color=V("bg") if today else V("ink"), tnum=True)
    lanes = frame(board, "lanes", direction="vertical", gap=8, sizing=("fill", "hug"))
    for title, color, start, span in (
        ("Байкал Форум", DK, 0, 2),
        ("Свадьба Волкова", SHM, 2, 1),
        ("Корпоратив Сбера", NE, 2, 2),
        ("Фестиваль огня", NIV, 4, 3),
    ):
        row = frame(lanes, title, h=32, direction="horizontal", sizing=("fill", "fixed"), cross="center")
        lab = frame(row, "lab", w=168, direction="horizontal", sizing=("fixed", "hug"))
        text(lab, title, size=12, style="Medium")
        track = free(row, "track", w=cw * 7, h=32)
        bar = frame(track, "bar", x=start * cw + 2, y=4, w=span * cw - 4, h=24, direction="horizontal", pad=[0, 8], radius=6, fill=color, clip=True, cross="center")
        text(bar, title, size=12, style="Medium", color="#ffffff")
    people = frame(body, "people", w=280, direction="vertical", gap=8, pad=12, fill=V("elevated"), stroke=V("line"), sizing=("fixed", "fill"))
    text(people, "Сотрудники", size=14, style="Medium")
    search(people, "Имя или специальность")
    for name, role, busy in (("Илья С.", "Свет", False), ("Марина К.", "Звук", True), ("Олег П.", "Монтаж", False)):
        card = frame(people, name, direction="vertical", gap=3, pad=8, radius=8, fill=V("panel"), stroke=V("accent") if name == "Илья С." else V("line"), sizing=("fill", "hug"))
        line = frame(card, "l", direction="horizontal", sizing=("fill", "hug"), cross="center")
        text(line, name, size=13)
        frame(line, "sp", fill="none", h=4, sizing=("fill", "fixed"))
        if busy:
            text(line, "занят", size=11, color=V("muted"))
        track = frame(card, "earn", h=4, radius=2, fill=V("mutedSurface"), sizing=("fill", "fixed"), direction="horizontal")
        frame(track, "fill", w=90 if not busy else 140, h=4, radius=2, fill=V("accent"), sizing=("fixed", "fixed"))
        text(card, role, size=11, color=V("muted"))


def rest(pages):
    """Directory, money and settings screens. `pages` yields coordinates."""

    def take():
        return next(pages)

    x, y = take()
    list_page("09 Сметы", x, y, "acc", "Сметы", "КП с контролем склада, статусами и календарём.", [("Из шаблона", "ghost"), ("Импорт сметы", "ghost"), ("Новая смета", "primary")],
              [("Дата", 90), ("Название", None), ("Клиент", 140), ("Статус", 130), ("Маржа", 90)],
              [["18 ноя", "Свадьба Волкова", "Волковы", "Подтверждено", "143 000"],
               ["16 ноя", "Байкал Форум", "Форум", "Подтверждено", "210 000"],
               ["20 ноя", "Фестиваль огня", "Байкал Фест", "Посчитано", "96 000"],
               ["02 ноя", "Городской вечер", "Администрация", "Завершено", "54 000"]],
              "Поиск по названию, клиенту, дате")

    x, y = take()
    main = screen("10 Табель", x, y, "acc")
    head(main, "Табель", "Смены и ваши мероприятия. Долг с прошлого месяца 12 400.", ())
    seg = frame(main, "seg", direction="horizontal", gap=0, pad=[0, 20], sizing=("hug", "hug"))
    for label, on in (("Ближайшие", True), ("Новые", False)):
        b = frame(seg, label, direction="horizontal", pad=[6, 12], radius=8, fill=V("selected") if on else "none", stroke=V("line"), sizing=("hug", "hug"))
        text(b, label, size=13, style="Medium" if on else "Regular", color=V("ink") if on else V("muted"))
    body = frame(main, "body", direction="vertical", gap=8, pad=[12, 20], sizing=("fill", "hug"))
    for title, meta in (("Свадьба Волкова", "18 ноя · свет · смена подтверждена"), ("Корпоратив Сбера", "18 ноя · монтаж"), ("Фестиваль огня", "20 ноя · ожидается")):
        card = frame(body, title, direction="vertical", gap=2, pad=12, radius=8, fill=V("elevated"), stroke=V("line"), sizing=("fill", "hug"))
        text(card, title, size=15, style="Medium")
        text(card, meta, size=12, color=V("muted"))

    x, y = take()
    main = screen("11 Моя ЗП", x, y, "acc")
    head(main, "Моя ЗП", "Ноябрь. Начисления отдельно от закупа строки в смете.", ())
    body = frame(main, "body", direction="vertical", gap=10, pad=[8, 20], sizing=("fill", "hug"))
    for title, rows in (
        ("Начисления по сменам", [["Свадьба Волкова", "18 ноя", "8 000"], ["Байкал Форум", "16 ноя", "8 000"]]),
        ("Ожидаемые смены", [["Фестиваль огня", "20 ноя", "8 000"]]),
        ("Аренда и компенсации", [["Рации", "ноябрь", "2 400"]]),
    ):
        text(body, title, size=16, style="Medium")
        table(body, [("Смена", None), ("Дата", 100), ("Сумма", 90)], rows)

    x, y = take()
    main = screen("12 Оплаты", x, y, "acc")
    head(main, "Оплаты", "Подтверждённые и завершённые. Каждая фирма расхода — своя строка.", [("Вернуть в «К оплате»", "ghost"), ("Отметить оплаченными", "primary")])
    body = frame(main, "body", direction="vertical", gap=12, pad=[4, 20], sizing=("fill", "hug"))
    text(body, "Сотрудники", size=16, style="Medium")
    table(body, [("Кто", None), ("Период", 120), ("К оплате", 100), ("Статус", 120)], [["Илья С.", "ноябрь", "16 000", "к оплате"], ["Марина К.", "ноябрь", "8 000", "оплачено"]])
    text(body, "Фрилансеры", size=16, style="Medium")
    table(body, [("Кто", None), ("Мероприятие", 180), ("Сумма", 100)], [["Олег П.", "Свадьба Волкова", "6 000"]])
    text(body, "Расходы за мероприятия", size=16, style="Medium")
    table(body, [("Подрядчик", None), ("Смета", 180), ("Сумма", 100)], [["Субаренда ферм", "Свадьба Волкова", "18 000"]])

    x, y = take()
    list_page("13 Неоплаченные", x, y, "acc", "Неоплаченные проекты", "Подтверждённые мероприятия после даты проведения.", [("Счёт отправлен", "ghost"), ("Отметить оплаченными", "primary")],
              [("Дата", 90), ("Проект", None), ("Клиент", 140), ("К оплате", 110)],
              [["02 ноя", "Городской вечер", "Администрация", "54 000"], ["28 окт", "Банкет", "Волковы", "22 000"]],
              "Поиск по проекту")

    x, y = take()
    main = screen("14 Статистика", x, y, "acc")
    head(main, "Статистика", "Ноябрь. В доход — маржа. Зарплата в таблице сотрудников, не внутри закупа.", [("Экспорт", "ghost")])
    body = frame(main, "body", direction="vertical", gap=12, pad=[4, 20], sizing=("fill", "hug"))
    text(body, "Маржа по владельцам", size=16, style="Medium")
    table(body, [("Владелец", None), ("Маржа", 140)], [["NIVENT", "920 000"], ["SHM", "410 000"], ["DK", "310 000"], ["NE", "200 000"]])
    text(body, "ЗП по сотрудникам", size=16, style="Medium")
    table(body, [("Сотрудник", None), ("Подтверждено", 130), ("Ожидается", 120), ("Итого", 110)], [["Илья С.", "16 000", "8 000", "24 000"], ["Марина К.", "8 000", "0", "8 000"]])

    x, y = take()
    list_page("15 Калькуляции", x, y, "acc", "Калькуляции", "Проекты, по которым считается себестоимость смены.", [("Открыть", "ghost")],
              [("Проект", None), ("Дата", 90), ("Статус", 140)],
              [["Свадьба Волкова", "18 ноя", "Подтверждено"], ["Фестиваль огня", "20 ноя", "Посчитано"]],
              "Поиск по проекту")

    x, y = take()
    main = screen("16 Каталог", x, y, "wh")
    head(main, "Каталог", "Складской остаток. Нехватка предупреждает и не блокирует смету.", ())
    tools = frame(main, "add", direction="horizontal", gap=6, pad=[0, 20, 8, 20], sizing=("fill", "hug"))
    for label in ("+ Раздел", "+ Оборудование", "+ Услуга", "+ Расходный материал", "+ Комплект", "+ Комплектующие"):
        button(tools, label, "ghost")
    split = frame(main, "split", direction="horizontal", gap=12, pad=[0, 20, 16, 20], sizing=("fill", "fill"))
    tree = frame(split, "tree", w=220, direction="vertical", gap=4, pad=8, radius=8, fill=V("elevated"), stroke=V("line"), sizing=("fixed", "fill"))
    text(tree, "Разделы", size=12, style="Medium", color=V("muted"), case="upper", tracking=0.4)
    for name, on in (("Звук", False), ("Свет", True), ("Сцена", False), ("Расходники", False)):
        row = frame(tree, name, direction="horizontal", pad=[6, 8], radius=6, fill=V("selected") if on else "none", sizing=("fill", "hug"))
        text(row, name, size=13, style="Medium" if on else "Regular", color=V("ink") if on else V("muted"))
    right = frame(split, "items", direction="vertical", gap=8, sizing=("fill", "fill"))
    search(right, "Поиск по складу")
    table(right, [("Позиция", None), ("Владелец", 90), ("Всего", 70), ("Свободно", 90)], [
        ["L-Acoustics Kara II", "NIVENT", "12", "4"],
        ["Yamaha QL1", "DK", "2", "1"],
        ["Ферма 2 м", "SHM", "40", "6"],
        ["Кабинет LED 3.9", "NE", "80", "22"],
    ])

    x, y = take()
    list_page("17 Ремонт", x, y, "wh", "Ремонт", "Оборудование вне оборота, пока чинится.", [("В ремонт", "primary")],
              [("Позиция", None), ("Владелец", 90), ("С", 100), ("Статус", 120)],
              [["Yamaha QL1", "DK", "12 ноя", "в ремонте"], ["Генератор 6 кВт", "NIVENT", "02 ноя", "ждёт запчасть"]],
              "Поиск")

    x, y = take()
    list_page("18 Комплекты", x, y, "wh", "Комплекты", "Собираются из позиций каталога и попадают в смету целиком.", [("Комплект", "primary")],
              [("Комплект", None), ("Позиций", 90), ("Владелец", 100)],
              [["Звук малый зал", "6", "DK"], ["Свет банкет", "8", "SHM"]],
              "Поиск")

    x, y = take()
    list_page("19 Транспорт", x, y, "wh", "Транспорт", "Машины склада, не тег владельца оборудования.", [("Машина", "primary")],
              [("Машина", None), ("Номер", 120), ("Статус", 120)],
              [["Газель", "А 123 АА 38", "свободна"], ["Ford Transit", "О 456 ОО 38", "на смене"]],
              "Поиск")

    x, y = take()
    list_page("20 Клиенты", x, y, "db", "Клиенты", "Заказчики мероприятий.", [("Создать", "primary")],
              [("Клиент", None), ("Город", 140), ("Смет", 70)],
              [["Волковы", "Ольхон", "3"], ["Байкал Форум", "Иркутск", "2"], ["Администрация", "Иркутск", "1"]],
              "Поиск")

    x, y = take()
    main = screen("21 Карточка клиента", x, y, "db")
    wrap = frame(main, "wrap", direction="vertical", gap=8, pad=[28, 360, 20, 360], sizing=("fill", "hug"))
    text(wrap, "Волковы", size=28, style="Medium", align="center", sizing=("fill", "hug"))
    text(wrap, "Карточка клиента", size=12, color=V("muted"), align="center", sizing=("fill", "hug"))
    form_fields(wrap, [("Телефон", "+7 395 200-00-00"), ("Город", "Ольхон"), ("Заметка", "Свадьба 18 ноября")])

    x, y = take()
    list_page("22 Юрлица", x, y, "db", "Юрлица", "Сторона документа. Рядом с владельцем склада, не вместо SHM / DK / NE.", [("Создать", "primary")],
              [("Название", None), ("ИНН", 140)],
              [["ИП Волков", "3801000000"], ["Байкал Стейдж Групп", "3802000000"]],
              "Поиск")

    x, y = take()
    list_page("23 Площадки", x, y, "db", "Площадки", "Где проходит смена.", [("Создать", "primary")],
              [("Площадка", None), ("Город", 140)],
              [["Усадьба на Ольхоне", "Ольхон"], ["Байкальск, сцена", "Байкальск"]],
              "Поиск")

    x, y = take()
    list_page("24 Фрилансеры", x, y, "db", "Фрилансеры", "Внешние люди в сросте и оплатах.", [("Создать", "primary")],
              [("Имя", None), ("Специальность", 180)],
              [["Олег П.", "Монтаж"], ["Анна Л.", "Художник по свету"]],
              "Поиск")

    x, y = take()
    list_page("25 Пользователи", x, y, "db", "Пользователи", "Сотрудники и их роли.", [("Пригласить", "primary")],
              [("Имя", None), ("Роль", 160)],
              [["Илья С.", "Техник"], ["Марина К.", "Звук"], ["Продюсер", "Менеджер"]],
              "Поиск")

    x, y = take()
    list_page("26 Ставки", x, y, "db", "Ставки", "Ставки смен и коэффициенты. В закуп строки сметы не подставляются.", [("Ставка", "primary")],
              [("Специальность", None), ("Смена", 120), ("Коэф.", 80)],
              [["Звукорежиссёр", "8 000", "1"], ["Свет", "8 000", "1"], ["Монтаж", "6 000", "1"]],
              "Поиск")

    x, y = take()
    form_page("27 Права", x, y, "set", "Права и доступы", "Какие разделы видит роль. Календарь остаётся входом.", [
        ("Менеджер", "учёт, склад, база, статистика"),
        ("Техник", "календарь, табель, моя ЗП"),
        ("Оплаты", "отдельный допуск, не вся роль"),
    ])

    x, y = take()
    form_page("28 Бренд", x, y, "set", "Логотип и название", "Имя CRM и знак в шапке. КП может взять другой знак.", [
        ("Название CRM", "BaikalStageGroup"),
        ("Название КП", "Байкал Стейдж Групп"),
        ("Сайт КП", "baikalstagegroup.ru"),
    ])

    x, y = take()
    form_page("29 Общие", x, y, "set", "Общие", "Параметры, которые не относятся к складу и КП.", [
        ("Часовой пояс", "Азия/Иркутск"),
        ("Плотность", "авто"),
    ])

    x, y = take()
    form_page("30 Коммерческое предложение", x, y, "set", "Коммерческое предложение", "Как выглядит КП для клиента.", [
        ("Имя на бланке", "Байкал Стейдж Групп"),
        ("Сайт", "baikalstagegroup.ru"),
        ("Логотип", "белый знак, на бумаге инвертируется"),
    ])

    x, y = take()
    form_page("31 Спецификация и склад", x, y, "set", "Спецификация и склад", "Снимок спеки и то, как показываем дефицит.", [
        ("Спека", "снимок, пока ревизия есть"),
        ("Дефицит", "предупреждение и субаренда, не отказ в записи"),
    ])

    x, y = take()
    main = screen("32 Экспорт / импорт", x, y, "set")
    wrap = frame(main, "wrap", direction="vertical", gap=10, pad=[24, 360, 20, 360], sizing=("fill", "hug"))
    text(wrap, "Экспорт / импорт", size=26, style="Medium")
    text(wrap, "Копия базы. Не путать с экспортом статистики.", size=13, color=V("muted"), wrap=True)
    acts = frame(wrap, "acts", direction="horizontal", gap=8, sizing=("hug", "hug"))
    button(acts, "Скачать копию", "primary")
    button(acts, "Загрузить", "ghost")

    x, y = take()
    main = screen("33 Уведомления", x, y, "cal")
    head(main, "Уведомления", "То, что требует взгляда. Календарь от этого не меняется.", ())
    body = frame(main, "body", direction="vertical", gap=8, pad=[8, 20], sizing=("fill", "hug"))
    for title, meta in (
        ("Не хватает 8 ферм", "Свадьба Волкова · субаренда"),
        ("Не назначен звукорежиссёр", "18 ноября · команда"),
        ("Счёт не закрыт", "Городской вечер · 02 ноя"),
    ):
        card = frame(body, title, direction="vertical", gap=2, pad=12, radius=8, fill=V("elevated"), stroke=V("line"), sizing=("fill", "hug"))
        text(card, title, size=14, style="Medium")
        text(card, meta, size=12, color=V("muted"))

    x, y = take()
    form_page("34 Профиль", x, y, "cal", "Профиль", "Кто вошёл. Роль берётся из карточки пользователя.", [
        ("Имя", "Продюсер"),
        ("Роль", "Менеджер"),
        ("Тема", "тёмная"),
    ])


def main():
    tokens()
    slots = []
    # two columns, calendar and quote block occupy the first rows explicitly
    def coords(i):
        col = i % 2
        row = i // 2
        return 64 + col * 1568, 88 + row * 980

    calendar(*coords(0))
    # quote panes use coords 1..6 but quote_panes places itself from a origin.
    # Place roster and the rest after the quote block, which uses rows 0-2 of both columns
    # except calendar already took (0). quote_panes writes:
    # (1) основное at origin, смета at origin+(1568,0), спека origin+(0,980), ...
    # So origin should be coords(1) only if calendar is coords(0). coords(1) is same row, second column.
    # quote then occupies slots 1 through 6. Next free index is 7.
    ox, oy = coords(1)
    # But coords(1) is x=1568, y=88 — second column of row 0.
    # quote_panes also writes to origin_x which would overlap calendar if I pass coords(0).
    # Pass the second column as start and let quote use both columns from row 0 col 2... 
    # That overlaps calendar on row 0 col 0 if origin_x is 64.
    # Layout plan:
    # row 0: calendar | основное
    # row 1: смета | спека   — quote_panes currently does смета on col2 row0 and спека on col1 row1.
    # I'll call quote with origin = coords(0) but calendar already there.
    # Simplest: quote_panes origin is (64, 88+980) so it starts on the next row, full width.
    quote_panes(64, 88 + 980)
    # quote uses rows 1, 2, 3 (y = 1068, 2048, 3028) and both columns.
    # calendar is row 0 col 0. Row 0 col 1 is empty — put roster there.
    roster(64 + 1568, 88)
    # next free row is 4 (y = 88+4*980 = 4008)
    def gen():
        i = 8  # row 4, because rows 0-3 used (8 slots)
        while True:
            yield coords(i)
            i += 1
    rest(gen())
    path = ROOT / "build.json"
    path.write_text(json.dumps(d.cmds, ensure_ascii=False), encoding="utf-8")
    print(f"{len(d.cmds)} commands")


if __name__ == "__main__":
    main()
