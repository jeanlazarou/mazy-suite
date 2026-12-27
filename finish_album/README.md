# Finish Album

Takes an album from its last song to the site. There is one command, to run
again after each step: it looks at the files and at the site, says what is done,
and stops at the next thing you have to do.

```bash
poetry install
poetry run finish-album back-to-normal
```

`back-to-normal` is the album's name in `albums.json`. The first run asks for the
address of the data folder on your site (`http://example.com/music/data`) and
remembers it in `~/.config/mazy/finish_album.json`.

## What a run does

1. **Check.** Every song has a title, authors and its MP3, and the two covers are
   there (`<album>.jpg` and `<album>-500.jpg`). Anything missing stops the run.
   Some things are only noted: songs without a lyrics file, lyrics
   [player_editor](../player_editor/) would not accept, MP3s no album plays, a
   description with the songs in another order.
2. **Order**, with `--order FILE` only. The file is a sequence exported by
   [sequence-builder](../sequence-builder/). The songs of the album's `.json` are
   put in that order; nothing else in it changes, not even its layout. The
   description (`.md`) is yours to reorder.
3. **Songs on the site.** Each MP3 is compared with the one on the site.
4. **Tags.** Title, album, authors, year and cover are added to the MP3s that lack
   them, and the track number follows the album's order. A tag that is there but
   says something else is shown and kept; `--retag` replaces it.
5. **Upload.** Lists the files that differ from the site, and where they go.
   You upload them; the command never does.
6. **Cache.** Once everything is on the site,
   [music_cache_updater](../music_cache_updater/) brings `albums_cache.json` up to
   date, which takes a few minutes, and you upload that file too.

The album is finished when the site's cache has all its songs. The exit code is
0 only then.

All changes are shown first, and you are asked once before anything is written.
`--dry-run` shows the same and never writes.

## Mastered files

```bash
poetry run finish-album my-album --masters ~/Music/projects/"My Album"/masters
```

Makes the album's MP3s from the WAV (or AIFF) files of a folder, and puts them in
place of the ones in your library, which are backed up first. This needs
[ffmpeg](https://ffmpeg.org).

- **Names:** the WAV's name must contain the MP3's, in capitals or not. For
  `Bride.mp3`, `Bride.wav`, `Bride_mastered.wav` and `06 Bride (final).wav` all do.
  If an album has both `Bride.mp3` and `Bride 2.mp3`, `Bride 2_mastered.wav` goes to
  the second. Two WAVs for the same song stop the run.
- **Left over:** a song without a master keeps its MP3, and a WAV that fits no song
  is named. A master with another length than the MP3 (1 second or more) is pointed
  out.
- **Sound:** LAME at variable bit rate, level V2, about 190 kbit/s. The masters are
  only read, and their level is not changed.
- **Tags:** the new MP3 takes over the tags of the one it replaces, then gets the
  missing ones and the cover like any other song. A song with only a master, and no
  MP3 yet, gets its MP3 too.

The MP3 remembers which master it was made from, in a tag named `MASTER`. So you
can keep `--masters` in the command or leave it out in the next runs: an MP3 is
made again only when its master changes. A mastered MP3 is listed for upload even
though its audio differs from the site's, unless the site's is more recent.

**Check that each master was made from the right mix.** The command cannot know.

## A song with other audio

When a song does not sound the same here and on the site, one of the two is an
older version, and the command cannot know which. It shows both dates, leaves the
song alone, neither tagging it nor listing it for upload, and goes on with the
others. Listen to both. If yours is the right one, upload it; if the site's is,
put it in your library. Then run the command again.

The comparison looks at the length of the audio and at three pieces of it, at the
start, in the middle and at the end, to avoid downloading whole songs. It would
miss a change elsewhere that leaves the length exactly the same. That is unlikely
with an MP3 of variable bit rate.

## What protects your files

- The files about to change are first copied to
  `~/Music/finish_album_backups/<album>/<date>/` (`--backup-dir` to change it).
  The command never deletes these copies: an album takes about 90 MB each time
  all its songs are tagged.
- A song is tagged on a copy, which takes its place only once its audio is found
  identical, byte for byte. Its other tags and its ID3 version stay. MP3s made from
  masters are put in place once all of them are made.
- The site is only read, one request at a time, and more slowly when it answers
  "too many requests". If it stops answering before the changes are written,
  nothing is written.

## Options

| Option | |
|---|---|
| `--order FILE` | put the songs in the order of an exported sequence |
| `--masters FOLDER` | make the MP3s from the mastered WAV files of a folder |
| `--retag` | also replace the tags that differ from the album file |
| `--dry-run` | show everything, write nothing |
| `--site URL` | another site than the one remembered |
| `--data-dir`, `--music-dir` | the library, when it is not where [song_finder](../song_finder/) finds it |
| `--backup-dir` | where the copies go |

## Tests

```bash
poetry run pytest
```

They finish a made-up album run after run, with a small local server as the site.
Those of the mastered files run ffmpeg, and are skipped without it.
