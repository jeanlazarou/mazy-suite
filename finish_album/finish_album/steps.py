"""The steps from the last song to the album online.

Nothing is remembered between two runs: each one looks at the files and the site
again, and stops at the first step that needs the user.
"""

from __future__ import annotations

import asyncio
import json
import os
import re
import shutil
from dataclasses import dataclass, field, replace
from datetime import datetime
from pathlib import Path
from typing import Callable, Dict, List, Optional, Tuple

from mp3_playlist_manager.tags import Change, compare_tags, read_tags, wanted_tags, write_tags
from music_cache_updater.config import Config as CacheConfig
from music_cache_updater.core import update_cache
from rich.console import Console

from . import site as web
from .errors import FinishError
from .library import (
    Album,
    Folders,
    Song,
    described_order,
    load_album,
    plain_title,
    read_json,
    read_text,
    unused_files,
    written_name,
)
from .lyrics import check_lyrics
from .masters import Master, audio_files, find_masters, make_mp3s, was_mastered
from .order import reorder

CACHE = "albums_cache.json"


@dataclass
class Options:
    album: str
    folders: Folders
    site: web.Site
    backups: Path
    order_file: Optional[Path] = None
    masters: Optional[Path] = None
    retag: bool = False
    dry_run: bool = False


@dataclass
class Plan:
    """What the run would write in the library."""

    text: Optional[str] = None
    tags: Dict[Path, List[Change]] = field(default_factory=dict)
    masters: Dict[Path, Master] = field(default_factory=dict)


class Run:
    def __init__(self, options: Options, console: Console, ask: Callable[[str], bool]):
        self.options = options
        self.folders = options.folders
        self.site = options.site
        self.console = console
        self.ask = ask

    # What the user reads

    def title(self, text: str) -> None:
        self.console.print(f"\n{text}", style="bold cyan", markup=False, highlight=False)

    def say(self, text: str, style: str = "") -> None:
        self.console.print(f"  {text}", style=style, markup=False, highlight=False, soft_wrap=True)

    # The steps

    def run(self) -> bool:
        """True once the album is finished."""
        album = load_album(self.options.album, self.folders)
        masters = find_masters(album, self.options.masters) if self.options.masters else {}
        self.check(album, masters)

        plan = Plan()
        if self.options.masters:
            self.plan_masters(album, masters, plan)
        if self.options.order_file:
            album = self.plan_order(album, plan)
        compared, left_alone = self.compare_songs(album, plan)
        self.plan_tags(album, [song for song in album.songs if song not in left_alone], plan)
        if not self.write(album, plan):
            return False

        uploads = self.list_uploads(album, compared, plan)
        if uploads or left_alone:
            self.what_is_left(bool(uploads), left_alone)
            return False
        return self.cache(album, compared)

    def check(self, album: Album, masters: Dict[Path, Master]) -> None:
        self.title(f"Check: {album.title}, {count(album.songs, 'song')}")
        if not album.songs:
            raise FinishError(f"{album.file.name} has no song yet")

        problems = []
        for song in album.songs:
            name = written_name(song.path)
            if name is None:
                if song.path not in masters:
                    problems.append(f"{song.title}: no file {song.path}")
            elif name != song.path.name:
                problems.append(
                    f"{song.title}: the file is {name}, the album says {song.path.name}"
                )
            if re.search("[#?]", song.url):
                problems.append(
                    f"{song.title}: the player cannot load a file with # or ? in its name"
                )
        if not album.cover:
            problems.append(f"no cover {album.name}.jpg in {self.folders.data}")
        if not album.large_cover:
            problems.append(f"no large cover {album.name}-500.jpg in {self.folders.data}")
        if problems:
            for problem in problems:
                self.say(problem, "red")
            raise FinishError("the album is not complete")

        for file in unused_files(album, self.folders):
            self.say(f"note: no album plays {file.parent.name}/{file.name}", "yellow")
        self.check_lyrics(album)
        described = described_order(album, self.folders)
        if described and not self.options.order_file:
            self.say(f"note: {album.name}.md has the songs in another order", "yellow")
        self.say("every song has its file, and the covers are there", "green")

    def lyrics_file(self, song: Song) -> Path:
        return self.folders.data / "lyrics" / song.lyrics_name

    def check_lyrics(self, album: Album) -> None:
        without = []
        for song in album.songs:
            file = self.lyrics_file(song)
            name = written_name(file)
            if name is None:
                without.append(plain_title(song.title))
                continue
            if name != file.name:
                self.say(f"note: the lyrics file is {name}, the song {song.title}", "yellow")
            problems = check_lyrics(read_text(file))
            if problems:
                more = f" (and {len(problems) - 1} more)" if len(problems) > 1 else ""
                self.say(f"note: lyrics of {song.title}: {problems[0]}{more}", "yellow")
        if without:
            self.say(f"note: no lyrics file for {', '.join(without)}", "yellow")

    def plan_masters(self, album: Album, masters: Dict[Path, Master], plan: Plan) -> None:
        self.title("Masters")
        for song in album.songs:
            master = masters.get(song.path)
            if master is None:
                self.say(f"{song.title}: no master, its MP3 stays", "yellow")
            elif not master.is_in(song.path):
                plan.masters[song.path] = master
                self.say(f"{song.title}: {song.path.name} from {master.file.name}")
                gap = master.gap(song.path)
                if abs(gap) >= 1:
                    word = "longer" if gap > 0 else "shorter"
                    self.say(f"    the master is {abs(gap):.0f} s {word} than the MP3", "yellow")
        assert self.options.masters
        for file in sorted(unmatched(self.options.masters, masters)):
            self.say(f"note: {file.name} fits no song of the album", "yellow")
        if not plan.masters:
            self.say("no MP3 to make", "green")

    def plan_order(self, album: Album, plan: Plan) -> Album:
        self.title("Order")
        assert self.options.order_file
        text = reorder(album.text, read_json(self.options.order_file))
        if text == album.text:
            self.say("the album already has this order", "green")
            return album
        plan.text = text
        before = {song.url: song.number for song in album.songs}
        album = reordered(album, text)
        for song in album.songs:
            self.say(f"{song.number:2}. {song.title}  (was {before[song.url]})")
        if described_order(album, self.folders):
            self.say(f"note: {album.name}.md keeps its own order; move its songs by hand", "yellow")
        return album

    def compare_songs(
        self, album: Album, plan: Plan
    ) -> Tuple[Dict[str, web.Comparison], List[Song]]:
        self.title("Songs on the site")
        compared, left_alone = {}, []
        with self.console.status("Comparing the songs with the site..."):
            for song in album.songs:
                if song.path in plan.masters:
                    compared[song.url] = web.Comparison(web.MASTERED)
                    continue
                found = self.site.compare_song(song.path, song.url)
                if found.state == web.OTHER_AUDIO and was_mastered(song.path, found.date):
                    found = web.Comparison(web.MASTERED, found.modified)
                compared[song.url] = found

        for song in album.songs:
            found = compared[song.url]
            if found.state == web.OTHER_AUDIO:
                left_alone.append(song)
                here = datetime.fromtimestamp(song.path.stat().st_mtime).astimezone()
                self.say(f"{song.title}: not the same audio here and on the site", "red")
                self.say(f"    here {day(here)}, on the site {day(found.date)}: {song.path}")
        states = [found.state for found in compared.values()]
        self.say(
            f"{states.count(web.SAME)} the same, {states.count(web.CHANGED)} with other tags, "
            f"{states.count(web.MISSING)} not there yet, {len(left_alone)} with other audio"
        )
        if web.MASTERED in states:
            self.say(f"{states.count(web.MASTERED)} to replace by the mastered version")
        return compared, left_alone

    def plan_tags(self, album: Album, songs: List[Song], plan: Plan) -> None:
        self.title("Tags")
        cover_file = album.large_cover
        assert cover_file
        cover = cover_file.read_bytes()
        for song in songs:
            wanted = wanted_tags(song.entry, album.title, song.number, cover)
            changes, kept = compare_tags(
                read_tags(song.path) if song.path.is_file() else {}, wanted, self.options.retag
            )
            if changes:
                plan.tags[song.path] = changes
                self.say(f"{song.title}: {', '.join(map(describe, changes))}")
            for change in kept:
                self.say(f"{song.title}: kept as it is, {describe(change)}", "yellow")
        if not plan.tags:
            self.say("nothing to write", "green")

    def write(self, album: Album, plan: Plan) -> bool:
        """False when the changes were not written."""
        if plan.text is None and not plan.tags and not plan.masters:
            return True
        parts = ["the order of the songs"] if plan.text is not None else []
        if plan.masters:
            parts.append(f"{count(plan.masters, 'MP3')} made from the masters")
        if plan.tags:
            parts.append(f"the tags of {count(plan.tags, 'song')}")
        what = " and ".join([", ".join(parts[:-1]), parts[-1]] if parts[1:] else parts)
        if self.options.dry_run:
            self.console.print()
            self.say(f"Dry run: {what} would be written; nothing was.", "bold")
            return False
        if not self.ask(f"\nWrite {what}? A copy of the files is kept."):
            self.say("Nothing was written.", "bold")
            return False

        songs = [path for path in {**plan.masters, **plan.tags} if path.is_file()]
        files = songs + ([album.file] if plan.text is not None else [])
        self.say(f"copies of the files as they were: {self.back_up(album, files)}")
        values = {
            path: {change.field: change.new for change in changes}
            for path, changes in plan.tags.items()
        }
        if plan.masters:
            with self.console.status(f"Making {count(plan.masters, 'MP3')}..."):
                make_mp3s(plan.masters, values)
        if plan.text is not None:
            replace_text(album.file, plan.text)
        for path in plan.tags:
            if path not in plan.masters:
                write_tags(path, values[path])
        self.say("written", "green")
        return True

    def back_up(self, album: Album, files: List[Path]) -> Path:
        started = datetime.now().strftime("%Y-%m-%d_%H-%M-%S")
        folder, again = self.options.backups / album.name / started, 1
        while folder.exists():
            again += 1
            folder = folder.with_name(f"{started}_{again}")
        folder.mkdir(parents=True)
        for file in files:
            # Two folders of an album may have a file of the same name
            target = folder / file.parent.name / file.name
            target.parent.mkdir(exist_ok=True)
            shutil.copy2(file, target)
        return folder

    def list_uploads(
        self, album: Album, compared: Dict[str, web.Comparison], plan: Plan
    ) -> List[Path]:
        self.title("Upload")
        data = self.folders.data
        names = ["albums.json", album.file.name, f"{album.name}.md"]
        names += [cover.name for cover in (album.cover, album.large_cover) if cover]
        names += [f"lyrics/{song.lyrics_name}" for song in album.songs]

        uploads: Dict[Tuple[str, Path], List[str]] = {}
        found: List[Path] = []

        def add(file: Path, path: str, note: str = "") -> None:
            found.append(file)
            uploads.setdefault((path.rsplit("/", 1)[0], file.parent), []).append(file.name + note)

        for song in album.songs:
            state = compared[song.url].state
            if state == web.OTHER_AUDIO:
                continue
            if song.path in plan.tags or state != web.SAME:
                add(song.path, song.url)
        with self.console.status("Comparing the other files with the site..."):
            for name in names:
                file = data / name
                if not file.is_file():
                    continue
                path = self.site.data_path(name)
                there = self.site.compare_file(file, path)
                if there.state == web.SAME:
                    continue
                here = datetime.fromtimestamp(file.stat().st_mtime).astimezone()
                newer = there.date is not None and there.date > here
                note = f"  (the site's is more recent, {day(there.date)}: look before replacing it)"
                add(file, path, note if newer else "")

        if not found:
            self.say("everything is on the site", "green")
        for (there_folder, folder), files in uploads.items():
            self.say(f"from {folder} to {there_folder}/")
            for file_name in files:
                self.say(f"    {file_name}")
        return found

    def what_is_left(self, uploads: bool, left_alone: List[Song]) -> None:
        self.title("Next")
        if uploads:
            self.say("Upload these files, then run the same command again.", "bold")
        if left_alone:
            titles = ", ".join(song.title for song in left_alone)
            self.say(f"Left alone, because the audio differs: {titles}.", "bold")
            self.say("Listen to both. If yours is the right one, upload it; if the site's is,")
            self.say("put it in your library. Then run the same command again.")

    def cache(self, album: Album, compared: Dict[str, web.Comparison]) -> bool:
        self.title("Cache")
        online = self.site.get(self.site.data_path(CACHE))
        if online is not None and not uncached(album, compared, parse_cache(online.body)):
            self.say("the site's cache has every song", "green")
            self.title(f"{album.title} is finished.")
            return True

        file = self.folders.data / CACHE
        local = parse_cache(file.read_bytes()) if file.is_file() else {}
        if uncached(album, compared, local):
            if self.options.dry_run:
                self.say("Dry run: the cache would be updated; it was not.", "bold")
                return False
            self.say("updating it takes a few minutes: every song of every album is checked")
            if file.is_file():
                self.back_up(album, [file])
            failed = asyncio.run(update_cache(CacheConfig(self.site.data_url, file)))
            missing = uncached(album, compared, parse_cache(file.read_bytes()))
            if missing:
                for song in missing:
                    reason = failed.get(song.url, "its length could not be read")
                    self.say(f"{song.title}: {reason}", "red")
                self.title("Next")
                self.say("Run the same command again to complete the cache.", "bold")
                return False
        self.title("Next")
        self.say(f"Upload {file}", "bold")
        self.say(f"to {self.site.data_path(CACHE)}, then run the same command again.", "bold")
        return False


def unmatched(folder: Path, masters: Dict[Path, Master]) -> List[Path]:
    used = {master.file for master in masters.values()}
    return [file for file in audio_files(folder) if file not in used]


def reordered(album: Album, text: str) -> Album:
    """The album as it will be once `text` is its file."""
    by_url = {song.url: song for song in album.songs}
    songs = [
        replace(by_url[entry["url"]], number=number)
        for number, entry in enumerate(json.loads(text)["playlist"], 1)
    ]
    return replace(album, text=text, songs=songs)


def replace_text(file: Path, text: str) -> None:
    copy = file.with_name(f".{file.name}.finishing")
    try:
        shutil.copy2(file, copy)
        with open(copy, "w", encoding="utf-8", newline="") as stream:
            stream.write(text)
        os.replace(copy, file)
    finally:
        copy.unlink(missing_ok=True)


def parse_cache(body: bytes) -> dict:
    try:
        content = json.loads(body)
    except ValueError:
        return {}
    return content if isinstance(content, dict) else {}


def uncached(album: Album, compared: Dict[str, web.Comparison], cache: dict) -> List[Song]:
    """The songs the cache does not know as they are on the site."""
    return [
        song
        for song in album.songs
        if not (cache.get(song.url) or {}).get("duration")
        or cache[song.url].get("lastModified") != compared[song.url].modified
    ]


def describe(change: Change) -> str:
    if change.field == "cover":
        return "cover" if change.old is None else "another cover"
    if change.old is None:
        return f"{change.field} {change.new!s}"
    return f"{change.field} {change.old!s} (album: {change.new!s})"


def count(items, word: str) -> str:
    return f"{len(items)} {word}{'' if len(items) == 1 else 's'}"


def day(date: Optional[datetime]) -> str:
    return date.strftime("%Y-%m-%d %H:%M") if date else "no date"
