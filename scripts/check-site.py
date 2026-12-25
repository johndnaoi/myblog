"""Check generated pages, same-site links, anchors, image assets and search data."""

import json
import re
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1] / "public"
HOST = "myblog.356018.xyz"


class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.ids = set()
        self.links = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if attrs.get("id"):
            self.ids.add(attrs["id"])
        for key in ("href", "src"):
            if attrs.get(key):
                self.links.append((tag, attrs[key]))


def main():
    pages = {}
    errors = []
    for path in ROOT.rglob("*.html"):
        page = Page()
        page.feed(path.read_text(encoding="utf-8"))
        pages[path.resolve()] = page

    for path, page in pages.items():
        for tag, link in page.links:
            parsed = urlsplit(link)
            if parsed.scheme and parsed.scheme not in ("https", "http"):
                continue
            if parsed.netloc and parsed.hostname != HOST:
                continue
            relative = unquote(parsed.path)
            if not relative:
                target = path
            elif relative.startswith("/"):
                target = ROOT / relative.lstrip("/")
            else:
                target = path.parent / relative
            if target.is_dir():
                target /= "index.html"
            target = target.resolve()
            if not target.exists():
                errors.append(f"{path.relative_to(ROOT)}: missing {tag} resource {link}")
                continue
            if parsed.fragment and target in pages:
                fragment = unquote(parsed.fragment)
                if fragment not in pages[target].ids:
                    errors.append(f"{path.relative_to(ROOT)}: missing anchor {link}")

    search = json.loads((ROOT / "index.json").read_text(encoding="utf-8"))
    if not isinstance(search, list) or len(search) != 5:
        errors.append("Expected exactly 5 published EcuM notes in the search index.")
    for item in search:
        if not all(item.get(key) for key in ("title", "url", "content", "description")):
            errors.append(f"Incomplete search entry: {item.get('title')}")
        if re.search(r"[A-Za-z]:\\", item["content"]):
            errors.append(f"Machine-local path leaked into {item['title']}")
    images = list((ROOT / "posts/ecum-handbook/images").glob("*.png"))
    if len(images) != 19:
        errors.append(f"Expected 19 handbook images, found {len(images)}.")
    simulator = (ROOT / "lab/ecum/index.html").read_text(encoding="utf-8")
    if "../AUTOSAR标准依据/" in simulator:
        errors.append("Simulator still contains a broken local reference.")

    if errors:
        print("\n".join(errors))
        raise SystemExit(1)
    print(f"PASS: {len(pages)} HTML pages, all local links and anchors, 5 search entries, 19 diagrams.")


if __name__ == "__main__":
    main()
