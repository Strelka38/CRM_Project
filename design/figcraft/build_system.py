#!/usr/bin/env python3
"""Design-system sheet for BaikalStageGroup CRM.

Tokens match web/src/app/globals.css (dark and light). Screen mockups stay in
build_mockup.py. This file is the one to edit when a control or colour changes.
"""

import json
from pathlib import Path

ROOT = Path("/Users/rite_nuto/CRM_Project/design/figcraft")
FONT = ROOT / "fonts" / "GolosText-variable.ttf"

# name, css custom property, dark, light
COLORS = [
    ("bg", "--bg", "#0b0c0e", "#f6f6f4"),
    ("elevated", "--bg-elevated", "#121314", "#ffffff"),
    ("panel", "--panel", "#161719", "#ffffff"),
    ("mutedSurface", "--panel-muted", "#1c1d20", "#f1f1ee"),
    ("ink", "--ink", "#f4f5f6", "#0a0a0a"),
    ("muted", "--muted", "#8a8f98", "#5c5c5c"),
    ("line", "--line", "#26272b", "#e4e4e0"),
    ("accent", "--accent", "#009ee3", "#0088c2"),
    ("accentInk", "--accent-ink", "#ffffff", "#ffffff"),
    ("selected", "--selected", "#102833", "#e7f5fb"),
    ("success", "--success", "#4cb782", "#1b7f4e"),
    ("warning", "--warning", "#e2b203", "#b45309"),
    ("danger", "--danger", "#eb5757", "#c24141"),
    ("weekend", "--weekend", "#e08a9a", "#9d3d55"),
    ("shm", "--cal-shm", "#c4881c", "#c4881c"),
    ("dk", "--cal-dk", "#009ee3", "#0088c2"),
    ("ne", "--cal-ne", "#7d5bb5", "#7d5bb5"),
    ("rental", "--cal-rental", "#c9a882", "#c9a882"),
    ("task", "--cal-task", "#8d939c", "#8d939c"),
    ("dayOff", "--cal-day-off", "#b2222e", "#b2222e"),
    ("calculated", "--lifecycle-calculated", "#4379b0", "#356696"),
    ("confirmed", "--lifecycle-confirmed", "#528f4b", "#387034"),
    ("cancelled", "--lifecycle-cancelled", "#7f7770", "#726960"),
    ("completed", "--lifecycle-completed", "#c4961a", "#b58614"),
]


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


def frame(parent, label, *, w=None, h=None, x=None, y=None, fill="none", direction="vertical", gap=0, pad=0, radius=0, clip=False, stroke=None, sizing=None, cross=None, main=None, wrap=False):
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
    if wrap:
        props["wrap"] = True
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


def text(parent, value, *, size=14, style="Regular", color=None, tracking=None, wrap=False, name="t"):
    props = {
        "fontFamily": "Golos Text",
        "fontStyle": style,
        "fontSize": size,
        "fill": V("ink") if color is None else color,
        "lineHeight": "140%" if wrap else "130%",
    }
    if tracking is not None:
        props["letterSpacing"] = tracking
    if wrap:
        props["sizingH"] = "fill"
        props["sizingV"] = "hug"
        props["textAutoResize"] = "height"
    else:
        props["sizingH"] = "hug"
        props["sizingV"] = "hug"
    key = d.name(name)
    d.add("node.create", {
        "type": "text",
        "parent": parent,
        "name": name,
        "text": value,
        "props": props,
    }, key)
    return {"$ref": key}


def section(parent, title):
    block = frame(parent, title, direction="vertical", gap=10, sizing=("fill", "hug"))
    text(block, title, size=11, style="Medium", color=V("muted"), tracking=0.6, name="h")
    return block


def swatches(parent, items):
    row = frame(parent, "swatches", direction="horizontal", gap=12, wrap=True, sizing=("fill", "hug"))
    for var_name, label, css in items:
        cell = frame(row, label, direction="vertical", gap=6, w=120, sizing=("fixed", "hug"))
        frame(cell, "chip", w=120, h=44, radius=8, fill=V(var_name), stroke=V("line"), sizing=("fixed", "fixed"))
        text(cell, label, size=13, style="Medium")
        text(cell, css, size=11, color=V("muted"))
    return row


def button(parent, label, kind):
    if kind == "primary":
        fill, stroke, color = V("accent"), None, V("accentInk")
    elif kind == "danger":
        fill, stroke, color = "none", V("danger"), V("danger")
    else:
        fill, stroke, color = "none", V("line"), V("ink")
    box = frame(
        parent, label, direction="horizontal", pad=[8, 14], radius=8,
        fill=fill, stroke=stroke, sizing=("hug", "hug"), cross="center",
    )
    text(box, label, size=13, style="Medium", color=color)
    return box


def field(parent, value):
    box = frame(
        parent, "field", h=36, direction="horizontal", pad=[0, 12], radius=8,
        fill=V("panel"), stroke=V("line"), sizing=("fill", "fixed"), cross="center",
    )
    text(box, value, size=14, color=V("muted"))
    return box


def chip(parent, label, color):
    box = frame(
        parent, label, direction="horizontal", gap=6, pad=[4, 8], radius=6,
        fill=V("panel"), stroke=V("line"), sizing=("hug", "hug"), cross="center",
    )
    dot = d.name("dot")
    d.add("node.create", {
        "type": "ellipse",
        "parent": box,
        "name": "dot",
        "width": 8,
        "height": 8,
        "props": {"fill": color, "sizingH": "fixed", "sizingV": "fixed"},
    }, dot)
    text(box, label, size=12, style="Medium")
    return box


def main():
    d.add("text.loadFont", {"path": str(FONT)})
    d.add("page.rename", {"name": "Система"})
    d.add("page.setBackground", {"color": "#101114"})
    d.add("variable.createCollection", {"name": "Цвет", "modes": ["Тёмная", "Светлая"]})
    for name, _css, dark, light in COLORS:
        d.add("variable.create", {
            "collection": "Цвет",
            "name": name,
            "type": "color",
            "values": {"Тёмная": dark, "Светлая": light},
        })

    sheet = frame(
        None, "Система", w=1120, x=64, y=64,
        fill=V("bg"), direction="vertical", gap=28, pad=36, radius=12,
        stroke=V("line"), sizing=("fixed", "hug"),
    )
    text(sheet, "BaikalStageGroup", size=13, style="Medium", color=V("accent"))
    text(sheet, "Система интерфейса", size=28, style="Medium")
    text(
        sheet,
        "Один лист на текущую CRM. Цвета — переменные с режимами «Тёмная» и «Светлая». В коде те же имена: var(--token) в web/src/app/globals.css. Новые экраны собираются из этих заготовок.",
        size=14, color=V("muted"), wrap=True,
    )

    chrome = section(sheet, "ХРОМ")
    swatches(chrome, [
        ("bg", "Фон", "--bg"),
        ("elevated", "Приподнятый", "--bg-elevated"),
        ("panel", "Панель", "--panel"),
        ("mutedSurface", "Шапка таблицы", "--panel-muted"),
        ("ink", "Текст", "--ink"),
        ("muted", "Подпись", "--muted"),
        ("line", "Линия", "--line"),
        ("selected", "Выбранное", "--selected"),
    ])

    meaning = section(sheet, "СМЫСЛ")
    swatches(meaning, [
        ("accent", "Акцент", "--accent"),
        ("success", "Успех", "--success"),
        ("warning", "Внимание", "--warning"),
        ("danger", "Ошибка", "--danger"),
        ("weekend", "Выходной", "--weekend"),
    ])

    firms = section(sheet, "ФИРМЫ И КАЛЕНДАРЬ")
    swatches(firms, [
        ("shm", "SHM", "--cal-shm"),
        ("dk", "DK", "--cal-dk"),
        ("ne", "NE", "--cal-ne"),
        ("rental", "Аренда", "--cal-rental"),
        ("task", "Задача", "--cal-task"),
        ("dayOff", "Нерабочий", "--cal-day-off"),
        ("calculated", "Посчитано", "--lifecycle-calculated"),
        ("confirmed", "Подтверждено", "--lifecycle-confirmed"),
        ("cancelled", "Отменено", "--lifecycle-cancelled"),
        ("completed", "Завершено", "--lifecycle-completed"),
    ])

    type_block = section(sheet, "ТЕКСТ · GOLOS TEXT")
    specimens = [
        (11, "Medium", "ПОДПИСЬ 11 · шапки таблиц и бейджи"),
        (12, "Regular", "Плотный 12 · таблицы сметы"),
        (14, "Regular", "Тело 14 · формы, списки, панели"),
        (16, "Regular", "Чтение 16 · длинный текст"),
        (18, "Medium", "Заголовок секции 18"),
        (28, "Medium", "Страница 28"),
    ]
    for size, style, sample in specimens:
        text(type_block, sample, size=size, style=style)

    controls = section(sheet, "КНОПКИ И ПОЛЯ")
    row = frame(controls, "buttons", direction="horizontal", gap=8, sizing=("hug", "hug"), cross="center")
    button(row, "Сохранить", "primary")
    button(row, "Отмена", "ghost")
    button(row, "Удалить", "danger")
    text(controls, "Скругление 8. Капсула только у точки, переключателя и счётчика. Текст на акценте — accentInk.", size=12, color=V("muted"), wrap=True)
    field(controls, "Поле · высота 36, линия, радиус 8")

    status = section(sheet, "ФИРМЫ И СЧЁТЧИК")
    chips = frame(status, "chips", direction="horizontal", gap=8, sizing=("hug", "hug"), cross="center")
    chip(chips, "SHM", V("shm"))
    chip(chips, "DK", V("dk"))
    chip(chips, "NE", V("ne"))
    badge = frame(
        chips, "badge", w=18, h=18, radius=9, fill=V("danger"),
        direction="horizontal", sizing=("fixed", "fixed"), cross="center", main="center",
    )
    # radius 9 on a fixed square reads as a count dot, not a pill button
    text(badge, "3", size=11, style="Medium", color=V("accentInk"))

    rules = section(sheet, "КАК ПОЛЬЗОВАТЬСЯ")
    for line in (
        "Цвет в интерфейсе берётся отсюда. В компоненте нет hex и нет emerald / amber / rose / red-600.",
        "Утилиты: text-success, text-warning, text-danger, text-accent, text-weekend, bg-warning/10.",
        "Наведение на строку — --header-hover, чтобы светлая тема не вспыхивала белым.",
        "Фирмы на смете, в графике и в табеле — одни и те же --cal-shm / --cal-dk / --cal-ne.",
        "Графики читают те же переменные. Заливка полоски и сектор не расходятся.",
        "Бланк КП и QR остаются чёрно-белыми: это бумага и сканер, не хром приложения.",
        "Дефицит склада — предупреждение цветом warning. Запись сметы из-за склада не блокируется.",
        "Светлая тема календаря смешивает плашку со страницей в CSS. Здесь лежит чистый пигмент.",
    ):
        text(rules, line, size=13, color=V("ink"), wrap=True)

    path = ROOT / "system.json"
    path.write_text(json.dumps(d.cmds, ensure_ascii=False), encoding="utf-8")
    print(f"{len(d.cmds)} commands → {path.name}")


if __name__ == "__main__":
    main()
