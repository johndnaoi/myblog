"""Check generated pages, same-site links, anchors, image assets and search data."""

import json
import re
import tomllib
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1] / "public"
HOST = "myblog.356018.xyz"
COLLECTIONS = json.loads((ROOT.parent / "data/notebook.json").read_text(encoding="utf-8"))["collections"]
DIRECTIONS = json.loads((ROOT.parent / "data/directions.json").read_text(encoding="utf-8"))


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
        text = path.read_text(encoding="utf-8")
        page.feed(text)
        pages[path.resolve()] = page
        if "%!" in text:
            errors.append(f"{path.relative_to(ROOT)}: template formatting error.")
        if re.search(r"(?:localhost|127\.0\.0\.1):\d+", text):
            errors.append(f"{path.relative_to(ROOT)}: development URLs in production output.")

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
    direction_ids = {item["id"] for item in DIRECTIONS["tracks"]}
    group_ids = {item["id"] for item in DIRECTIONS["groups"]}
    if len(direction_ids) != len(DIRECTIONS["tracks"]) or len(group_ids) != len(DIRECTIONS["groups"]) or direction_ids & group_ids:
        errors.append("Knowledge groups and directions must have unique, disjoint IDs.")
    for direction in DIRECTIONS["tracks"]:
        if direction.get("group") not in group_ids:
            errors.append(f"{direction['id']}: missing or invalid knowledge group.")
    chapter_ids = {item["id"] for item in DIRECTIONS["chapters"]}
    source_metadata = {}
    for path in (ROOT.parent / "content/posts").rglob("*.md"):
        text = path.read_text(encoding="utf-8")
        if not text.startswith("+++"):
            errors.append(f"{path.name}: expected TOML front matter.")
            continue
        metadata = tomllib.loads(text.split("+++", 2)[1])
        if metadata.get("draft") or path.name == "_index.md":
            continue
        slug = path.parent.name if path.name == "index.md" else path.stem
        source_metadata[f"/posts/{slug}/"] = metadata
        directions = metadata.get("directions", [])
        if not isinstance(directions, list) or not directions:
            errors.append(f"{slug}: missing direction assignment.")
        elif any(item not in direction_ids for item in directions) or len(set(directions)) != len(directions):
            errors.append(f"{slug}: invalid or duplicate directions.")
        if metadata.get("chapter") not in chapter_ids:
            errors.append(f"{slug}: invalid chapter.")
    expected_slugs = {
        slug for collection in COLLECTIONS
        for slug in [collection["handbook"], *collection["guides"]]
    }
    expected_urls = set(source_metadata)
    if not {f"/posts/{slug}/" for slug in expected_slugs}.issubset(expected_urls):
        errors.append("Missing source article from the existing notebook collections.")
    if not isinstance(search, list) or {item["url"] for item in search} != expected_urls or len(search) != len(expected_urls):
        errors.append("Search index does not match the published articles, or contains duplicates.")
    for item in search:
        if not all(item.get(key) for key in ("title", "url", "content", "description")):
            errors.append(f"Incomplete search entry: {item.get('title')}")
        if re.search(r"[A-Za-z]:\\", item["content"]):
            errors.append(f"Machine-local path leaked into {item['title']}")
        metadata = source_metadata.get(item["url"], {})
        if item.get("directionIds") != metadata.get("directions") or item.get("chapterId") != metadata.get("chapter"):
            errors.append(f"Search classification differs from source: {item['url']}")
        assigned = [track for track in DIRECTIONS["tracks"] if track["id"] in metadata.get("directions", [])]
        group_names = {group["title"] for group in DIRECTIONS["groups"] if any(track["group"] == group["id"] for track in assigned)}
        aliases = {alias for track in assigned for alias in track.get("aliases", [])}
        if set(item.get("groups", [])) != group_names or set(item.get("aliases", [])) != aliases:
            errors.append(f"Search group or legacy aliases differ from source: {item['url']}")
    for group in DIRECTIONS["groups"]:
        members = {track["id"] for track in DIRECTIONS["tracks"] if track["group"] == group["id"]}
        path = (ROOT / "directions" / group["id"] / "index.html").resolve()
        page = pages.get(path)
        if not members or not page:
            errors.append(f"{group['id']}: empty group or missing group page.")
            continue
        actual = {urlsplit(link).path for _, link in page.links if urlsplit(link).path in {f"/directions/{id}/" for id in direction_ids}}
        if actual != {f"/directions/{id}/" for id in members}:
            errors.append(f"{group['id']}: group direction links do not match the data.")
        for overview in ["index.html", "directions/index.html"]:
            overview_page = pages[(ROOT / overview).resolve()]
            if f"group-{group['id']}" not in overview_page.ids:
                errors.append(f"{overview}: missing group anchor for {group['id']}.")
    for direction in DIRECTIONS["tracks"]:
        path = (ROOT / "directions" / direction["id"] / "index.html").resolve()
        page = pages.get(path)
        if not page or not chapter_ids.issubset(page.ids):
            errors.append(f"{direction['id']}: missing direction page or chapter anchors.")
            continue
        actual = {urlsplit(link).path for _, link in page.links if link.startswith("/posts/")}
        expected = {url for url, meta in source_metadata.items() if direction["id"] in meta.get("directions", [])}
        if actual - {"/posts/"} != expected:
            errors.append(f"{direction['id']}: direction article links do not match source assignments.")
    if any(urlsplit(link).path in expected_urls for _, link in pages[(ROOT / "index.html").resolve()].links):
        errors.append("Homepage must link to directions, not individual articles.")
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
