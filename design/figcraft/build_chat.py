#!/usr/bin/env python3
"""Chat screens for the event: desktop column and phone full-screen."""

import json
from pathlib import Path

ROOT = Path("/Users/rite_nuto/CRM_Project/design/figcraft")
FONT = ROOT / "fonts" / "GolosText-variable.ttf"


class Doc:
    def __init__(self):
        self.cmds = []
        self.i = 0

    def name(self, hint):
        self.i += 1
        safe = "".join(ch if ch.isalnum() else "_" for ch in hint)[:18]
        return f"{safe}_{self.i}"

    def add(self, command, params, as_name=None):
        step = {"command": command, "params": params}
        if as_name:
            step["as"] = as_name
        self.cmds.append(step)


d = Doc()


def V(name):
    return {"$var": f"Цвет/{name}"}


def frame(parent, label, *, w=None, h=None, x=None, y=None, fill="none", direction="vertical", gap=0, pad=0, radius=0, clip=False, stroke=None, sizing=None, cross=None, main=None):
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


def text(parent, value, *, size=14, style="Regular", color=None, align=None, wrap=False, name="t"):
    props = {
        "fontFamily": "Golos Text",
        "fontStyle": style,
        "fontSize": size,
        "fill": V("ink") if color is None else color,
        "lineHeight": "140%" if wrap else "130%",
    }
    if align:
        props["textAlign"] = align
    if wrap:
        props["sizingH"] = "fill"
        props["sizingV"] = "hug"
        props["textAutoResize"] = "height"
    key = d.name(name)
    d.add("node.create", {
        "type": "text",
        "parent": parent,
        "name": name,
        "text": value,
        "props": props,
    }, key)
    return {"$ref": key}


def bubble(parent, body, time, *, mine, author=None, width=280):
    row = frame(
        parent,
        "msg",
        direction="horizontal",
        sizing=("fill", "hug"),
        main="max" if mine else "min",
    )
    box = frame(
        row,
        "bubble",
        w=width,
        direction="vertical",
        gap=2,
        pad=[8, 10],
        radius=16,
        fill=V("accent") if mine else V("panel"),
        stroke=None if mine else V("line"),
        sizing=("fixed", "hug"),
    )
    ink = "#ffffff" if mine else V("ink")
    if author and not mine:
        text(box, author, size=12, style="Medium", color=V("accent"))
    text(box, body, size=14, color=ink, wrap=True)
    text(box, time, size=10, color="#ffffffbf" if mine else V("muted"), align="right")


def composer(parent, placeholder="Сообщение"):
    bar = frame(parent, "compose", h=64, direction="horizontal", gap=8, pad=[10, 12], fill=V("panel"), stroke=V("line"), sizing=("fill", "fixed"), cross="center")
    clip = frame(bar, "clip", w=36, h=36, radius=8, fill="none", direction="horizontal", sizing=("fixed", "fixed"), main="center", cross="center")
    text(clip, "с", size=16, color=V("muted"))
    field = frame(bar, "field", h=40, radius=18, fill=V("bg"), stroke=V("line"), direction="horizontal", pad=[0, 12], sizing=("fill", "fixed"), cross="center")
    text(field, placeholder, size=14, color=V("muted"))
    send = frame(bar, "send", w=36, h=36, radius=8, fill=V("accent"), direction="horizontal", sizing=("fixed", "fixed"), main="center", cross="center")
    text(send, "→", size=16, style="Medium", color="#ffffff")


def header(parent, title, subtitle):
    bar = frame(parent, "head", h=56, direction="horizontal", gap=8, pad=[8, 12], fill=V("panel"), stroke=V("line"), sizing=("fill", "fixed"), cross="center")
    back = frame(bar, "back", w=36, h=36, radius=8, fill="none", direction="horizontal", sizing=("fixed", "fixed"), main="center", cross="center")
    text(back, "‹", size=22, color=V("ink"))
    copy = frame(bar, "copy", direction="vertical", gap=1, sizing=("fill", "hug"))
    text(copy, title, size=16, style="Medium")
    text(copy, subtitle, size=12, color=V("muted"))


def thread(parent, closed=False):
    body = frame(parent, "thread", direction="vertical", gap=8, pad=12, fill=V("bg"), sizing=("fill", "fill"))
    day = frame(body, "day", direction="horizontal", sizing=("fill", "hug"), main="center")
    text(day, "сегодня", size=12, color=V("muted"))
    bubble(body, "Монтаж с 10, местный проектор уже стоит.", "10:14", mine=False, author="Харченко", width=250)
    bubble(body, "Беру два монитора на трибуну.", "10:16", mine=True, width=220)
    if closed:
        note = frame(body, "lock", direction="horizontal", pad=[8, 10], radius=8, fill=V("mutedSurface"), sizing=("fill", "hug"), main="center")
        text(note, "Мероприятие завершено. Писать нельзя.", size=13, color=V("muted"))
    return body


def tokens():
    d.add("text.loadFont", {"path": str(FONT)})
    d.add("page.rename", {"name": "Чат"})
    d.add("page.setBackground", {"color": "#101114"})
    d.add("variable.createCollection", {"name": "Цвет"})
    for name, value in {
        "bg": "#0b0c0e",
        "panel": "#161719",
        "mutedSurface": "#1c1d20",
        "ink": "#f4f5f6",
        "muted": "#8a8f98",
        "line": "#26272b",
        "accent": "#009ee3",
    }.items():
        d.add("variable.create", {"collection": "Цвет", "name": name, "type": "color", "value": value})


def desktop():
    root = frame(None, "01 Десктоп", w=1440, h=900, x=80, y=80, fill=V("bg"), radius=12, clip=True, stroke=V("line"))
    stage = frame(root, "stage", direction="horizontal", sizing=("fill", "fill"))
    cal = frame(stage, "calendar", direction="vertical", pad=20, fill="#101114", sizing=("fill", "fill"))
    text(cal, "ноябрь 2026", size=22, style="Medium", color=V("muted"))
    text(cal, "Календарь остаётся. Чат — колонка справа, не на весь монитор.", size=14, color=V("muted"), wrap=True)
    col = frame(stage, "chat", w=420, direction="vertical", fill=V("bg"), stroke=V("line"), sizing=("fixed", "fill"), clip=True)
    header(col, "НЕС_Юность_Ревматологи", "чат мероприятия")
    thread(col)
    composer(col)


def phone(name, x, closed=False):
    root = frame(None, name, w=390, h=844, x=x, y=80, fill=V("bg"), radius=28, clip=True, stroke=V("line"))
    header(root, "НЕС_Юность", "завершено · только чтение" if closed else "чат мероприятия")
    thread(root, closed=closed)
    if closed:
        bar = frame(root, "closed", h=64, direction="horizontal", pad=[12, 16], fill=V("panel"), stroke=V("line"), sizing=("fill", "fixed"), main="center", cross="center")
        text(bar, "Мероприятие завершено. Писать нельзя.", size=13, color=V("muted"), align="center")
    else:
        composer(root)


def main():
    tokens()
    desktop()
    phone("02 Телефон", 1600)
    phone("03 Телефон закрыт", 2060, closed=True)
    out = ROOT / "chat.json"
    out.write_text(json.dumps(d.cmds, ensure_ascii=False, indent=2))
    print(out, len(d.cmds))


if __name__ == "__main__":
    main()
