# massembler_server

An optional helper for [massembler](../massembler/). It separates a song into
its instruments and follows its beat, so the Waveform Editor can show **where
the vocals, drums, bass and other instruments play**, and a more reliable tempo
with its bars.

massembler works without it: its other layers are computed in the browser.

Part of the mazy_suite.

## Setup

Requires [uv](https://docs.astral.sh/uv/).

```sh
uv sync
```

This creates `.venv` with Python 3.12 and all dependencies (torch is large). The
first song also downloads the two models, about 160 MB, and so takes longer.

## Usage

```sh
uv run massembler_server
```

```
massembler_server 0.1.0 on http://localhost:8770 (mps); Ctrl+C stops it
```

Then, in massembler:

1. Open a file in the Waveform Editor
2. At the bottom of the **Layers** panel, click **Vocals, drums…: set a server**
   and connect to `http://localhost:8770`
3. Switch on **Vocals**, **Drums**, **Bass** or **Other instruments**

The song is sent when one of those layers is on, not before. On an Apple M5 Max
a song of four to five minutes takes about 7 seconds. On its CPU alone, a
two-minute song took 14 seconds, loading the models included; an older computer
will need longer.

### Options

| Option | What it does |
|---|---|
| `--port 8770` | The port to listen on |
| `--host 0.0.0.0` | Lets the other computers of your network in. By default only this computer can connect |
| `--allow-origin URL` | Also takes songs from a massembler served at this address (may be repeated) |
| `--device cpu` | `auto` (the default) takes an NVIDIA or Apple graphics card when there is one |
| `--no-cache` | Does not keep the analyses |

### Which pages may use it

Any web page can try to talk to a server on your computer, so this one only
takes songs from massembler on `localhost` and on the
[live site](https://jeanlazarou.github.io/mazy-suite/massembler/). For a copy
served elsewhere, name its address:

```sh
uv run massembler_server --host 0.0.0.0 --allow-origin http://192.168.1.20:8080
```

Browsers have rules of their own when massembler is on **https**, as on the live
site. They only let it reach an https server, or one on the same computer, and
Chrome may first ask whether the site may access your local network. Safari may
refuse even a server on the same computer; use Chrome or Firefox then.

There is no password: with `--host 0.0.0.0`, anyone on the network can send it
songs.

## What it keeps

The analyses, a few hundred kilobytes each, go in `~/.cache/massembler_server`,
so a song is only listened to once. The audio itself is never written to disk.
The folder can be deleted at any time.

## How it works

- **demucs** (the htdemucs model) separates the song into four stems. The server
  measures how loud each one is every 50 ms, and sends those curves, not the
  stems. It runs without demucs's random shift, so a song always gives the same
  answer.
- **Beat This!** marks the beats and the first beat of each bar.
- **massembler decides** what counts as playing
  ([stemLayers.ts](../massembler/src/utils/stemLayers.ts)), so that can be tuned
  without listening again.

The app sends the audio it has decoded, as WAV, rather than the original file:
decoders disagree by some milliseconds on where an MP3 starts.

`POST /analyse` takes an audio file as its body and answers with one JSON object
per line: progress first (`{"stage": "separating", "progress": 0.4}`), then
`{"result": ...}` or `{"error": ...}`. `GET /` says who it is. Songs are taken
one at a time, and closing the page stops the work on its song.

## Limits

- "Other instruments" is everything that is not vocals, drums or bass: guitars,
  keys and strings are not told apart
- Backing vocals and voice-like sounds count as vocals; very soft singing may be
  missed

## Tests

```sh
uv run pytest
```

They use a stand-in for the models, so they take a second and download nothing.
