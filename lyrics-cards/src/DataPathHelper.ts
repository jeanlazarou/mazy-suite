import { useState, useEffect } from 'react';
import { fetchJson } from './library';

const FILTERED_ALBUMS = '../albums.json';
const DATA_PATHS = ['./data', '../data', '/data'];

const hasAlbums = async (url: string): Promise<boolean> => {
    try {
        return Array.isArray(await fetchJson(url));
    } catch {
        return false;
    }
};

/**
 * Custom hook to detect the correct path to data files
 * It checks which path is valid by attempting to load the albums.json file
 */
export const useDataPath = () => {
    const [dataPath, setDataPath] = useState<string>(DATA_PATHS[0]);
    const [isLoading, setIsLoading] = useState<boolean>(true);
    const [error, setError] = useState<string | null>(null);
    const [useFilteredAlbums, setUseFilteredAlbums] = useState<boolean>(false);

    useEffect(() => {
        const detectPath = async () => {
            // A filtered albums.json at root level replaces the data folder's list
            setUseFilteredAlbums(await hasAlbums(FILTERED_ALBUMS));

            for (const path of DATA_PATHS) {
                if (await hasAlbums(`${path}/albums.json`)) {
                    setDataPath(path);
                    setIsLoading(false);
                    return;
                }
            }

            setError('Could not locate data folder. Please check your deployment.');
            setIsLoading(false);
        };

        detectPath();
    }, []);

    return { dataPath, isLoading, error, useFilteredAlbums };
};

/**
 * Utility function to resolve a data file path based on the detected data path
 */
export const resolveDataPath = (dataPath: string, fileName: string, useFilteredAlbums: boolean = false): string => {
    // Special case for albums.json when using filtered version
    if (useFilteredAlbums && fileName === 'albums.json') {
        return FILTERED_ALBUMS;
    }
    return `${dataPath}/${fileName}`;
};

/**
 * Utility function to resolve a lyrics file path based on the detected data path
 */
export const resolveLyricsPath = (dataPath: string, title: string): string => {
    // The * or + ending a title isn't part of its file's name
    const fileName = title.replace(/[*+]$/, '');
    // Only what would end the path: Vite's server doesn't decode an encoded comma or $
    return `${dataPath}/lyrics/${encodeURI(fileName).replace(/[?#]/g, encodeURIComponent)}.srt`;
};
