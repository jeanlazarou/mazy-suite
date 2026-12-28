// The Layer pictures an animation can be: every .layer file of this folder, by
// its name without the extension. Made with the Layer editor, saved with Save.
const files = import.meta.glob('./*.layer', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

export const pictures: Record<string, string> = Object.fromEntries(
  Object.entries(files).map(([path, source]) => [path.replace(/^\.\/(.*)\.layer$/, '$1'), source]));

export const DEFAULT_PICTURE = 'song';

/** The picture a track shows: the one it names, if there is one */
export const pictureOf = (name: string | undefined) => name !== undefined && name in pictures ? name : DEFAULT_PICTURE;
