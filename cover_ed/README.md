# cover_ed

Desktop app to edit the tags of MP3 files: title, artist, album, year and
cover. It is made with [Tauri](https://tauri.app/): React screens, and Rust for
the files.

![The songs of a folder as cards, each with its cover, title, artists and album, an Edit Metadata button and a play button; four songs are ticked, and the Bulk Edit button at the top says 4](docs/screenshots/main-view.png)

## Using it

- **Select Directory** lists the MP3 files of a folder, not of its subfolders.
  Click a part of the path to go up.
- **Edit Metadata** changes one song. Emptying a field removes that tag. A song
  without a title shows its file name, which isn't saved as its title.
- **Bulk Edit** changes the songs ticked, and says which. An empty field leaves
  each song as it is. Opening another folder unticks everything.
- **Cover**: drop a JPEG or PNG image, or click to choose one, then click its
  preview to crop it. It is saved as a JPEG of at most 500 × 500 pixels.

## What happens to the files

- Only the tags you change are written. The others stay, and a file keeps its
  ID3 version (2.3 or 2.4). A file with no ID3v2 tag gets a 2.3 one, starting
  from its ID3v1 tag if it has one.
- The year goes in the field its version uses: `TYER` in 2.3, `TDRC` in 2.4.
- Each file is written as a copy beside it, which takes its place only once its
  audio is found identical. A song that can't be saved is named on screen.
- Known limit: of several comments with the same language and description, which
  ID3 doesn't allow, only one is kept.

These are the rules of [mp3-playlist-manager](../mp3-playlist-manager/) and
[finish_album](../finish_album/), which tag whole albums from their playlist.

## Building it

There is no download: you build the app on the kind of computer it will run on.
You need [Node.js](https://nodejs.org/) with [pnpm](https://pnpm.io/installation),
[Rust](https://www.rust-lang.org/tools/install), and your system's build tools.

### On a Mac

```
xcode-select --install    # Apple's command line tools; Xcode itself isn't needed
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh    # Rust
```

Open a new terminal so that it finds Rust, then, in this folder:

```
pnpm install
pnpm tauri build --bundles app
```

The first build takes a few minutes. The app is then
`src-tauri/target/release/bundle/macos/mp3-metadata-updater.app`: drag it to
Applications. It is made for the chip of the Mac that built it, Apple or Intel.
It isn't signed with an Apple developer account, so another Mac may refuse to
open it.

### On Windows and Linux

Install [what Tauri needs on your system](https://tauri.app/start/prerequisites/),
then run `pnpm install` and `pnpm tauri build`. The installers are in
`src-tauri/target/release/bundle/`.

## Development

```
pnpm tauri dev                # run it, reloading as you edit
pnpm test                     # tests of the screens' logic
cd src-tauri && cargo test    # tests of the tags
```

- `src-tauri/src/mp3.rs`: reading and writing tags
- `src/library.ts`: search, breadcrumbs, and what changed in the form

## Licences

Default cover image downloaded from <https://freesvg.org/stylised-piano>
(published by OpenClipart), SVG ID: 181374,
[Creative Commons public domain](https://creativecommons.org/publicdomain/).

## Links

Online metadata viewer: <https://exifmeta.com/>
