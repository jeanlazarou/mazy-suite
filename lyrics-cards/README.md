# lyrics-cards

Browse your albums and read each song's lyrics, one card per song.

## Using it

- The start page lists the albums; the search looks at their titles.
- Click an album to see its songs. At the default text size a card shows the
  first lines only; **from size 14 it shows all the lyrics**.
- A line sung several times in a row is shown once.
- Drag cards to compare songs side by side. The order isn't kept: to order an
  album, use [sequence-builder](../sequence-builder/).
- **Play Album**, or the round button on an album, opens it in the
  [player](../player/).
- Each album has its own address (`…/lyrics-cards/#back-to-normal`), so it can
  be bookmarked, and the browser's Back returns to the list as you left it.

## The files it reads

The suite's shared `data/` folder, looked for inside the app's folder
(`./data`), then beside it (`../data`, as on the site), then at the root
(`/data`):

- `albums.json`, the list of albums. If there is another `albums.json` beside
  the app's folder (`../albums.json`), the start page lists only its albums.
- `<album>.json`, with its cover `<album>-500.jpg`, else `<album>.jpg`
  (or another type, given by `image` in `albums.json`)
- `lyrics/<song title>.srt`, without the `*` or `+` that ends some titles

It asks for a few files at a time, and waits and asks again when the server
answers that it is busy.

## Development

```
../scripts/link_data.sh demo lyrics-cards    # or library, for your own albums
pnpm install
pnpm dev
pnpm test
pnpm build                                   # static files, in dist/
```

- `src/library.ts`: fetching, reading SRT files, and what the cards say
- `src/DataPathHelper.ts`: finding the data folder
