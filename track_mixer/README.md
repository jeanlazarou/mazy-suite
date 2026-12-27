# Track Mixer

Multitrack mixer for the Mazy Suite: mixes the stems of a song (all starting at
time 0) into a stereo mixdown by **drawing level lines directly on the
waveforms** — no faders.

- [SPECIFICATION.md](SPECIFICATION.md) — full specification: concepts, UI,
  audio engine, mix document format, suite integration, milestones.
- [sketch/index.html](sketch/index.html) — the first prototype, kept as a
  reference.

## Using it

```
pnpm install
pnpm dev
```

It starts with three made-up stems, so there is something to try at once:

- click a waveform's level line to add points, and drag them,
- shift+drag to create a mute region, then 1/2/3 for the fade speed,
- S/M to solo/mute, B to compare with the raw stems, Space to play,
- **Open…** loads your own stems, a `mix.json`, or both,
- **Save** keeps the mix as `mix.json`, **Export WAV** renders the mixdown.

The **?** button lists every gesture and key.

## Sharing a mix with the band

Put a song online once, and everyone who has the link can hear the mix, change
it, and propose their version. Nobody needs an account, and nothing runs on the
server: it only holds files.

**Putting the song online**

1. Open the stems with **Open…** (MP3 rather than WAV: everyone downloads them)
   and make a first mix.
2. **Share…** asks for the title and saves `mix.json`. Put it in the folder of
   the stems, and upload that folder to the site where Track Mixer is.
3. Give **Share…** the folder's address: it makes the link to send.

Anyone who has the link can also download the stems.

**Proposing a variation**

1. Open the link and change anything. The original stays as it is: the first
   change starts a version of your own.
2. **Share…** asks for your name and a note, and makes a link to paste in the
   group chat. The whole variation is inside the link, usually one or two
   thousand characters. It is kept nowhere else, so keep the link.

**Comparing**

Opening a variation's link shows it next to the original. Click a name to hear
that version, or press **V** to go back and forth: the song keeps playing from
the same spot. The lanes that differ from the original say what changed, and a
dashed line shows the original level. **+ Variation** adds more links, to
compare several, and changing a variation starts yours from it.

**Keeping the good ones**

Whoever looks after the song's folder can keep variations with the song, so
that everyone finds them there without their links:

1. Open the song, and add the variations with their links.
2. In **Share…**, under "Keep variations with the song", tick the ones to keep,
   and save `variations.json`.
3. Upload it next to the song's `mix.json`, in place of the one there.

They show the next time someone opens or reloads the song, with the variation
each one started from. Untick one and upload again to take it out.

Drawing needs a computer. A phone is for listening and comparing.

## In the suite

Pipeline position:

```
stems → track_mixer → mixdown (WAV) → mix-mastering → player
```

## Status

All the milestones of the specification are built: level lines, mute and fade
regions, groups, EQ, pan, zoom, undo, saving, export, and opening songs from the
suite's `data/stems/<album>/<song>/`. Shared mixes came after them (v0.2.0),
then the variations kept with a song (v0.3.0).
Opening from the suite, **Suite…**, and saving next
to the stems need the dev server; elsewhere **Open…** and downloads do the same.
