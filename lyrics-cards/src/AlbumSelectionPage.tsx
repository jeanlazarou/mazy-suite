import { useState, useEffect } from 'react';
import Cover from './Cover';
import { resolveDataPath } from './DataPathHelper';
import { Album, AlbumData, albumHash, fetchJson, formatPeriod, formatTrackCount, mapLimit, playerUrl } from './library';

interface AlbumSelectionPageProps {
  dataPath: string;
  useFilteredAlbums: boolean;
}

const AlbumSelectionPage = ({ dataPath, useFilteredAlbums }: AlbumSelectionPageProps) => {
  const [albums, setAlbums] = useState<Album[]>([]);
  const [albumsData, setAlbumsData] = useState<Record<string, AlbumData>>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState<string>('');

  // Function to open player for all albums
  const openMainPlayer = () => {
    window.open('../player', '_blank');
  };

  // Function to open player for a specific album
  const openAlbumInPlayer = (albumName: string) => {
    window.open(playerUrl(albumName), '_blank');
  };

  // Load albums on component mount
  useEffect(() => {
    let cancelled = false;

    const loadAlbumsData = async () => {
      try {
        setLoading(true);

        // Fetch the list of albums (using filtered version if available)
        const albumsList = await fetchJson<Album[]>(resolveDataPath(dataPath, 'albums.json', useFilteredAlbums));

        // Fetch each album's data to get the title
        const data: Record<string, AlbumData> = {};

        await mapLimit(albumsList, 6, async (album) => {
          try {
            data[album.name] = await fetchJson<AlbumData>(resolveDataPath(dataPath, `${album.name}.json`));
          } catch (err) {
            console.error(`Error loading data for ${album.name}:`, err);
          }
        });

        if (cancelled) return;
        setAlbums(albumsList);
        setAlbumsData(data);
      } catch (err) {
        if (cancelled) return;
        setError(`Error loading albums: ${err instanceof Error ? err.message : 'Unknown error'}`);
      }
      setLoading(false);
    };

    loadAlbumsData();

    return () => { cancelled = true; };
  }, [dataPath, useFilteredAlbums]);

  // Get background color style for album card
  const getBackgroundStyle = (album: Album) => {
    if (album.displayColor) {
      return { backgroundColor: album.displayColor };
    } else if (album.color) {
      return { backgroundColor: album.color };
    }
    return {};
  };

  // Filter albums based on search term
  const filteredAlbums = albums.filter(album => {
    const albumTitle = albumsData[album.name]?.title || album.name;
    return albumTitle.toLowerCase().includes(searchTerm.toLowerCase());
  });

  return (
    <div className="container mx-auto px-4 py-8">
      <header className="mb-8 text-center">
        <h1 className="text-3xl font-bold text-gray-800 mb-2">Albums</h1>

        {/* Player access button */}
        <button
          onClick={openMainPlayer}
          className="px-4 py-2 bg-indigo-600 text-white rounded-md hover:bg-indigo-700 transition-colors mb-6"
        >
          Open Music Player
        </button>

        {/* Search input */}
        <div className="max-w-md mx-auto">
          <div className="relative">
            <input
              type="text"
              placeholder="Search albums..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full px-4 py-2 rounded-full border border-gray-300 focus:ring-2 focus:ring-blue-300 focus:border-blue-500 outline-none transition-colors"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                ×
              </button>
            )}
          </div>
        </div>
      </header>

      {error && (
        <div className="mb-6 p-4 bg-red-100 text-red-700 rounded-md">
          {error}
          <button
            className="ml-2 text-red-500 hover:text-red-700"
            onClick={() => setError(null)}
          >
            ×
          </button>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center items-center h-64">
          <p className="text-gray-500">Loading albums...</p>
        </div>
      ) : filteredAlbums.length === 0 ? (
        <div className="flex justify-center items-center h-64 flex-col">
          <p className="text-gray-500 mb-2">
            {searchTerm ? `No albums found matching "${searchTerm}"` : 'No albums'}
          </p>
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="text-blue-500 hover:text-blue-700"
            >
              Clear search
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {filteredAlbums.map((album) => {
            const albumInfo = albumsData[album.name];
            const title = albumInfo?.title || album.name;
            const period = formatPeriod(albumInfo?.period);

            return (
              <div
                key={album.name}
                className="bg-white rounded-lg shadow-md overflow-hidden hover:shadow-lg transition-shadow relative group has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-blue-500"
              >
                {/* Play button that appears only on hover, or always where there is no mouse */}
                <div className="absolute bottom-3 right-3 z-10 [@media(hover:hover)]:opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-200">
                  <button
                    onClick={() => openAlbumInPlayer(album.name)}
                    className="bg-indigo-500 hover:bg-indigo-600 text-white p-2 rounded-full transition-all"
                    title="Play in music player"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M8 5v14l11-7z" />
                    </svg>
                  </button>
                </div>

                <div
                  className="h-40 bg-gray-200 flex items-center justify-center"
                  style={getBackgroundStyle(album)}
                >
                  <Cover
                    dataPath={dataPath}
                    name={album.name}
                    extension={album.image}
                    alt=""
                    className="w-full h-full object-cover"
                    fallback={<div className="text-2xl font-bold text-white opacity-80">{title}</div>}
                  />
                </div>
                <div className="p-4">
                  <h2 className="text-lg font-semibold text-gray-800">
                    {/* The link covers the whole card */}
                    <a href={albumHash(album.name)} className="outline-none after:absolute after:inset-0">
                      {title}
                    </a>
                  </h2>
                  {period && <p className="text-sm text-gray-600">{period}</p>}
                  {albumInfo?.playlist && (
                    <p className="text-sm text-gray-600 mt-1">
                      {formatTrackCount(albumInfo.playlist.length)}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default AlbumSelectionPage;
