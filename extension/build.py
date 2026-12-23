# Purpose: put the website and the side panel together in one folder that Chrome can load
# Inputs:  site/, extension/
# Outputs: extension/dist/ (load this folder at chrome://extensions)
# Run from the project folder: python3 extension/build.py

from pathlib import Path
import shutil

here = Path("extension")
target = here / "dist"
shutil.copytree("site", target, dirs_exist_ok=True, ignore=shutil.ignore_patterns("database", ".DS_Store"))
for name in ("manifest.json", "background.js", "listing.js", "map_pin.js", "panel.js", "panel.css"):
    shutil.copy(here / name, target / name)
shutil.copytree(here / "icons", target / "icons", dirs_exist_ok=True)

page = (target / "index.html").read_text(encoding="utf-8")
changes = [
    ('<html lang="en">', '<html lang="en" class="panel">'),
    ("</header>", '</header>\n<section id="room" aria-live="polite"></section>'),
    ("</body>", '<link rel="stylesheet" href="panel.css">\n<script src="panel.js"></script>\n</body>'),
]
for old, new in changes:
    assert page.count(old) == 1, old
    page = page.replace(old, new)
(target / "panel.html").write_text(page, encoding="utf-8")
print("ready:", target.resolve())
