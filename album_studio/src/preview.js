// Addresses of the player's description preview (`?preview=description`).

export const FLAGS = ['timeline', 'dark', 'mobile'];

// The window sizes a preview is drawn at before it is scaled into its box:
// wide enough for the desktop layout (the timeline sits beside the description
// above 960px), and a common phone.
export const DESKTOP_WIDTH = 1280;
export const PHONE_WIDTH = 390;

export function previewUrl(playerUrl, list, view, base = globalThis.location?.href) {
  const url = new URL(playerUrl, base);

  url.searchParams.set('list', list);
  url.searchParams.set('preview', 'description');
  url.searchParams.set('theme', view.theme);

  FLAGS.forEach((flag) => url.searchParams.set(flag, view[flag] ? '1' : '0'));

  return url.href;
}

// The player beside the studio: on the suite's site the apps are sibling
// folders, locally it is the player's dev server.
export function defaultPlayerUrl(dataRoot) {
  return dataRoot === '..' ? '../player/' : 'http://localhost:3000/';
}

// Whether anything answers at the player's address. The answer itself cannot
// be read from another origin, but a refused connection rejects the fetch.
export async function answers(playerUrl, base = globalThis.location?.href) {
  try {
    await fetch(new URL(playerUrl, base), { mode: 'no-cors', cache: 'no-store' });

    return true;
  } catch {
    return false;
  }
}

// `null` for an address that is not one
export function playerOrigin(playerUrl, base = globalThis.location?.href) {
  try {
    return new URL(playerUrl, base).origin;
  } catch {
    return null;
  }
}
