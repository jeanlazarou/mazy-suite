from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import List, Optional

from mp3_playlist_manager.exceptions import PlaylistManagerError
from rich.console import Console

from . import library
from .errors import FinishError
from .site import Site
from .steps import Options, Run

BACKUPS = Path.home() / "Music" / "finish_album_backups"


def parse_args(args: List[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="finish-album",
        description="Takes an album from its last song to the site. Run it again after each "
        "step: it finds out what is done and says what comes next.",
    )
    parser.add_argument("album", help="the album's name in albums.json, e.g. back-to-normal")
    parser.add_argument(
        "--order",
        metavar="FILE",
        type=Path,
        help="a sequence exported by sequence-builder: puts the album's songs in that order",
    )
    parser.add_argument(
        "--masters",
        metavar="FOLDER",
        type=Path,
        help="a folder of mastered WAV files: makes the album's MP3s from them",
    )
    parser.add_argument(
        "--retag",
        action="store_true",
        help="also replace the tags that differ from the album file",
    )
    parser.add_argument("--dry-run", action="store_true", help="show everything, write nothing")
    parser.add_argument("--site", help="the data folder on your site (remembered on first use)")
    parser.add_argument("--data-dir", help="the suite's data folder")
    parser.add_argument("--music-dir", help="the folder with one folder of MP3s per album")
    parser.add_argument(
        "--backup-dir",
        type=Path,
        default=BACKUPS,
        help=f"where the files are copied before they change (default: {BACKUPS})",
    )
    return parser.parse_args(args)


def find_site(argument: Optional[str], dry_run: bool = False) -> Site:
    stored = argument or library.read_config("finish_album.json").get("site")
    if stored:
        return Site(stored)
    try:
        answer = input("Address of the data folder on your site (http://.../music/data): ")
    except EOFError:
        raise FinishError("give the address of your site with --site") from None
    site = Site(answer.strip())
    if not dry_run:
        library.CONFIG_DIR.mkdir(parents=True, exist_ok=True)
        file = library.CONFIG_DIR / "finish_album.json"
        file.write_text(json.dumps({"site": site.data_url}, indent=2) + "\n", encoding="utf-8")
        print(f"Remembered in {file}")
    return site


def ask(question: str) -> bool:
    try:
        return input(f"{question} [y/N] ").strip().lower() in ("y", "yes")
    except EOFError:
        return False


def main() -> int:
    args = parse_args(sys.argv[1:])
    try:
        options = Options(
            album=args.album,
            folders=library.find_folders(args.data_dir, args.music_dir),
            site=find_site(args.site, args.dry_run),
            backups=args.backup_dir.expanduser(),
            order_file=args.order,
            masters=args.masters.expanduser() if args.masters else None,
            retag=args.retag,
            dry_run=args.dry_run,
        )
        return 0 if Run(options, Console(), ask).run() else 1
    except (FinishError, PlaylistManagerError, OSError) as error:
        print(f"\nStopped: {error}", file=sys.stderr)
    except KeyboardInterrupt:
        print("\nStopped.", file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main())
