#!/usr/bin/env bash
# Assembles the demo/portal site into _site/:
#   /            portal launcher page
#   /data        demo album data (examples/)
#   /music       demo album audio (examples/)
#   /<app>/      one folder per built web app (APPS)
#
# The site is served under an arbitrary prefix (e.g. GitHub Pages'
# /mazy-suite/), so demo track URLs are rewritten to be relative to the
# app pages. Portal cards of apps not in APPS point at the repository.
#
# Usage: scripts/build_site.sh            # builds APPS="player"
#        APPS="player lyrics-cards" scripts/build_site.sh
set -euo pipefail
cd "$(dirname "$0")/.."

APPS=${APPS:-player}
ALL_WEB_APPS="player player_editor live_prompter gig_anim track_mixer groove_lab massembler sequence-builder lyrics-cards mix-mastering lyrics_book twin_diff vox_noise_gate album_studio lyric_desk"
REPO_URL="https://github.com/jeanlazarou/mazy-suite"
SITE=_site

rm -rf "$SITE"
mkdir -p "$SITE"

cp portal/index.html "$SITE/index.html"
cp -R examples/data "$SITE/data"
cp -R examples/music "$SITE/music"

# absolute /music/files/... URLs (track urls and cache keys/ids) would
# escape the site prefix; app pages live one level deep, so ../music works
for f in "$SITE"/data/*.json; do
  sed -i.bak 's|"/music/files/|"../music/files/|g' "$f"
done

for app in $APPS; do
  echo "=== building $app"
  if [ "$app" = "mix-mastering" ]; then
    # Go project: the frontend lives in web/ and needs the WASM engine
    # built first (requires the Go toolchain on PATH).
    (cd "$app" && \
      mkdir -p web/public && \
      GOOS=js GOARCH=wasm go build -o web/public/engine.wasm ./cmd/wasm/ && \
      GOROOT=$(go env GOROOT) && \
      { cp "$GOROOT/lib/wasm/wasm_exec.js" web/public/ 2>/dev/null || \
        cp "$GOROOT/misc/wasm/wasm_exec.js" web/public/; })
    (cd "$app/web" && pnpm install --frozen-lockfile && pnpm build)
    cp -R "$app/web/dist" "$SITE/$app"
    continue
  fi
  if [ "$app" = "lyrics_book" ]; then
    # The book embeds a lyrics file at build time and defaults to the real
    # lyrics.md at the suite root — personal data, gitignored, and absent on
    # CI. Point it at the demo album's lyrics instead, the same "Back to
    # Normal" whose audio and covers this site already serves.
    (cd "$app" && pnpm install --frozen-lockfile && \
      LYRICS_FILE=../examples/lyrics.md pnpm build)
    cp -R "$app/dist" "$SITE/$app"
    continue
  fi
  if [ "$app" = "twin_diff" ]; then
    # Twin Diff reads the site's shared /data and /music (at ../ from its
    # page). A local build copies whatever link_data.sh linked into public/;
    # drop it, so the site is the same as one built on CI.
    (cd "$app" && pnpm install --frozen-lockfile && pnpm build)
    cp -R "$app/dist" "$SITE/$app"
    rm -rf "$SITE/$app/data" "$SITE/$app/music"
    continue
  fi
  if [ "$app" = "sequence-builder" ] || [ "$app" = "live_prompter" ] || [ "$app" = "album_studio" ]; then
    # Same shared /data and /music as Twin Diff, but their public/ holds only
    # those links -- and locally they can point at a whole music collection,
    # gigabytes Vite would copy into dist/. SUITE_SITE skips public/ entirely.
    (cd "$app" && pnpm install --frozen-lockfile && SUITE_SITE=1 pnpm build)
    cp -R "$app/dist" "$SITE/$app"
    continue
  fi
  (cd "$app" && pnpm install --frozen-lockfile && pnpm build)
  if [ -d "$app/build" ]; then
    cp -R "$app/build" "$SITE/$app"
  else
    cp -R "$app/dist" "$SITE/$app"
  fi
done

# cards of apps not deployed on this site link to their source instead
for app in $ALL_WEB_APPS; do
  case " $APPS " in
    *" $app "*) ;;
    *) sed -i.bak "s|href=\"./$app/\"|href=\"$REPO_URL/tree/main/$app\"|" "$SITE/index.html" ;;
  esac
done

find "$SITE" -name '*.bak' -delete
echo "=== site assembled in $SITE/ ($(du -sh "$SITE" | cut -f1))"
