# CLAUDE.md

Guidance for Claude Code (claude.ai/code) working in this repository.

```bash
poetry install
poetry run pytest
poetry run mypy finish_album                    # clean, keep it that way
poetry run black . && poetry run isort .
poetry run finish-album <album> --dry-run       # safe on the real library
```

## Rules

- **No memory between runs.** Every run works out what is left from the files and
  the site. Don't add a state file.
- **Never upload, never delete a backup.** Uploads are made by hand, by choice.
- **Only the album's `.json` is reordered**, not its `.md`, also by choice.
- **A song whose audio differs is never tagged or listed for upload**: the site may
  have the newer version, and an upload would replace it. The one exception is an MP3
  made from a master after the site got its version.
- **Everything is shown before one question**, and the site is compared before
  anything is written.
- `albums_cache.json` can only be updated after the upload, because it holds the
  dates the site gives.

## Layout

| module | |
|---|---|
| `cli.py` | arguments, the remembered site, the question |
| `steps.py` | the steps, in order, and all that is printed |
| `library.py` | finding the folders, reading an album |
| `order.py` | moves the songs in the `.json` as typed: most album files would be reformatted if written again |
| `lyrics.py` | the rules of `player_editor/src/srt_parser.js`; keep both in step |
| `masters.py` | makes the MP3s from the mastered WAV files; the `MASTER` tag holds the WAV's SHA-256 |
| `site.py` | comparing files with the site, with pauses |

Tags are read and written by `mp3_playlist_manager/tags.py`, and the cache by
`music_cache_updater`'s `update_cache()`. Both are path dependencies: run the tests
here too after changing them.

A Mac finds `song.mp3` when asked for `Song.mp3`, and the site does not:
`library.written_name` gives the name as it is on disk.
