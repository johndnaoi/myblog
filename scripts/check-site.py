"""Check generated pages, same-site links, anchors, image assets and search data."""

import json
import re
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1] / "public"
HOST = "myblog.356018.xyz"
COLLECTIONS = json.loads((ROOT.parent / "data/notebook.json").read_text(encoding="utf-8"))["collections"]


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

    # Hugo server rewrites absolute URLs by default; never publish preview output.
    home = (ROOT / "index.html").read_text(encoding="utf-8")
    if re.search(r"(?:localhost|127\.0\.0\.1):\d+", home):
        errors.append("public/ contains development URLs. Stop previews targeting public/ and run npm run build.")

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
    expected_slugs = {
        slug for collection in COLLECTIONS
        for slug in [collection["handbook"], *collection["guides"]]
    }
    expected_urls = {f"/posts/{slug}/" for slug in expected_slugs}
    if not isinstance(search, list) or {item["url"] for item in search} != expected_urls:
        errors.append("Search index does not match the published notebook collections.")
    for item in search:
        if not all(item.get(key) for key in ("title", "url", "content", "description")):
            errors.append(f"Incomplete search entry: {item.get('title')}")
        if re.search(r"[A-Za-z]:\\", item["content"]):
            errors.append(f"Machine-local path leaked into {item['title']}")
    image_count = 0
    for collection in COLLECTIONS:
        images = list((ROOT / "posts" / collection["handbook"] / "images").glob("*.png"))
        image_count += len(images)
        if len(images) != collection["images"]:
            errors.append(f"{collection['id']}: expected {collection['images']} images, found {len(images)}.")
        simulator_path = ROOT / "lab" / collection["lab"] / "index.html"
        simulator = simulator_path.read_text(encoding="utf-8")
        if "../AUTOSAR标准依据/" in simulator or re.search(r"[A-Za-z]:\\", simulator):
            errors.append(f"{collection['id']}: simulator contains a local reference.")
    # Check all dynamically constructed simulator reference URLs as well.
    from importlib.util import spec_from_file_location, module_from_spec
    spec = spec_from_file_location("state_import", ROOT.parent / "scripts/import-state-notes.py")
    importer = module_from_spec(spec)
    spec.loader.exec_module(importer)
    for link in importer.REFERENCE_LINKS.values():
        parsed = urlsplit(link)
        target = (ROOT / parsed.path.lstrip("/") / "index.html").resolve()
        if target not in pages or parsed.fragment not in pages[target].ids:
            errors.append(f"Invalid dynamic simulator reference: {link}")

    if errors:
        print("\n".join(errors))
        raise SystemExit(1)
    print(f"PASS: {len(pages)} HTML pages, all local links and anchors, {len(search)} search entries, {image_count} diagrams, {len(COLLECTIONS)} simulators.")


if __name__ == "__main__":
    main()
