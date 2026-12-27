import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { Box, Loader, Text } from '@mantine/core';
import { DirectorySelector } from './components/DirectorySelector';
import { SearchAndSort } from './components/SearchAndSort';
import { FileList } from './components/FileList';
import { EditModal } from './components/EditModal';
import { AudioPlayer } from './components/AudioPlayer';
import { Mp3File } from './types';
import { SortKey, searchAndSort } from './library';
import { Footer } from './components/Footer';

function App() {
  const [currentDir, setCurrentDir] = useState('');
  const [files, setFiles] = useState<Mp3File[]>([]);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('title');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editedFile, setEditedFile] = useState<Mp3File | null>(null);
  const [selectedFiles, setSelectedFiles] = useState<string[]>([]);
  const [bulkEditing, setBulkEditing] = useState(false);
  const [playingFile, setPlayingFile] = useState<Mp3File | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [version, setVersion] = useState<string>('');

  const audioRef = useRef<HTMLAudioElement>(null);
  const lastLoad = useRef(0);

  const shownFiles = useMemo(() => searchAndSort(files, search, sortBy), [files, search, sortBy]);

  useEffect(() => {
    const getVersion = async () => {
      try {
        const ver = await invoke<string>('get_version');
        setVersion(ver);
      } catch (err) {
        console.error('Failed to get version:', err);
      }
    };
    getVersion();
  }, []);

  const loadFiles = useCallback(async (path: string) => {
    const load = ++lastLoad.current;
    setLoading(true);
    setError(null);
    try {
      const loadedFiles = await invoke<Mp3File[]>('read_directory', { path });
      if (load === lastLoad.current) setFiles(loadedFiles);
    } catch (err) {
      console.error(err);
      if (load !== lastLoad.current) return;
      setFiles([]);
      setError(`Failed to read the folder: ${err}`);
    } finally {
      if (load === lastLoad.current) setLoading(false);
    }
  }, []);

  // Another folder: nothing of the previous one may stay, selection included
  const openDir = (path: string) => {
    setCurrentDir(path);
    setFiles([]);
    setSelectedFiles([]);
    loadFiles(path);
  };

  const togglePlay = (file: Mp3File) => {
    const audio = audioRef.current;
    if (!audio) return;

    if (playingFile?.path !== file.path) {
      setPlayingFile(file);
    } else if (!audio.paused) {
      audio.pause();
    } else {
      audio.play().catch(handlePlayError);
    }
  };

  const handlePlayError = useCallback((err: unknown) => {
    // Going to another song interrupts the one starting
    if (err instanceof DOMException && err.name === 'AbortError') return;
    console.error('Playback failed', err);
    setError('This song could not be played.');
  }, []);

  const editedFiles = bulkEditing
    ? files.filter(file => selectedFiles.includes(file.path))
    : editedFile ? [editedFile] : [];

  return (
    <>
      <Box mx="auto" p="md">
        <DirectorySelector currentDir={currentDir} setCurrentDir={openDir} />
        <SearchAndSort
          search={search}
          setSearch={setSearch}
          sortBy={sortBy}
          setSortBy={setSortBy}
          selectedCount={selectedFiles.length}
          setBulkEditing={setBulkEditing}
        />

        {loading && <Loader />}
        {error && <Text color="red">{error}</Text>}

        <FileList
          // Back to the first page for another list
          key={`${currentDir}\n${search}\n${sortBy}`}
          files={shownFiles}
          selectedFiles={selectedFiles}
          setSelectedFiles={setSelectedFiles}
          setEditingFile={setEditedFile}
          playingPath={isPlaying ? playingFile?.path : undefined}
          togglePlay={togglePlay}
        />

        {editedFiles.length > 0 && (
          <EditModal
            files={editedFiles}
            bulk={bulkEditing}
            onSaved={() => loadFiles(currentDir)}
            onClose={() => { setEditedFile(null); setBulkEditing(false); }}
          />
        )}

        <AudioPlayer
          audioRef={audioRef}
          file={playingFile}
          setIsPlaying={setIsPlaying}
          onError={handlePlayError}
        />

        <Footer version={version} />
      </Box>
    </>
  );
}

export default App;
