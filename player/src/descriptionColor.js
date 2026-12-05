// A song's own colour, written as a bullet under the song: a colour code, then
// optionally the colour's name, which only shows as a tooltip.
//
//   1. $T:Amber of Waiting
//
//      - $AC
//      - $COLOR:#FFBF00 Amber
//
// The line itself is removed. The song gets a small swatch in front of its
// title, and DescriptionModal copies the colour onto the song's list item as
// `--song-color`, for the themes that paint a song with it.

const MARKER = /^\s*(?:(?:[-*+]|\d+[.)])\s+)?\$COLOR:\s*(.*?)\s*$/;

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

// null for any other line; `hex` is null when the code is not a colour code
export function colorMarker(line) {
  const match = line.match(MARKER);

  if (!match) return null;

  const [code = "", ...name] = match[1].split(/\s+/);

  return {
    hex: HEX.test(code) ? code.toUpperCase() : null,
    name: name.join(" "),
    text: match[1],
  };
}

function escapeAttribute(text) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export function renderSwatch({ hex, name }) {
  const title = name ? ` title="${escapeAttribute(name)}"` : "";

  return `<span class="description-song-swatch" style="--song-color: ${hex}"${title} aria-hidden="true"></span>`;
}
