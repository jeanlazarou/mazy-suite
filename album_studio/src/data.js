// Reading the suite's data folder. Run on its own, the studio serves it at
// ./data (a symlink made by scripts/link_data.sh); on the suite's site the apps
// live one folder down and share the site's /data, at ../ instead. Which one
// is found out once, from where albums.json answers.

let rootPromise = null;

const encodePath = (path) => path.split('/').map(encodeURIComponent).join('/');

// A dev server answers a missing file with the app's own index.html
function isFile(response) {
  return response.ok && !/text\/html/i.test(response.headers.get('content-type') ?? '');
}

export function dataRoot() {
  rootPromise ??= fetch('./data/albums.json', { method: 'HEAD', cache: 'no-store' })
    .then((response) => (isFile(response) ? '.' : '..'))
    .catch(() => '..');

  return rootPromise;
}

export async function dataUrl(path) {
  return `${await dataRoot()}/data/${encodePath(path)}`;
}

// a path written in a description, which may already be URL-encoded
export async function dataUrlOfLink(src) {
  let path = src;

  try {
    path = decodeURI(src);
  } catch {
    // not encoded after all
  }

  return dataUrl(path);
}

export async function exists(url) {
  try {
    return isFile(await fetch(url, { method: 'HEAD', cache: 'no-store' }));
  } catch {
    return false;
  }
}

// the file's text, or null when there is none
export async function loadText(path) {
  try {
    const response = await fetch(await dataUrl(path), { cache: 'no-store' });

    return isFile(response) ? await response.text() : null;
  } catch {
    return null;
  }
}

// { value } or { error }
export async function loadJson(path) {
  const text = await loadText(path);

  if (text === null) return { error: 'missing' };

  try {
    return { value: JSON.parse(text) };
  } catch (error) {
    return { error: error.message };
  }
}

// runs `task` on every item, at most `size` at a time, results in order
export async function inPool(items, size, task) {
  const results = new Array(items.length);
  let next = 0;

  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await task(items[index], index);
    }
  };

  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));

  return results;
}
