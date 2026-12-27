"""The command on a whole album, run after run."""

import json
import os

import pytest
from conftest import JPEG, SRT, audio
from mp3_playlist_manager import tags
from mp3_playlist_manager.tags import audio_range, read_tags, write_tags

from finish_album import cli, steps
from finish_album.errors import FinishError


def audio_of(path):
    start, end = audio_range(path)
    return path.read_bytes()[start:end]


def exported(world, order):
    file = world.data.parent / "sequenced.json"
    songs = [{**world.songs[n - 1], "rating": 5} for n in order]
    file.write_text(json.dumps({"title": "My Album - Sequenced", "playlist": songs}))
    return file


def test_from_the_last_song_to_finished(world):
    order = exported(world, [3, 1, 4, 2])
    assert not world.run(order_file=order)
    assert len(world.answers) == 1
    assert [s["title"] for s in json.loads(world.album.read_text())["playlist"]] == [
        "Été à la mer",
        "First One",
        "What #4?",
        "Second*",
    ]
    for number, place in ((3, "1"), (1, "2"), (4, "3"), (2, "4")):
        found = read_tags(world.mp3(number))
        assert (found["track"], found["cover"]) == (place, JPEG + b" large")
        assert (found["album"], found["authors"], found["year"]) == ("My Album", "Ann, Bo", "2026")
        assert audio_of(world.mp3(number)) == audio(number)
    assert "to /music/files/My Album/" in world.output and "file 3 (é).mp3" in world.output
    assert "to /music/data/lyrics/" in world.output and "my-album-500.jpg" in world.output

    world.upload_all()
    written = world.snapshot()
    assert not world.run(order_file=order)
    assert not world.answers  # nothing left to write
    assert "everything is on the site" in world.output and "albums_cache.json" in world.output
    cache = world.data / "albums_cache.json"
    assert len(json.loads(cache.read_text())) == 4

    # Not uploaded yet: it says so again, without checking every song again
    before = len(world.requests)
    assert not world.run()
    assert "/music/data/albums.json" in world.requests[before:]
    assert world.requests[before:].count("/music/data/albums_cache.json") == 1

    world.upload(cache)
    assert world.run()
    assert "My Album is finished" in world.output
    after = world.snapshot()
    after.pop(cache)
    assert after == written


def test_the_files_as_they_were_are_kept(world):
    before = world.snapshot()
    world.run(order_file=exported(world, [2, 1, 3, 4]))
    kept = {f.name: f.read_bytes() for f in world.backups.rglob("*") if f.is_file()}
    assert kept == {f.name: before[f][0] for f in [world.album, *map(world.mp3, (1, 2, 3, 4))]}


@pytest.mark.parametrize("answer, dry_run", [(False, False), (True, True)])
def test_nothing_is_written_without_a_yes(world, answer, dry_run):
    before = world.snapshot()
    order = exported(world, [2, 1, 3, 4])
    assert not world.run(answer=answer, dry_run=dry_run, order_file=order)
    assert world.snapshot() == before
    assert not world.backups.exists()
    assert len(world.answers) == (0 if dry_run else 1)


def test_a_dry_run_does_not_update_the_cache(world):
    world.run()
    world.upload_all()
    before = world.snapshot()
    assert not world.run(dry_run=True)
    assert world.snapshot() == before


def test_other_audio_on_the_site_is_left_alone(world):
    world.run()
    world.upload_all()
    # the same length, and a difference in the middle only
    body = bytearray(world.on_site(world.mp3(2)).read_bytes())
    body[len(body) // 2] ^= 1
    world.on_site(world.mp3(2)).write_bytes(body)
    longer = world.mp3(3).read_bytes() + audio(9, 3)
    world.on_site(world.mp3(3)).write_bytes(longer)
    before = world.snapshot()

    world.album.write_text(world.album.read_text().replace("Ann", "Anna"))
    assert not world.run(retag=True)
    assert "Second*: not the same audio" in world.output
    assert "Été à la mer: not the same audio" in world.output
    assert "Left alone, because the audio differs: Second*, Été à la mer." in world.output
    for number in (2, 3):
        assert world.snapshot()[world.mp3(number)] == before[world.mp3(number)]
        assert f"    file {number} (é).mp3" not in world.output
    assert read_tags(world.mp3(1))["authors"] == "Anna, Bo"
    assert "    file 1 (é).mp3" in world.output


def test_other_audio_alone_keeps_the_album_from_being_finished(world):
    world.run()
    world.upload_all()
    world.on_site(world.mp3(2)).write_bytes(audio(50))
    assert not world.run()
    assert "Left alone" in world.output
    assert not (world.data / "albums_cache.json").exists()


@pytest.mark.parametrize("ranges", [True, False])
def test_a_song_with_other_tags_only_is_an_upload(world, ranges):
    world.ranges = ranges
    world.upload_all()
    assert not world.run()
    assert "0 the same, 0 with other tags, 0 not there yet" not in world.output
    assert "not the same audio" not in world.output
    assert not world.run()
    assert "0 the same, 4 with other tags, 0 not there yet, 0 with other audio" in world.output


def test_a_tag_that_differs_is_kept_unless_asked(world):
    write_tags(world.mp3(1), {"authors": "Alias", "title": "First One*", "track": "9"})
    world.run()
    found = read_tags(world.mp3(1))
    assert (found["authors"], found["title"], found["track"]) == ("Alias", "First One*", "1")
    assert "First One: kept as it is, authors Alias (album: Ann, Bo)" in world.output
    world.run(retag=True)
    assert read_tags(world.mp3(1))["authors"] == "Ann, Bo"


def test_the_site_saying_too_many_requests_is_only_a_wait(world):
    world.run()
    world.upload_all()
    world.failures = {"/music/files/My Album/file 2 (é).mp3": (429, 2)}
    world.run()
    assert "4 the same" in world.output


@pytest.mark.parametrize("status", [429, 500, 403])
def test_a_site_that_does_not_answer_stops_the_run(world, status):
    before = world.snapshot()
    world.failures = {"/music/files/My Album/file 2 (é).mp3": (status, 99)}
    with pytest.raises(FinishError, match=str(status)):
        world.run()
    assert world.snapshot() == before and not world.answers


def test_a_song_missing_from_the_cache_says_so(world):
    world.run()
    world.upload_all()
    # answers the comparison, then nothing
    real = steps.update_cache

    async def failing(config):
        world.failures = {"/music/files/My Album/file 2 (é).mp3": (500, 99)}
        return await real(config)

    steps.update_cache, kept = failing, steps.update_cache
    try:
        assert not world.run()
    finally:
        steps.update_cache = kept
    assert "Second*: 500" in world.output and "to complete the cache" in world.output
    world.failures = {}
    assert not world.run()
    assert "Upload " in world.output


def test_a_replaced_song_is_seen_as_not_cached(world):
    world.run()
    world.upload_all()
    world.run()
    world.upload(world.data / "albums_cache.json")
    assert world.run()
    os.utime(world.on_site(world.mp3(1)), (1e9, 1e9))
    assert not world.run()
    cache = json.loads((world.data / "albums_cache.json").read_text())
    assert cache[world.songs[0]["url"]]["lastModified"] == "Sun, 09 Sep 2001 01:46:40 GMT"


def test_an_interrupted_run_is_finished_by_the_next(world, monkeypatch):
    done = []

    def interrupted(path, values):
        if len(done) == 2:
            raise KeyboardInterrupt
        done.append(path)
        tags.write_tags(path, values)

    monkeypatch.setattr(steps, "write_tags", interrupted)
    with pytest.raises(KeyboardInterrupt):
        world.run()
    monkeypatch.undo()
    world.run()
    assert "the tags of 2 songs" in world.answers[0]
    assert all("cover" in read_tags(world.mp3(n)) for n in (1, 2, 3, 4))


def test_a_missing_song_stops_the_run(world):
    world.mp3(2).unlink()
    with pytest.raises(FinishError):
        world.run()
    assert "Second*: no file" in world.output and not world.requests


def test_a_name_the_player_cannot_load_stops_the_run(world):
    world.album.write_text(world.album.read_text().replace("file 2 (é)", "file #2"))
    world.mp3(2).rename(world.folder / "file #2.mp3")
    with pytest.raises(FinishError):
        world.run()
    assert "Second*: the player cannot load" in world.output


def test_what_to_look_at_is_noted(world):
    (world.folder / "old mix.mp3").write_bytes(audio(8))
    (world.data / "lyrics" / "First One.srt").unlink()
    (world.data / "lyrics" / "Second.srt").write_text(SRT.replace("2\n00", "3\n00"))
    (world.data / "my-album.md").write_text("1. $T:Second\\*\n2. $T:First One\n")
    world.run()
    assert "no album plays My Album/old mix.mp3" in world.output
    assert "no lyrics file for First One" in world.output
    assert "lyrics of Second*: number 2 expected, 3 found" in world.output
    assert "my-album.md has the songs in another order" in world.output


def test_a_more_recent_file_on_the_site_is_pointed_out(world):
    world.run()
    world.upload_all()
    world.on_site(world.album).write_text("{}")
    os.utime(world.album, (1e9, 1e9))
    world.run()
    assert "my-album.json  (the site's is more recent" in world.output


def test_the_command(world, monkeypatch, capsys):
    where = ["--data-dir", str(world.data), "--music-dir", str(world.music)]
    where += ["--backup-dir", str(world.backups)]
    answers = [world.address, "y"]
    monkeypatch.setattr("builtins.input", lambda _: answers.pop(0))

    def command(*arguments):
        monkeypatch.setattr("sys.argv", ["finish-album", *arguments, *where])
        return cli.main()

    assert command("my-album") == 1
    world.upload_all()
    assert command("my-album") == 1  # the address was remembered
    world.upload(world.data / "albums_cache.json")
    assert command("my-album") == 0
    assert command("My Album") == 1
    assert "did you mean my-album?" in capsys.readouterr().err
