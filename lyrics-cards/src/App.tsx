import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import './index.css';
import AlbumTracksViewer from './AlbumTracksViewer';
import AlbumSelectionPage from './AlbumSelectionPage';
import { useDataPath } from './DataPathHelper';
import { albumFromHash } from './library';

function App() {
  // The address holds the album (…/#its-name), so the browser's Back works
  const [selectedAlbum, setSelectedAlbum] = useState<string>(() => albumFromHash(location.hash));
  const [listOpened, setListOpened] = useState<boolean>(!selectedAlbum);
  const listScroll = useRef(0);
  const { dataPath, isLoading, error, useFilteredAlbums } = useDataPath();

  const showAlbum = (name: string) => {
    setSelectedAlbum(name);
    if (!name) setListOpened(true);
  };

  useEffect(() => {
    history.scrollRestoration = 'manual';

    const onHashChange = () => {
      const name = albumFromHash(location.hash);
      if (name && !selectedAlbum) {
        listScroll.current = window.scrollY;
        history.replaceState({ fromList: true }, '');
      }
      showAlbum(name);
    };

    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [selectedAlbum]);

  useLayoutEffect(() => {
    window.scrollTo(0, selectedAlbum ? 0 : listScroll.current);
  }, [selectedAlbum]);

  // Function to go back to album selection
  const handleBackToSelection = () => {
    if (history.state?.fromList) {
      history.back();
    } else {
      history.pushState(null, '', location.pathname + location.search);
      showAlbum('');
    }
  };

  // Show loading state while detecting the data path
  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center">
        <p className="text-gray-600">Loading application...</p>
      </div>
    );
  }

  // Show error state if data path detection failed
  if (error) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center flex-col">
        <div className="bg-red-100 text-red-700 p-4 rounded-md mb-4 max-w-md">
          <p className="font-semibold mb-2">Error Loading Application</p>
          <p>{error}</p>
        </div>
        <p className="text-gray-600">
          Please ensure the data folder is properly configured.
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-100">
      {selectedAlbum && (
        <AlbumTracksViewer
          key={selectedAlbum}
          albumName={selectedAlbum}
          onBack={handleBackToSelection}
          dataPath={dataPath}
        />
      )}
      {/* Kept while an album is open: its albums, search and place are still there on return */}
      {listOpened && (
        <div hidden={selectedAlbum !== ''}>
          <AlbumSelectionPage dataPath={dataPath} useFilteredAlbums={useFilteredAlbums} />
        </div>
      )}
    </div>
  );
}

export default App;
