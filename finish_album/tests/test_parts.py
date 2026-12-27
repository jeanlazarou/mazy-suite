import json

import pytest
from conftest import SRT

from finish_album.errors import FinishError
from finish_album.lyrics import check_lyrics
from finish_album.order import reorder

ALBUM = """{\r
   "note": {"playlist": []}, "title": "T", \r
   "playlist": [\r
      { "url": "/a", "title": "A [1], {x}" },
      {"url":"/b",
          "title":"B é", "volume": "8\\u0035"}  ,\r
      { "url": "/c", "title": "C" }
   ],
   "period" : { "from": "2020" } }
"""


def sequence(*urls):
    return {"playlist": [{"url": url, "title": "ignored"} for url in urls]}


def test_only_the_songs_move():
    moved = reorder(ALBUM, sequence("/c", "/a", "/b"))
    a, b, c = (
        '{ "url": "/a", "title": "A [1], {x}" }',
        '{"url":"/b",\n          "title":"B é", "volume": "8\\u0035"}',
        '{ "url": "/c", "title": "C" }',
    )
    assert moved == ALBUM.replace(a, "1").replace(b, "2").replace(c, "3").replace(
        "      1", f"      {c}"
    ).replace("      2", f"      {a}").replace("      3", f"      {b}")
    assert reorder(moved, sequence("/a", "/b", "/c")) == ALBUM
    assert reorder(ALBUM, sequence("/a", "/b", "/c")) == ALBUM


@pytest.mark.parametrize(
    "urls, reason",
    [
        (["/a", "/b"], "lacks C"),
        (["/a", "/b", "/c", "/d"], "/d"),
        (["/a", "/b", "/c", "/a"], "twice"),
        ([], "lacks A"),
    ],
)
def test_an_order_that_does_not_fit_is_refused(urls, reason):
    with pytest.raises(FinishError, match=reason):
        reorder(ALBUM, sequence(*urls))


@pytest.mark.parametrize(
    "text, reason",
    [
        (SRT.replace("\n", "\r\n"), "Windows line endings"),
        ("\ufeff" + SRT, "hidden mark"),
        ("\n" + SRT, "first line is not 1"),
        ("", "first line is not 1"),
        (SRT.replace("2\n00", "3\n00"), "number 2 expected, 3 found"),
        (SRT.replace("00:00:04", "00:00:02,500 x").replace(",500 x,000", ",500"), "ends before"),
        (SRT.replace("00:00:03", "00:00:01"), "before the previous"),
        (SRT.replace("00:00:03,000", "soon"), "no valid number or timing"),
    ],
)
def test_lyrics_that_player_editor_refuses(text, reason):
    assert any(reason in problem for problem in check_lyrics(text))


def test_lyrics_that_are_fine():
    assert not check_lyrics(SRT)
    assert not check_lyrics(SRT.rstrip())
    assert not check_lyrics(SRT.replace("la la", "la\nla"))
