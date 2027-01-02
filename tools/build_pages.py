"""Turns the pages players read into plain, full web pages in dist/site, so nobody has to read them through GitHub's own
screens. Adapted from Voyager Access's tools/build_pages_site.py. build.ps1 runs it, so the web pages always match.
It also puts the changelog in the app, for Control+F12.

Usage: python tools/build_pages.py
"""
import html
import json
import re
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
OUT = REPO / "dist" / "site"
# Markdown file, web page, name in the links at the top of every page.
PAGES = [
    ("GETTING-STARTED.md", "index.html", "Getting started"),
    ("TIPS.md", "tips.html", "Tips"),
    ("GAMES.md", "games.html", "Games that work"),
    ("CHANGELOG.md", "changelog.html", "New in RetroAccess"),
    ("ACCESSIBILITY.md", "accessibility.html", "Accessibility"),
]
WEB = {source: page for source, page, _ in PAGES}


def whats_new():
    """One line for each thing in the changelog. The first line of a version starts with its number."""
    lines, version = [], ""
    for line in (REPO / "CHANGELOG.md").read_text(encoding="utf-8").splitlines():
        number = re.match(r"^Version (\S+)$", line)
        if number:
            version = f"Version {number.group(1)}. "
        elif line.strip() and not line.startswith("#"):
            lines.append(version + re.sub(r"^- ", "", line))
            version = ""
    code = "// Made from CHANGELOG.md by tools/build_pages.py. Change that file, not this one.\nconst WHATS_NEW = "
    (REPO / "app/page/whats-new.js").write_text(code + json.dumps(lines, ensure_ascii=False, indent=2) + ";\n", encoding="utf-8", newline="\n")


def link(target):
    if target in WEB:
        return WEB[target]
    if re.match(r"^(https|mailto):", target):
        return target
    raise SystemExit(f"A page links to {target}, which is not on the website.")


def inline(text):
    out = html.escape(text, quote=False)
    out = re.sub(r"`([^`]+)`", r"<code>\1</code>", out)
    out = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", out)
    return re.sub(r"\[([^\]]+)\]\(([^)]+)\)", lambda m: f'<a href="{html.escape(link(m.group(2)))}">{m.group(1)}</a>', out)


def markdown_to_html(text):
    parts, para, kind = [], [], None

    def flush():
        if para:
            parts.append(f"<p>{inline(' '.join(para))}</p>")
            para.clear()

    def close():
        nonlocal kind
        if kind:
            parts.append(f"</{kind}>")
            kind = None

    for line in map(str.strip, text.splitlines()):
        heading = re.match(r"^(#{1,6})\s+(.*)$", line)
        item = re.match(r"^(-|\d+\.)\s+(.*)$", line)
        if item:
            flush()
            wanted = "ul" if item.group(1) == "-" else "ol"
            if kind != wanted:
                close()
                parts.append(f"<{wanted}>")
                kind = wanted
            parts.append(f"<li>{inline(item.group(2))}</li>")
        elif heading or not line:
            flush()
            close()
            if heading:
                level = len(heading.group(1))
                parts.append(f"<h{level}>{inline(heading.group(2))}</h{level}>")
        else:
            close()
            para.append(line)
    flush()
    close()
    return "\n".join(parts)


STYLE = """
    body { font-family: Arial, sans-serif; font-size: 1.125rem; line-height: 1.6; color: #111; background: #fff; margin: 0; }
    .block { max-width: 75ch; margin: 0 auto; padding: 0 16px; }
    main { padding: 16px 0; }
    nav ul { list-style: none; margin: 0; padding: 12px 0; display: flex; flex-wrap: wrap; gap: 8px 24px; }
    nav a { display: inline-block; padding: 4px 0; }
    nav a[aria-current] { font-weight: bold; }
    a { color: #0b57d0; }
    a:focus-visible { outline: 3px solid #111; outline-offset: 2px; }
    .skip { position: absolute; left: 8px; top: -60px; background: #fff; color: #111; border: 2px solid #111; padding: 8px 10px; }
    .skip:focus { top: 8px; }
    h1, h2, h3 { line-height: 1.3; }
    code { font-family: Consolas, "Courier New", monospace; overflow-wrap: anywhere; }
    @media (prefers-color-scheme: dark) {
      body { color: #eee; background: #121212; }
      a { color: #8ab4f8; }
      a:focus-visible { outline-color: #eee; }
      .skip { background: #121212; color: #eee; border-color: #eee; }
    }
"""


def page(source, name):
    text = (REPO / source).read_text(encoding="utf-8")
    title = re.match(r"# (.+)", text).group(1).strip()
    if "RetroAccess" not in title:
        title += " - RetroAccess"
    links = "\n".join(f'      <li><a href="{p}"{" aria-current=" + chr(34) + "page" + chr(34) if p == name else ""}>{label}</a></li>' for _, p, label in PAGES)
    return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{html.escape(title)}</title>
  <style>{STYLE}</style>
</head>
<body>
  <a class="skip" href="#main">Skip to main content</a>
  <header><nav class="block" aria-label="RetroAccess pages">
    <ul>
{links}
    </ul>
  </nav></header>
  <main id="main" tabindex="-1"><div class="block">
{markdown_to_html(text)}
  </div></main>
</body>
</html>
"""


if __name__ == "__main__":
    whats_new()
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / ".nojekyll").write_text("", encoding="utf-8")
    for source, name, _ in PAGES:
        made = page(source, name)
        if "**" in made or "](" in made:
            raise SystemExit(f"{source} has Markdown that did not turn into a web page.")
        (OUT / name).write_text(made, encoding="utf-8")
    print(f"Made {len(PAGES)} web pages in {OUT}")
