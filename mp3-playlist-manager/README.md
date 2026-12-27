# MP3 playlist manager

Copies an album's MP3 files to another folder and writes the album's playlist JSON
into the copies: title, album, authors, year, track number and, if you like, the
cover. The source files are not changed.

To complete the files of your library in place, and take the album to your site,
use [finish_album](../finish_album/) instead.

## Usage

```bash
poetry install

# Tags only
poetry run playlist-manager -d input_dir -o output_dir -l playlist.json list

# Tags and cover (JPEG or PNG)
poetry run playlist-manager -d input_dir -o output_dir -l playlist.json cover -c cover.jpg
```

The output folder must exist. `-v` names each file as it is done. A song of the
playlist without a file in the input folder is reported and skipped.

- All these tags are written, over the ones the file had. Its other tags stay.
- What the playlist does not say (a song without a date, for instance) is left as
  it is in the file.
- The file keeps its ID3 version, 2.3 or 2.4, and its audio is checked to be
  identical.

## Tests

```bash
poetry run pytest
```
