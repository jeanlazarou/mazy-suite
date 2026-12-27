import json

import pytest
from mutagen.id3 import ID3, TDRC, TIT2, TPE1, TXXX, TYER

from mp3_playlist_manager.exceptions import PlaylistManagerError
from mp3_playlist_manager.manager import PlaylistManager
from mp3_playlist_manager.tags import (
    Change,
    audio_range,
    compare_tags,
    read_tags,
    wanted_tags,
    write_tags,
)

# Silent MPEG frames: 128 kbit/s, 44.1 kHz
AUDIO = (b"\xff\xfb\x90\x64" + bytes(413)) * 40
JPEG = b"\xff\xd8\xff\xe0 a picture"
PNG = b"\x89PNG\r\n\x1a\n a picture"
V1 = b"TAG" + b"Old title".ljust(30, b"\0") + bytes(95)

TRACK = {"title": "Été*", "authors": ["Ann B", "Çem D"], "creationDate": "2026/03/04"}
WANTED = wanted_tags(TRACK, "Some Album", 7, JPEG)


def audio_of(path):
    start, end = audio_range(path)
    return path.read_bytes()[start:end]


@pytest.fixture(params=["none", "v1", "v2.3", "v2.4"])
def song(request, tmp_path):
    path = tmp_path / "song.mp3"
    path.write_bytes(AUDIO + (V1 if request.param == "v1" else b""))
    if request.param.startswith("v2"):
        version = int(request.param[-1])
        tags = ID3()
        tags.add(TIT2(encoding=1, text="Old title"))
        tags.add(TPE1(encoding=1, text=["One", "Two"]))
        tags.add(TXXX(encoding=1, desc="mine", text="kept"))
        tags.add((TYER if version == 3 else TDRC)(encoding=1, text="1999"))
        tags.save(path, v2_version=version, v23_sep=None)
    return path, request.param


def test_tags_are_written_and_the_audio_is_untouched(song):
    path, kind = song
    write_tags(path, WANTED)
    assert read_tags(path) == {**WANTED, "title": "Été*", "authors": "Ann B, Çem D", "year": "2026"}
    assert audio_of(path) == AUDIO
    assert ID3(path).version[1] == (4 if kind == "v2.4" else 3)
    raw = ID3(path, translate=False)
    assert ("TDRC" in raw, "TYER" in raw) == (kind == "v2.4", kind != "v2.4")
    assert [p.name for p in path.parent.iterdir()] == ["song.mp3"]


def test_other_tags_stay(song):
    path, kind = song
    write_tags(path, {"track": "3"})
    if kind != "none":
        assert read_tags(path)["title"] == "Old title"
    if kind.startswith("v2"):
        assert str(ID3(path)["TXXX:mine"]) == "kept"
        assert ID3(path)["TPE1"].text == ["One", "Two"]
        assert read_tags(path)["year"] == "1999"


def test_the_master_is_remembered(song):
    path, _ = song
    write_tags(path, {"master": "abc"})
    write_tags(path, {"master": "def"})
    write_tags(path, {"track": "2"})
    assert read_tags(path)["master"] == "def"


def test_a_second_cover_replaces_the_first(tmp_path):
    path = tmp_path / "song.mp3"
    path.write_bytes(AUDIO)
    write_tags(path, {"cover": JPEG})
    write_tags(path, {"cover": PNG})
    (picture,) = ID3(path).getall("APIC")
    assert (picture.data, picture.mime) == (PNG, "image/png")


def test_a_failure_leaves_the_file_as_it_was(tmp_path):
    path = tmp_path / "song.mp3"
    path.write_bytes(AUDIO)
    with pytest.raises(PlaylistManagerError):
        write_tags(path, {"title": "New", "cover": b"GIF89a"})
    assert path.read_bytes() == AUDIO
    assert [p.name for p in tmp_path.iterdir()] == ["song.mp3"]


def test_only_missing_tags_and_the_number_are_written():
    found = {"title": "Été", "authors": "Someone", "track": "2/13", "year": "2026"}
    to_write, kept = compare_tags(found, WANTED)
    assert to_write == [
        Change("album", None, "Some Album"),
        Change("track", "2/13", "7"),
        Change("cover", None, JPEG),
    ]
    assert kept == [Change("authors", "Someone", "Ann B, Çem D")]


def test_replace_takes_the_playlist_s_tags():
    to_write, kept = compare_tags({**WANTED, "authors": "Someone"}, WANTED, replace=True)
    assert to_write == [Change("authors", "Someone", "Ann B, Çem D")]
    assert not kept


@pytest.mark.parametrize("number", ["7", "07", "7/13"])
def test_the_same_number_written_otherwise_is_the_same(number):
    assert compare_tags({**WANTED, "track": number}, WANTED) == ([], [])


@pytest.mark.parametrize(
    "date, year", [("2026/03/04", "2026"), ("June 2010", "2010"), ("2015", "2015"), ("", None)]
)
def test_the_year_is_found_in_any_date(date, year):
    assert wanted_tags({"creationDate": date}, "Some Album", 1).get("year") == year


def test_a_playlist_with_a_song_without_date(tmp_path):
    source, target = tmp_path / "in", tmp_path / "out"
    source.mkdir()
    target.mkdir()
    for name in ("a", "b"):
        (source / f"{name}.mp3").write_bytes(AUDIO)
    playlist = [{**TRACK, "url": "/x/a.mp3"}, {"title": "B", "url": "/x/b.mp3", "authors": ["Z"]}]
    (tmp_path / "album.json").write_text(json.dumps({"title": "Some Album", "playlist": playlist}))
    (tmp_path / "cover.jpeg").write_bytes(JPEG)

    manager = PlaylistManager(str(source), str(target), str(tmp_path / "album.json"))
    assert len(manager.process_playlist(tmp_path / "cover.jpeg")) == 2

    assert read_tags(target / "a.mp3")["year"] == "2026"
    assert read_tags(target / "b.mp3") == {
        "title": "B", "album": "Some Album", "authors": "Z", "track": "2", "cover": JPEG,
    }
    assert ID3(target / "a.mp3").getall("APIC")[0].mime == "image/jpeg"
    assert (source / "a.mp3").read_bytes() == AUDIO
