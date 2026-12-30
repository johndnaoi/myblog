"""Import BswM, NM and combined ComM/CanSM notes without modifying sources.

python scripts/import-state-notes.py --source "E:\\AutoSar\\Document"
Existing destination files require explicit --force after reviewing local edits.
"""

import argparse
import html
import json
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
COLLECTIONS = json.loads((ROOT / "data/notebook.json").read_text(encoding="utf-8"))["collections"]
RELATED = "\n\n## 配套阅读 {#related}\n\n" + "\n".join(
    f"- [{item['title']}](/posts/{item['handbook']}/)" for item in COLLECTIONS
)

REFERENCE_LINKS = {
    "bswm-cycle": "/posts/bswm-handbook/#processing",
    "bswm-immediate": "/posts/bswm-handbook/#configuration",
    "bswm-action": "/posts/bswm-handbook/#engine",
    "bswm-main": "/posts/bswm-handbook/#engine-main",
    "bswm-cansm": "/posts/bswm-handbook/#integration",
    "bswm-init": "/posts/bswm-handbook/#engine-init",
    "ecu-wakeup": "/posts/ecum-handbook/#ecu-wakeup",
    "ecu-run": "/posts/ecum-handbook/#ecu-run",
    "ecu-shutdown": "/posts/ecum-handbook/#ecu-shutdown",
    "nm-states": "/posts/nm-handbook/#states",
    "nm-repeat": "/posts/nm-handbook/#network-mode",
    "nm-normal": "/posts/nm-handbook/#network-mode",
    "nm-ready": "/posts/nm-handbook/#network-mode",
    "nm-prepare": "/posts/nm-handbook/#prepare-bus-sleep",
    "nm-timeout": "/posts/nm-handbook/#pdu-timers",
    "nm-cbv": "/posts/nm-handbook/#pdu-format",
    "nm-netreq": "/posts/nm-handbook/#states",
    "nm-rx": "/posts/nm-handbook/#tx-rx",
    "nm-rx-api": "/posts/nm-handbook/#tx-rx",
    "nm-timeout-ex": "/posts/nm-handbook/#pdu-timers",
}

SUBHEADINGS = {
    "bswm": {"3.1": "engine-init", "3.2": "engine-input", "3.3": "engine-immediate",
             "3.4": "engine-arbitration", "3.5": "engine-actions", "3.6": "engine-main",
             "5.1": "esh", "5.2": "cc"},
    "nm": {"2.1": "network-mode", "2.2": "prepare-bus-sleep", "2.3": "bus-sleep",
           "3.1": "pdu-format", "3.2": "tx-rx"},
    "communication": {"1.1": "comm-states", "1.2": "comm-tables", "1.4": "comm-timers",
                      "2.2": "pre-fullcom", "2.3": "pre-nocom", "2.4": "busoff",
                      "3.1": "request-full", "3.2": "release-network"},
}


def toml(value):
    # JSON strings and arrays used here are also valid TOML values.
    return json.dumps(value, ensure_ascii=False)


def import_markdown(item, source):
    text = (source / item["sourceMarkdown"]).read_text(encoding="utf-8-sig")
    text = re.sub(r"^# .+\n", "", text, count=1).lstrip()
    # Keep filenames and project-relative references, remove workstation paths.
    text = re.sub(r"`[A-Za-z]:\\([^`]+)`",
                  lambda match: "`" + match.group(1).rsplit("\\", 1)[-1] + "`", text)
    text = text.replace(f']({item["sourceSimulator"]})', f'](/lab/{item["lab"]}/)')

    number = 0

    def anchor_heading(match):
        nonlocal number
        heading = match.group(1)
        anchor = item["anchors"][number]
        number += 1
        return f"## {heading} {{#{anchor}}}"

    text = re.sub(r"^## (.+)$", anchor_heading, text, flags=re.MULTILINE)
    if number != len(item["anchors"]):
        raise ValueError(f"Unexpected section count in {item['id']}; review source headings.")

    def subheading(match):
        heading = match.group(1)
        number = re.match(r"(\d+\.\d+)", heading)
        anchor = SUBHEADINGS[item["id"]].get(number.group(1)) if number else None
        return f"### {heading}" + (f" {{#{anchor}}}" if anchor else "")

    text = re.sub(r"^### (.+)$", subheading, text, flags=re.MULTILINE)
    front = {
        "title": item["bookTitle"],
        "date": "2026-12-26T09:00:00+08:00",
        "draft": False,
        "description": item["description"],
        "tags": item["tags"],
        "categories": [item["category"]],
        "modules": item["modules"],
        "collection": item["id"],
        "directions": item["directions"],
        "chapter": "reference",
        "lab": item["lab"],
        "topic": "reference",
        "icon": item["icon"],
        "eyebrow": f"{item['shortTitle'].upper()} / COMPLETE HANDBOOK",
        "shortTitle": f"{item['shortTitle']} 完整手册",
        "weight": item["weight"],
        "sourceNote": f"根据个人学习文档整理，保留原文结构、工程配置、代码位置与 {item['images']} 张配图。本次未重新核验工程源码；文中的标准概括与工程结论请结合原始规范、编译路径和配置复核。",
        "editorialNote": item["warning"],
    }
    content = "+++\n" + "\n".join(
        f"{key} = {'false' if value is False else toml(value)}" for key, value in front.items()
    ) + "\n+++\n\n"
    intro = f"> [阅读模块导读](/posts/{item['guides'][0]}/) · [打开配套动态演示](/lab/{item['lab']}/)\n\n"
    return content + intro + text + RELATED + "\n"


def import_simulator(item, source):
    text = (source / item["sourceSimulator"]).read_text(encoding="utf-8-sig")
    if re.search(r"<script\b[^>]*src=|\bfetch\s*\(", text, re.IGNORECASE):
        raise ValueError("External simulator dependency needs review.")
    text = text.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">', 1)
    text = text.replace(
        "</head>",
        '<link rel="stylesheet" href="/css/ecum-lab.css?v=workbench-20261226">\n'
        '<script defer src="/js/lab-workbench.js?v=workbench-20261226"></script>\n</head>',
        1,
    )
    text = text.replace("<body>", f'<body class="model-{item["id"]}">', 1)
    notice = (
        f'<div class="model-warning"><b>教学模型边界：</b>{html.escape(item["warning"])} '
        f'<a href="/posts/{item["handbook"]}/" target="_blank" rel="noopener">阅读完整手册</a> · '
        f'<a href="/lab/?model={item["lab"]}" target="_blank" rel="noopener">返回实验室</a></div>'
    )
    text = text.replace('<div id="wrap">', notice + '\n<div id="wrap">', 1)
    old_dynamic = '"../AUTOSAR标准依据/index.html#\'+a+\'"'
    new_dynamic = '"\'+notebookRef(a)+\'"'
    text = text.replace(old_dynamic, new_dynamic)
    text = text.replace('../AUTOSAR标准依据/index.html', f'/posts/{item["handbook"]}/#reference')
    text = text.replace("打开 AUTOSAR 标准依据截图库", "打开配套手册与标准配图索引")
    text = text.replace("AUTOSAR 依据（点开新标签页看标准原文截图）", "配套笔记（新标签页打开对应章节与配图）")
    helper = (
        "<script>\nvar NOTEBOOK_REFS=" + json.dumps(REFERENCE_LINKS, ensure_ascii=False) + ";\n"
        "function notebookRef(a){return NOTEBOOK_REFS[a]||"
        + json.dumps(f'/posts/{item["handbook"]}/#reference') + ";}\n</script>\n"
    )
    # Install before original scripts: NM renders reference links on initialization.
    text = text.replace("<script>", helper + "<script>", 1)
    if "AUTOSAR标准依据/" in text or re.search(r"[A-Za-z]:\\", text):
        raise ValueError(f"Unresolved local dependency in {item['id']}")
    # Original legends refer to yellow/orange; the local notebook stylesheet uses cyan.
    text = text.replace("黄色", "青色").replace("橙色", "亮青色")
    if item["id"] == "nm":
        # Expose the existing tick, unchanged, to the shared pause/step controls.
        text = text.replace("setInterval(function(){", "window.notebookNmTick=function(){", 1)
        text = text.replace("},1000);", "};\nwindow.notebookNmTimer=setInterval(window.notebookNmTick,1000);", 1)
    return text


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", required=True, type=Path)
    parser.add_argument("--module", choices=["all", "bswm", "nm", "communication"], default="all")
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()
    selected = [item for item in COLLECTIONS if "sourceDirectory" in item and args.module in ("all", item["id"])]
    prepared = []
    # Validate the entire batch before touching any destination.
    for item in selected:
        source = args.source / item["sourceDirectory"]
        bundle = ROOT / "content/posts" / item["handbook"]
        target = ROOT / "static/lab" / item["lab"] / "index.html"
        for file in (bundle / "index.md", target):
            if file.exists() and not args.force:
                parser.error(f"Refusing to overwrite {file}; review edits and pass --force.")
        images = sorted((source / "images").glob("*.png"))
        if len(images) != item["images"]:
            parser.error(f"Expected {item['images']} images in {source}, found {len(images)}.")
        prepared.append((item, source, bundle, target, import_markdown(item, source), import_simulator(item, source)))

    for item, source, bundle, target, markdown, simulator in prepared:
        bundle.mkdir(parents=True, exist_ok=True)
        (bundle / "index.md").write_text(markdown, encoding="utf-8")
        shutil.copytree(source / "images", bundle / "images", dirs_exist_ok=True)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(simulator, encoding="utf-8")
        print(f"Imported {item['id']}: handbook, {item['images']} images, teaching simulator.")


if __name__ == "__main__":
    main()
