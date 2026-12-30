"""Import user-owned EcuM learning material into a self-contained Hugo bundle.

Usage:
  python scripts/import-ecum.py --source "E:\\AutoSar\\Document\\EcuM状态管理学习文档"

Existing generated text is not overwritten unless --force is supplied.
The original source directory is never modified.
"""

import argparse
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ANCHORS = {
    "0": "architecture",
    "1": "ecu-phase",
    "2": "configuration",
    "3": "ecu-startup",
    "4": "ecu-run",
    "5": "prepare-shutdown",
    "6": "ecu-sleep",
    "7": "ecu-shutdown",
    "8": "ecu-wakeup",
    "9": "scheduling",
    "10": "flow",
    "11": "fixed",
    "12": "api",
    "13": "checklist",
}
FRONT_MATTER = '''+++
title = "EcuM 状态管理：从启动到休眠的完整链路"
date = "2026-12-25T21:00:00+08:00"
draft = false
description = "结合 S32K144 工程笔记与 AUTOSAR CP 4.4.0，完整梳理 EcuM Flex、BswM ESH、启动、休眠、关机与唤醒验证。"
tags = ["EcuM", "AUTOSAR", "BswM", "状态管理"]
categories = ["ECU 状态管理"]
topic = "reference"
icon = "book"
eyebrow = "THE COMPLETE HANDBOOK"
shortTitle = "EcuM 完整手册"
weight = 50
modules = ["ecum"]
collection = "ecum"
directions = ["autosar"]
chapter = "reference"
lab = "ecum"
sourceNote = "根据个人 EcuM 学习文档整理，保留工程配置、调用链与 19 张标准配图。工程结论来自原始笔记，本次未重新核验工程源码；配置与空桩行为仅适用于文中工程。"
+++

'''

SIMULATOR_STYLE = (
    '<link rel="stylesheet" href="/css/ecum-lab.css?v=workbench-20261226">\n'
    '<script defer src="/js/lab-workbench.js?v=workbench-20261226"></script>\n'
)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()
    source = args.source.resolve()
    markdown_source = source / "EcuM状态管理学习文档.md"
    simulator_source = source / "EcuM动态状态图.html"
    bundle = ROOT / "content/posts/ecum-handbook"
    simulator_target = ROOT / "static/lab/ecum/index.html"
    targets = [bundle / "index.md", simulator_target]
    if not args.force:
        for target in targets:
            if target.exists():
                parser.error(f"Refusing to overwrite {target}; review changes and use --force.")
    for required in [markdown_source, simulator_source, source / "images"]:
        if not required.exists():
            parser.error(f"Source not found: {required}")

    markdown = markdown_source.read_text(encoding="utf-8-sig")
    # Remove the duplicated H1 and replace machine-specific filesystem paths.
    markdown = re.sub(r"^# .+\n", "", markdown, count=1).lstrip()
    markdown = re.sub(
        r"> - \*\*工程\*\*：`[^`]+`",
        "> - **工程**：`S32K144_Start_new_IAR`（下文路径均相对该工程根目录）",
        markdown,
    )
    markdown = re.sub(
        r"> - \*\*标准\*\*：`[^`]+`",
        "> - **标准**：`AUTOSAR_SWS_ECUStateManager.pdf`",
        markdown,
    )

    def heading_anchor(match):
        heading = match.group(1)
        number = re.match(r"(\d+)\.", heading)
        anchor = ANCHORS.get(number.group(1)) if number else "reference"
        return f"## {heading} {{#{anchor}}}"

    markdown = re.sub(r"^## (.+)$", heading_anchor, markdown, flags=re.MULTILINE)
    bundle.mkdir(parents=True, exist_ok=True)
    (bundle / "index.md").write_text(FRONT_MATTER + markdown, encoding="utf-8")
    shutil.copytree(source / "images", bundle / "images", dirs_exist_ok=True)

    simulator = simulator_source.read_text(encoding="utf-8-sig")
    simulator = simulator.replace(
        '<meta charset="utf-8">',
        '<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">',
        1,
    )
    simulator = simulator.replace("</head>", SIMULATOR_STYLE + "</head>", 1)
    simulator = simulator.replace(
        '<div id="wrap">',
        '<div class="model-warning"><b>教学模型说明：</b>本演示采用经典状态集与加速定时器，帮助理解阶段、条件和调用顺序，'
        '不是文中 Flex 工程的逐周期仿真。实际工程的 RUN / POST_RUN / NvM 等待由 BswM ESH 仲裁，'
        '请结合<a href="/posts/ecum-handbook/#architecture" target="_blank" rel="noopener" style="color:inherit">完整工程笔记</a>阅读。</div>\n<div id="wrap">',
        1,
    )
    simulator = simulator.replace(
        'href="../AUTOSAR标准依据/index.html"',
        'href="/posts/ecum-handbook/#reference"',
    ).replace("打开 AUTOSAR 标准依据截图库", "打开配套笔记与标准配图索引")
    simulator = simulator.replace(
        '../AUTOSAR标准依据/index.html#\'+a+\'',
        '/posts/ecum-handbook/#\'+(a==="ecu-wakeup-val"?"ecu-wakeup":a)+\'',
    )
    simulator = simulator.replace(
        "AUTOSAR 依据（点开新标签页看标准原文截图）",
        "配套学习笔记（新标签页打开对应章节，内含标准配图）",
    ).replace("见配套 BswM 动态图", "见配套工程笔记")
    simulator = simulator.replace("黄色", "青色").replace("橙色", "亮青色")
    # Make the original SVG states and transition edges operable with a keyboard.
    simulator = simulator.replace("</body>", """
<script>
document.querySelectorAll(".state,.edge").forEach(function(el){
  el.setAttribute("tabindex","0");el.setAttribute("role","button");
  el.setAttribute("aria-label",el.textContent.trim()||("查看状态跳转 "+el.id));
  el.addEventListener("keydown",function(event){if(event.key==="Enter"||event.key===" "){event.preventDefault();el.dispatchEvent(new MouseEvent("click",{bubbles:true}));}});
});
</script>
</body>""")
    simulator_target.parent.mkdir(parents=True, exist_ok=True)
    simulator_target.write_text(simulator, encoding="utf-8")
    print(f"Imported handbook, {len(list((bundle / 'images').glob('*.png')))} images, and teaching simulator.")


if __name__ == "__main__":
    main()
