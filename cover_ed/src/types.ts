export interface Mp3File {
  path: string;
  name: string; // of the file, without its extension
  title?: string;
  artist?: string;
  album?: string;
  year?: number;
  cover_art?: number[];
}

/** What to change in a file. A tag left out stays, an empty text removes it. */
export interface Changes {
  title?: string;
  artist?: string;
  album?: string;
  year?: string;
  cover?: number[]; // JPEG
}
