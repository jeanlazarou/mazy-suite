"""The HTTP side: massembler posts a song, and gets progress lines, then the
analysis, as one JSON object per line."""

import hashlib
import io
import json
import os
import re
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import numpy as np

from . import __version__

SERVICE = "massembler_server"
# Bump when an analysis changes, so the kept ones are not used again.
FORMAT = 1
MAX_BYTES = 1024 ** 3  # over an hour and a half of 16-bit stereo
LOCAL_ORIGIN = re.compile(r"https?://(localhost|127\.0\.0\.1|\[::1\])(:\d+)?")
SITE_ORIGIN = "https://jeanlazarou.github.io"


class Cache:
    """Analyses kept by the audio's fingerprint. The audio itself is not kept."""

    def __init__(self, folder):
        self.folder = Path(folder) if folder else None

    def _path(self, key):
        return self.folder / f"{key}-{FORMAT}.json"

    def get(self, key):
        if not self.folder:
            return None
        try:
            return json.loads(self._path(key).read_text())
        except (OSError, ValueError):
            return None

    def put(self, key, result):
        if not self.folder:
            return
        try:
            self.folder.mkdir(parents=True, exist_ok=True)
            # Written aside then moved: a stopped server leaves no half file.
            handle, name = tempfile.mkstemp(dir=self.folder, suffix=".tmp")
            with os.fdopen(handle, "w") as file:
                json.dump(result, file)
            os.replace(name, self._path(key))
        except OSError as error:
            print(f"  could not keep the analysis: {error}")


class ClientGone(Exception):
    """The browser closed the connection: nobody waits for the answer."""


def make_server(host, port, analyse, cache_dir=None, allowed_origins=()):
    """analyse(samples, sr, report) is an Analyser, or a stand-in in the tests."""
    cache = Cache(cache_dir)
    extra = {origin.rstrip("/") for origin in allowed_origins} | {SITE_ORIGIN}
    turn = threading.Lock()

    class Handler(BaseHTTPRequestHandler):
        server_version = f"{SERVICE}/{__version__}"

        def log_message(self, *_args):
            pass  # what matters is printed per song

        def _allowed(self):
            """Web pages name their site in Origin; without one it is no web page."""
            origin = self.headers.get("Origin")
            return origin is None or origin in extra or bool(LOCAL_ORIGIN.fullmatch(origin))

        def _start(self, status, content_type="application/json", length=None):
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Cache-Control", "no-store")
            # Any page may read a refusal, to say why; only allowed ones get work done.
            self.send_header("Access-Control-Allow-Origin", "*")
            if length is not None:
                self.send_header("Content-Length", str(length))
            self.end_headers()

        def _json(self, status, body):
            data = json.dumps(body).encode()
            self._start(status, length=len(data))
            self.wfile.write(data)

        def do_OPTIONS(self):
            self.send_response(204)
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, POST")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Allow-Private-Network", "true")
            self.end_headers()

        def do_GET(self):
            if self.path != "/":
                self._json(404, {"error": "no such page"})
                return
            self._json(200, {"service": SERVICE, "version": __version__, "format": FORMAT,
                             "allowed": self._allowed()})

        def do_POST(self):
            if self.path != "/analyse":
                self._json(404, {"error": "no such page"})
                return
            if not self._allowed():
                self._json(403, {"error": f"this server does not take songs from {self.headers['Origin']}"})
                return
            try:
                size = int(self.headers.get("Content-Length", ""))
            except ValueError:
                self._json(411, {"error": "the length of the audio is missing"})
                return
            if not 0 < size <= MAX_BYTES:
                self._json(413, {"error": "the audio is empty or too long"})
                return
            body = self.rfile.read(size)
            if len(body) != size:
                return  # the sender went away
            key = hashlib.sha256(body).hexdigest()

            known = cache.get(key)
            samples = None
            if known is None:
                import soundfile as sf

                try:
                    samples, sr = sf.read(io.BytesIO(body), dtype="float32", always_2d=True)
                except sf.LibsndfileError:
                    self._json(400, {"error": "this is not audio the server can read"})
                    return
                if not len(samples) or not np.isfinite(samples).all():
                    self._json(400, {"error": "there is no sound in this audio"})
                    return
            del body

            self._start(200, "application/x-ndjson")
            try:
                if known is None:
                    known = self._analyse(key, samples, sr)
                self._line({"result": known})
            except ClientGone:
                print("  stopped: the page was closed")
            except Exception as error:  # one bad song must not stop the server
                print(f"  failed: {error!r}")
                try:
                    self._line({"error": "the analysis failed; the server's terminal says why"})
                except ClientGone:
                    pass

        def _analyse(self, key, samples, sr):
            while not turn.acquire(timeout=1):
                self._line({"stage": "waiting", "progress": 0})
            try:
                # The same song may have been done while waiting.
                known = cache.get(key)
                if known is None:
                    print(f"a song of {len(samples) / sr:.0f} s...", flush=True)
                    known = analyse(samples, sr, lambda stage, progress: self._line(
                        {"stage": stage, "progress": round(progress, 3)}))
                    cache.put(key, known)
                    print("  done", flush=True)
                return known
            finally:
                turn.release()

        def _line(self, message):
            try:
                self.wfile.write(json.dumps(message).encode() + b"\n")
                self.wfile.flush()
            except OSError as error:
                raise ClientGone from error

    server = ThreadingHTTPServer((host, port), Handler)
    server.daemon_threads = True
    return server
