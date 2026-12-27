import { PerformanceData, Lyric, Album, Track } from "../types";
import { fileFromTitle } from "../utils/fileUtils";
import { parseSRT } from "../utils/lyricsUtils";
import { readPerformance } from "../utils/performance";

// Relative so the app also works one level deep, as on the portal site
// (`../data` resolves the same as `/data` when served at the domain root,
// since a browser clamps `..` at the origin). Exported because several
// components build their own `/data/...` image URLs directly.
export const API_BASE_URL = "../data";

export const fetchPerformanceData = async (
  performanceFile: string
): Promise<PerformanceData> => {
  try {
    const response = await fetch(`${API_BASE_URL}/${performanceFile}`);
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    return readPerformance(await response.json());
  } catch (error) {
    console.error("Error fetching performance data:", error);
    throw error;
  }
};

export const fetchLyrics = async (trackTitle: string, signal?: AbortSignal): Promise<Lyric[]> => {
  try {
    const response = await fetch(
      `${API_BASE_URL}/lyrics/${fileFromTitle(trackTitle)}.srt`,
      { signal }
    );
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    const text = await response.text();
    return parseSRT(text);
  } catch (error) {
    if (!signal?.aborted) console.error("Error fetching lyrics:", error);
    throw error;
  }
};

export const savePerformanceData = (
  performanceFile: string,
  data: PerformanceData
): void => {
  const jsonString = JSON.stringify(data, null, 2);
  const blob = new Blob([jsonString], { type: "application/json" });
  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;
  a.download = performanceFile;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

interface AlbumEntry {
  name: string;
  image?: string; // cover file extension
}

export const fetchAlbums = async (): Promise<Album[]> => {
  try {
    const response = await fetch(`${API_BASE_URL}/albums.json`);
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    const albumsList = await response.json();
    const albumsWithDetails = await Promise.all(
      albumsList.map(async (album: AlbumEntry): Promise<Album[]> => {
        try {
          const detailsResponse = await fetch(`${API_BASE_URL}/${album.name}.json`);
          const { title } = await detailsResponse.json();
          return [{
            id: album.name,
            name: title,
            title,
            coverImage: `${album.name}.${album.image || "jpg"}`,
          }];
        } catch (error) {
          // The other albums can still be used
          console.error(`Error fetching album ${album.name}:`, error);
          return [];
        }
      })
    );
    return albumsWithDetails.flat();
  } catch (error) {
    console.error("Error fetching albums:", error);
    throw error;
  }
};

export const fetchAlbumTracks = async (albumName: string): Promise<Track[]> => {
  try {
    const response = await fetch(`${API_BASE_URL}/${albumName}.json`);
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    const data = await response.json();
    return data.playlist.map((track: any) => ({
      ...track,
      id: track.url,
      albumId: albumName,
    }));
  } catch (error) {
    console.error(`Error fetching album tracks for ${albumName}:`, error);
    throw error;
  }
};
