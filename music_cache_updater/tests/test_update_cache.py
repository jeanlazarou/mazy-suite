"""Runs the tool against a small local server that can be told to fail."""

import asyncio
import io
import json
import wave
from collections import Counter

import aiohttp
import pytest
from aiohttp import web
from aiohttp.test_utils import TestServer

from music_cache_updater import cli, core
from music_cache_updater.config import Config

OLD = "Mon, 01 Jan 2024 10:00:00 GMT"
NOW = "Tue, 02 Jan 2024 10:00:00 GMT"


def sound(seconds: int) -> bytes:
    data = io.BytesIO()
    with wave.open(data, "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(1)
        out.setframerate(1000)
        out.writeframes(bytes(1000 * seconds))
    return data.getvalue()


def path(name: str) -> str:
    return f"/music/files/Album/{name}.wav"


def entry(name: str, duration: float = 5, modified: str = OLD) -> dict:
    return {
        "id": path(name),
        "isNew": False,
        "duration": duration,
        "lastModified": modified,
    }


def cache(*entries: dict) -> dict:
    return {e["id"]: e for e in entries}


@pytest.fixture(autouse=True)
def no_waiting(monkeypatch):
    sleep = asyncio.sleep
    monkeypatch.setattr(core.asyncio, "sleep", lambda _: sleep(0))
    monkeypatch.setattr(core.console, "width", 200)


def update(tmp_path, tracks, before, failures=None, dry_run=False):
    """Runs the tool. `tracks` gives when each was modified; `failures` how one fails:
    {(method, name): (status, how many times)}, status 0 for a cut connection.
    A number as `before` is the status given instead of the cache."""
    failures = failures or {}
    dates = tracks if isinstance(tracks, dict) else dict.fromkeys(tracks, OLD)
    asked = Counter()
    target = tmp_path / "albums_cache.json"

    async def audio(request):
        name = request.match_info["name"]
        key = (request.method, name)
        asked[key] += 1
        status, times = failures.get(key, (200, 0))
        if asked[key] <= times:
            if status == 0:
                request.transport.close()
            return web.Response(status=status or 200)
        return web.Response(body=sound(3), headers={"Last-Modified": dates[name]})

    def data(value):
        async def handler(_):
            if isinstance(value, int):
                return web.Response(status=value)
            return web.json_response(value)

        return handler

    async def run():
        app = web.Application()
        playlist = [{"url": path(name), "title": name} for name in tracks]
        app.router.add_get("/music/data/albums_cache.json", data(before))
        app.router.add_get("/music/data/albums.json", data([{"name": "album"}]))
        app.router.add_get("/music/data/album.json", data({"playlist": playlist}))
        app.router.add_get("/music/files/Album/{name}.wav", audio)
        async with TestServer(app) as server:
            config = Config(str(server.make_url("/music/data")), target, dry_run)
            return await core.update_cache(config)

    with core.console.capture() as capture:
        failed = asyncio.run(run())
    saved = json.loads(target.read_text()) if target.exists() else None
    return saved, failed, capture.get(), asked


def test_new_changed_and_removed_tracks(tmp_path):
    before = cache(
        entry("same"), entry("changed"), entry("gone"), entry("unread", duration=0)
    )
    tracks = {"same": OLD, "changed": NOW, "added": NOW, "unread": OLD}
    saved, failed, report, asked = update(tmp_path, tracks, before)
    assert saved == cache(
        entry("same"),
        entry("changed", 3, NOW),
        entry("added", 3, NOW),
        entry("unread", 3),
    )
    assert not failed
    assert (
        "New files: 1" in report
        and "Updated files: 2" in report
        and "Removed files: 1" in report
    )
    assert "Failed" not in report
    assert asked["GET", "same"] == 0


def test_a_failure_that_passes_changes_nothing(tmp_path):
    failures = {("HEAD", "a"): (503, 2), ("GET", "b"): (429, 2), ("HEAD", "c"): (0, 1)}
    saved, failed, _, _ = update(
        tmp_path,
        {"a": OLD, "b": NOW, "c": OLD},
        cache(entry("a"), entry("b"), entry("c")),
        failures,
    )
    assert saved == cache(entry("a"), entry("b", 3, NOW), entry("c"))
    assert not failed


@pytest.mark.parametrize("status", [500, 404, 429, 0])
@pytest.mark.parametrize("method", ["HEAD", "GET"])
def test_a_track_that_keeps_failing_stays_as_it_was(tmp_path, method, status):
    tracks = {"first": OLD, "bad": NOW, "last": OLD}
    before = cache(entry("first"), entry("bad"), entry("last"))
    saved, failed, report, _ = update(
        tmp_path, tracks, before, {(method, "bad"): (status, 99)}
    )
    # Its old date is kept too, so the next run looks at it again.
    assert saved == before
    assert list(failed) == [path("bad")]
    assert "Updated files: 0" in report and "Failed files: 1" in report
    assert "kept as it was" in report


@pytest.mark.parametrize("method", ["HEAD", "GET"])
def test_a_new_track_that_keeps_failing_is_reported_and_not_added(tmp_path, method):
    saved, failed, report, _ = update(
        tmp_path,
        {"same": OLD, "bad": NOW},
        cache(entry("same")),
        {(method, "bad"): (500, 99)},
    )
    assert saved == cache(entry("same"))
    assert list(failed) == [path("bad")]
    assert "New files: 0" in report and "not in the cache yet" in report


def test_a_server_too_slow_to_answer_is_a_failure_like_another(tmp_path, monkeypatch):
    async def slow(*_):
        raise asyncio.TimeoutError()

    monkeypatch.setattr(core, "get_last_modified", slow)
    saved, failed, report, _ = update(tmp_path, {"a": OLD}, cache(entry("a")))
    assert saved == cache(entry("a"))
    assert "TimeoutError" in failed[path("a")] and "TimeoutError" in report


def test_a_name_in_brackets_is_shown_whole(tmp_path):
    _, _, report, _ = update(
        tmp_path,
        {"a [red]": OLD},
        cache(entry("a [red]")),
        {("HEAD", "a [red]"): (500, 99)},
    )
    assert path("a [red]") in report


def test_a_track_in_two_albums_is_asked_once(tmp_path):
    saved, _, _, asked = update(tmp_path, ["a", "a"], cache(entry("a")))
    assert saved == cache(entry("a"))
    assert asked["HEAD", "a"] == 1


def test_a_missing_cache_starts_a_new_one(tmp_path):
    saved, failed, _, _ = update(tmp_path, {"a": NOW}, 404)
    assert saved == cache(entry("a", 3, NOW))
    assert not failed


@pytest.mark.parametrize("status", [500, 429])
def test_a_cache_that_cannot_be_read_stops_the_run(tmp_path, status):
    with pytest.raises(core.FETCH_ERRORS):
        update(tmp_path, {"a": NOW}, status)
    assert not (tmp_path / "albums_cache.json").exists()


def test_dry_run_writes_nothing(tmp_path):
    saved, failed, report, _ = update(
        tmp_path, {"a": NOW}, {}, {("HEAD", "a"): (500, 99)}, dry_run=True
    )
    assert saved is None
    assert failed and "Failed files: 1" in report


@pytest.mark.parametrize("failed, code", [({}, 0), ({"/a.mp3": "500"}, 1)])
def test_the_exit_code_tells_whether_every_track_was_checked(monkeypatch, failed, code):
    async def done(_):
        return failed

    monkeypatch.setattr(cli, "update_cache", done)
    monkeypatch.setattr("sys.argv", ["cache-updater", "http://localhost/data"])
    assert cli.main() == code
