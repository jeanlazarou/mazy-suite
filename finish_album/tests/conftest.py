"""A made-up album, and a small local server that plays the site."""

import asyncio
import io
import json
import re
import shutil
import threading
from email.utils import formatdate
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote

import pytest
from music_cache_updater import core as cache_core
from rich.console import Console

from finish_album import library, site
from finish_album.library import Folders
from finish_album.site import Site
from finish_album.steps import Options, Run

JPEG = b"\xff\xd8\xff\xe0 a picture"
SRT = "1\n00:00:01,000 --> 00:00:02,000\nla la\n\n2\n00:00:03,000 --> 00:00:04,000\nla\n"
TITLES = ["First One", "Second*", "Été à la mer", "What #4?"]


def audio(seed: int, frames: int = 700) -> bytes:
    """Valid MPEG frames (128 kbit/s, 44.1 kHz), about 290 KB, unlike those of another seed."""
    return b"".join(
        b"\xff\xfb\x90\x64" + bytes([0] * 32) + bytes([(seed + n) % 200] * 381)
        for n in range(frames)
    )


def song(title: str, file: str) -> dict:
    url = f"/music/files/My Album/{file}.mp3"
    return {"url": url, "title": title, "creationDate": "2026/02/03", "authors": ["Ann", "Bo"]}


class World:
    def __init__(self, tmp_path: Path):
        self.data = tmp_path / "data"
        self.music = tmp_path / "projects"
        self.site_folder = tmp_path / "site"
        self.backups = tmp_path / "backups"
        self.folder = self.music / "My Album"
        for folder in (self.data / "lyrics", self.folder, self.site_folder / "music/files"):
            folder.mkdir(parents=True)
        self.songs = [song(title, f"file {n} (é)") for n, title in enumerate(TITLES, 1)]
        self.album = self.data / "my-album.json"
        self.album.write_text(
            json.dumps({"title": "My Album", "playlist": self.songs}, indent=3, ensure_ascii=False),
            encoding="utf-8",
        )
        (self.data / "albums.json").write_text('[{ "name": "my-album" }]')
        (self.data / "my-album.jpg").write_bytes(JPEG)
        (self.data / "my-album-500.jpg").write_bytes(JPEG + b" large")
        for n, title in enumerate(TITLES, 1):
            (self.folder / f"file {n} (é).mp3").write_bytes(audio(n))
            name = title.replace("*", "")
            (self.data / "lyrics" / f"{name}.srt").write_text(SRT, encoding="utf-8")

        self.failures = {}  # path: [status, times]
        self.requests = []
        self.ranges = True
        self.answers = []
        self.output = ""

    def mp3(self, number: int) -> Path:
        return self.folder / f"file {number} (é).mp3"

    def on_site(self, file: Path) -> Path:
        for root, there in ((self.data, "music/data"), (self.music, "music/files")):
            if root in file.parents:
                return self.site_folder / there / file.relative_to(root)
        raise AssertionError(file)

    def upload(self, *files: Path) -> None:
        for file in files:
            target = self.on_site(file)
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy(file, target)

    def upload_all(self) -> None:
        self.upload(*(f for f in self.data.rglob("*") if f.is_file() and "cache" not in f.name))
        self.upload(*self.folder.glob("*.mp3"))

    def snapshot(self) -> dict:
        files = [f for root in (self.data, self.music) for f in root.rglob("*") if f.is_file()]
        return {f: (f.read_bytes(), f.stat().st_mtime_ns) for f in files}

    def run(self, answer: bool = True, **options) -> bool:
        asked = []

        def ask(question: str) -> bool:
            asked.append(question)
            return answer

        console = Console(file=io.StringIO(), width=200)
        folders = Folders(self.data, self.music)
        everything = Options("my-album", folders, Site(self.address), self.backups, **options)
        try:
            return Run(everything, console, ask).run()
        finally:
            self.output = console.file.getvalue()
            self.answers = asked


@pytest.fixture
def world(tmp_path, monkeypatch):
    world = World(tmp_path)

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            path = unquote(self.path)
            world.requests.append(path)
            status, times = world.failures.get(path, (0, 0))
            if times:
                world.failures[path] = (status, times - 1)
                return self.answer(status, b"")
            file = world.site_folder / path.lstrip("/")
            if not file.is_file():
                return self.answer(404, b"")
            body = file.read_bytes()
            headers = {"Last-Modified": formatdate(file.stat().st_mtime, usegmt=True)}
            asked = re.match(r"bytes=(\d+)-(\d+)", self.headers.get("Range", ""))
            if asked and world.ranges:
                start, end = int(asked[1]), min(int(asked[2]), len(body) - 1)
                headers["Content-Range"] = f"bytes {start}-{end}/{len(body)}"
                return self.answer(206, body[start : end + 1], headers)
            self.answer(200, body, headers)

        do_HEAD = do_GET

        def answer(self, status, body, headers=None):
            self.send_response(status)
            for name, value in (headers or {}).items():
                self.send_header(name, value)
            if self.path.endswith(".json"):
                self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            if self.command == "GET":
                try:
                    self.wfile.write(body)
                except (BrokenPipeError, ConnectionResetError):
                    pass

        def log_message(self, *_):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=server.serve_forever, args=(0.01,), daemon=True)
    thread.start()
    world.address = f"http://127.0.0.1:{server.server_port}/music/data"

    sleep = asyncio.sleep
    monkeypatch.setattr(cache_core.asyncio, "sleep", lambda _: sleep(0))
    monkeypatch.setattr(site, "PAUSE", 0)
    monkeypatch.setattr(site, "WAITS", (0, 0))
    monkeypatch.setattr(library, "CONFIG_DIR", tmp_path / "config")
    yield world
    server.shutdown()
    server.server_close()
