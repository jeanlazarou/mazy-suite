"""Making the MP3s from the masters. These tests run ffmpeg."""

import json
import math
import os
import shutil
import struct
import wave

import mutagen
import pytest
from conftest import JPEG, audio
from mp3_playlist_manager.tags import audio_range, read_tags, write_tags
from mutagen.id3 import ID3, TLEN, TXXX

from finish_album import masters
from finish_album.errors import FinishError

pytestmark = pytest.mark.skipif(not shutil.which("ffmpeg"), reason="needs ffmpeg")


def wav(file, pitch=440, seconds=2.0):
    """A 24-bit stereo tone, as mastering gives."""
    file.parent.mkdir(exist_ok=True)
    with wave.open(str(file), "wb") as out:
        out.setnchannels(2)
        out.setsampwidth(3)
        out.setframerate(44100)
        frames = bytearray()
        for n in range(int(44100 * seconds)):
            value = int(4e6 * math.sin(2 * math.pi * pitch * n / 44100))
            frames += struct.pack("<i", value)[:3] * 2
        out.writeframes(bytes(frames))
    return file


@pytest.fixture
def folder(world):
    folder = world.data.parent / "masters"
    for n in (1, 2, 3, 4):
        wav(folder / f"{n:02} file {n} (é){'_mastered' if n % 2 else ''}.wav", 200 * n)
    return folder


def sound(path):
    start, end = audio_range(path)
    return path.read_bytes()[start:end]


def test_from_the_masters_to_finished(world, folder):
    world.run()
    world.upload_all()  # the versions before mastering
    old = {n: world.mp3(n).read_bytes() for n in (1, 2, 3, 4)}
    for n in old:
        os.utime(world.on_site(world.mp3(n)), (1e9, 1e9))

    assert not world.run(masters=folder)
    assert "4 MP3s made from the masters" in world.answers[0]
    assert "First One: file 1 (é).mp3 from 01 file 1 (é)_mastered.wav" in world.output
    assert "4 to replace by the mastered version" in world.output
    assert "not the same audio" not in world.output
    kept = {f.name: f.read_bytes() for f in world.backups.rglob("*.mp3")}
    for n in old:
        made = mutagen.File(world.mp3(n))
        assert made.info.length == pytest.approx(2, abs=0.05)
        assert made.info.sample_rate == 44100
        found = read_tags(world.mp3(n))
        assert (found["track"], found["cover"]) == (str(n), JPEG + b" large")
        assert found["authors"] == "Ann, Bo"
        assert f"    file {n} (é).mp3" in world.output
        assert kept[world.mp3(n).name]
    assert not [f for f in world.folder.iterdir() if f.name.startswith(".")]

    # Before the upload, with or without the option: nothing to make, all to upload
    made = world.snapshot()
    for options in ({"masters": folder}, {}):
        assert not world.run(**options)
        assert not world.answers and world.snapshot() == made
        assert "4 to replace by the mastered version" in world.output
        assert "Left alone" not in world.output

    world.upload_all()
    world.run(masters=folder)
    assert "4 the same" in world.output and "no MP3 to make" in world.output
    world.upload(world.data / "albums_cache.json")
    assert world.run(masters=folder)


def test_a_more_recent_version_on_the_site_is_left_alone(world, folder):
    world.run(masters=folder)
    world.upload_all()
    world.on_site(world.mp3(1)).write_bytes(audio(77))
    os.utime(world.on_site(world.mp3(1)), (4e9, 4e9))
    world.run(masters=folder)
    assert "Left alone, because the audio differs: First One." in world.output


def test_a_new_master_makes_a_new_mp3(world, folder):
    world.run(masters=folder)
    before = {n: sound(world.mp3(n)) for n in (1, 2)}
    wav(folder / "02 file 2 (é).wav", 999)
    world.run(masters=folder)
    assert "1 MP3 made from the masters" in world.answers[0]
    assert sound(world.mp3(1)) == before[1] and sound(world.mp3(2)) != before[2]


def test_the_tags_the_mp3_had_stay(world, folder):
    tags = ID3()
    tags.add(TXXX(encoding=1, desc="mine", text="kept"))
    tags.add(TLEN(encoding=1, text="18000"))
    tags.save(world.mp3(1), v2_version=3)
    write_tags(world.mp3(1), {"authors": "Alias"})
    v1 = b"TAG" + b"Old title".ljust(30, b"\0") + bytes(95)
    world.mp3(2).write_bytes(audio(2) + v1)
    world.run(masters=folder)
    tags = ID3(world.mp3(1))
    assert str(tags["TXXX:mine"]) == "kept" and "TLEN" not in tags
    assert read_tags(world.mp3(1))["authors"] == "Alias"
    assert read_tags(world.mp3(2))["title"] == "Old title"


def test_a_song_with_only_a_master(world, folder):
    world.mp3(2).unlink()
    assert not world.run(masters=folder)
    found = read_tags(world.mp3(2))
    assert (found["title"], found["track"]) == ("Second*", "2")


def test_songs_without_master_and_masters_without_song(world, folder):
    (folder / "02 file 2 (é).wav").unlink()
    wav(folder / "Another.wav")
    before = sound(world.mp3(2))
    world.run(masters=folder)
    assert "Second*: no master, its MP3 stays" in world.output
    assert "note: Another.wav fits no song" in world.output
    assert sound(world.mp3(2)) == before


def test_the_longest_name_is_meant_and_two_masters_are_refused(world, folder):
    text = world.album.read_text().replace("file 2 (é)", "file 1 (é) again")
    world.album.write_text(text)
    world.mp3(2).rename(world.folder / "file 1 (é) again.mp3")
    (folder / "02 file 2 (é).wav").rename(folder / "FILE 1 (É) again.wav")
    world.run(masters=folder)
    assert "Second*: file 1 (é) again.mp3 from FILE 1 (É) again.wav" in world.output
    assert "First One: file 1 (é).mp3 from 01 file 1" in world.output

    wav(folder / "file 3 (é) old.wav")
    with pytest.raises(FinishError, match="several masters.*file 3 .* old.wav"):
        world.run(masters=folder)


def test_a_master_of_another_length_is_pointed_out(world, folder):
    world.run(masters=folder)
    wav(folder / "02 file 2 (é).wav", 300, 5)
    world.run(masters=folder, dry_run=True)
    assert "the master is 3 s longer" in world.output


def test_a_failed_conversion_changes_nothing(world, folder, monkeypatch):
    before = world.snapshot()
    songs = [{**world.songs[n]} for n in (1, 0, 2, 3)]
    order = world.data.parent / "sequence.json"
    order.write_text(json.dumps({"playlist": songs}))
    real = masters._encode

    def failing(master, target):
        real(master, target)
        if "file 3" in master.name:
            raise FinishError("ffmpeg could not convert it")

    monkeypatch.setattr(masters, "_encode", failing)
    with pytest.raises(FinishError, match="could not convert"):
        world.run(masters=folder, order_file=order)
    assert world.snapshot() == before


def test_a_dry_run_makes_nothing(world, folder):
    before = world.snapshot()
    world.run(masters=folder, dry_run=True)
    assert "4 MP3s made from the masters" in world.output
    assert world.snapshot() == before


def test_a_file_that_is_no_sound_is_refused(world, folder):
    before = world.snapshot()
    (folder / "02 file 2 (é).wav").write_bytes(b"RIFF nothing")
    with pytest.raises(FinishError, match="file 2"):
        world.run(masters=folder)
    assert world.snapshot() == before
    with pytest.raises(FinishError, match="no folder"):
        world.run(masters=folder / "none")
