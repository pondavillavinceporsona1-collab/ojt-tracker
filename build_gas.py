"""
Bundles the local OJT Tracker web app into Google Apps Script (gas/dist/) files
ready for copy-paste into the Apps Script editor or `clasp push`.

Usage:
    python build_gas.py
"""
from __future__ import annotations

import pathlib
import re
import shutil

ROOT = pathlib.Path(__file__).resolve().parent
SRC = ROOT / "src"
GAS = ROOT / "gas"
DIST = GAS / "dist"


def main() -> None:
    DIST.mkdir(parents=True, exist_ok=True)

    css = (SRC / "styles.css").read_text(encoding="utf-8")
    bridge_js = (SRC / "api-bridge.js").read_text(encoding="utf-8")
    app_js = (SRC / "app.js").read_text(encoding="utf-8")

    # Guard against accidental literal closing script tags inside JS sources
    for name, content in [("api-bridge.js", bridge_js), ("app.js", app_js)]:
        if re.search(r"</script", content, re.IGNORECASE):
            raise SystemExit(f"ERROR: Found raw </script inside src/{name}. Escape or split it first.")

    # Copy backend files verbatim
    shutil.copy2(GAS / "Code.gs", DIST / "Code.gs")
    shutil.copy2(GAS / "appsscript.json", DIST / "appsscript.json")

    # Wrap CSS & JS for HtmlService include()
    styles_html = f"<style>\n{css}\n</style>\n"
    appscript_html = f"<script>\n{bridge_js}\n\n{app_js}\n</script>\n"

    index_html = """<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <base target="_top" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>OJT Daily Time Record</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,600;12..96,700&family=Chivo+Mono:wght@400;500;600&family=Source+Sans+3:wght@400;500;600&display=swap" rel="stylesheet" />
  <?!= include('Styles'); ?>
</head>
<body>
  <div id="app-root"></div>
  <div id="print-root" aria-hidden="true"></div>
  <?!= include('AppScript'); ?>
</body>
</html>
"""

    (DIST / "Styles.html").write_text(styles_html, encoding="utf-8")
    (DIST / "AppScript.html").write_text(appscript_html, encoding="utf-8")
    (DIST / "Index.html").write_text(index_html, encoding="utf-8")

    print("Built Google Apps Script bundle in gas/dist/:")
    for fname in ["Code.gs", "appsscript.json", "Index.html", "Styles.html", "AppScript.html"]:
        fpath = DIST / fname
        print(f"  - {fname:18s} {fpath.stat().st_size:>8,} bytes")


if __name__ == "__main__":
    main()
