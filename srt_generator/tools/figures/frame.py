#
# Render one moment of an animated figure to PNG, to check it without
# watching the loop: the SVG is inlined in a page, its animations paused at
# the given second, and headless Chrome takes the screenshot.
#
#   uv run python tools/figures/frame.py docs/images/runs.svg 9 frame.png
#
# Needs Google Chrome; set CHROME to its binary if it is not in
# /Applications.
#

import argparse
import os
import re
import subprocess
import tempfile
from pathlib import Path

CHROME = os.environ.get(
    "CHROME", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
)


def main(argv=None):
    parser = argparse.ArgumentParser(prog="frame")
    parser.add_argument("svg", type=Path)
    parser.add_argument("seconds", type=float)
    parser.add_argument("png", type=Path)
    args = parser.parse_args(argv)

    source = args.svg.read_text()
    width, height = re.search(r'viewBox="0 0 (\d+) (\d+)"', source).groups()
    page = (
        '<html><body style="margin:0">' + source +
        "<script>const s = document.querySelector('svg');"
        f"s.pauseAnimations(); s.setCurrentTime({args.seconds});</script></body></html>"
    )

    with tempfile.NamedTemporaryFile("w", suffix=".html", delete=False) as html:
        html.write(page)

    try:
        subprocess.run(
            [CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars",
             f"--window-size={width},{height}", f"--screenshot={args.png.resolve()}",
             Path(html.name).as_uri()],
            check=True, capture_output=True,
        )
    finally:
        os.unlink(html.name)

    print(f"wrote {args.png}")


if __name__ == "__main__":
    main()
