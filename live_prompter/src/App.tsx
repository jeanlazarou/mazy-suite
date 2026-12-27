import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Album, AlbumData, Track, CustomPlaylistTrack } from './types';
import { PrompterState } from './utils/peerLink';
import { DATA } from './utils/paths';
import { CUSTOM_PLAYLIST, fetchAlbum } from './utils/albums';
import { isTypingTarget } from './utils/keyboard';
import {
  PlayingSet, SavedSong, albumItems, restoreSet, savedSong, startSet, step, upcomingTrack, withItems
} from './utils/playingSet';
import { arrayMove } from '@dnd-kit/sortable';
import { useAudioPlayer } from './hooks/useAudioPlayer';
import { useLyrics } from './hooks/useLyrics';
import { useLocalStorage } from './hooks/useLocalStorage';
import { useGigAnimLink } from './hooks/useGigAnimLink';
import { Sidebar } from './components/Sidebar';
import { PlayerControls } from './components/PlayerControls';
import { LyricDisplay } from './components/LyricDisplay';
import { Waveform } from './components/Waveform';
import { GigAnimLinkDialog } from './components/GigAnimLinkDialog';

interface AlbumWithTitle extends Album {
  title?: string;
}

function App() {
  const [albums, setAlbums] = useState<AlbumWithTitle[]>([]);
  const [selectedAlbum, setSelectedAlbum] = useLocalStorage<string | null>('live-prompter-selected-album', null);
  const [albumData, setAlbumData] = useState<AlbumData | null>(null);
  const [playingSet, setPlayingSet] = useState<PlayingSet | null>(null);
  const [lastSong, setLastSong] = useLocalStorage<SavedSong | null>('live-prompter-last-song', null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [albumError, setAlbumError] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useLocalStorage<boolean>('live-prompter-sidebar-collapsed', false);
  const [customPlaylist, setCustomPlaylist] = useLocalStorage<CustomPlaylistTrack[]>('live-prompter-custom-playlist', []);
  const [customPlaylistVisible, setCustomPlaylistVisible] = useLocalStorage<boolean>('live-prompter-custom-playlist-visible', false);

  // Add waveform current time state
  const [waveformCurrentTime, setWaveformCurrentTime] = useState<number>(0);

  const {
    wavesurferRef,
    regionsPluginRef,
    playerState,
    currentTrack,
    error: audioError,
    isReady: isWaveSurferReady,
    initializeWaveSurfer,
    createLyricRegions,
    loadTrack,
    play,
    pause,
    stop,
    seekTo,
    setVolume,
    clearError
  } = useAudioPlayer();

  const {
    lyrics,
    loading: lyricsLoading,
    error: lyricsError,
    getCurrentLyric,
    getUpcomingLyrics
  } = useLyrics(currentTrack?.title || null);

  // What gig_anim follows when linked
  const trackUrl = currentTrack?.url;
  const trackTitle = currentTrack?.title;
  const prompterState = useMemo<PrompterState>(() => ({
    type: 'state',
    track: trackUrl && trackTitle ? { url: trackUrl, title: trackTitle } : null,
    playing: playerState.isPlaying,
  }), [trackUrl, trackTitle, playerState.isPlaying]);

  const gigAnimLink = useGigAnimLink(prompterState, playerState.currentTime);
  const [gigAnimDialogOpen, setGigAnimDialogOpen] = useState(false);
  const closeGigAnimDialog = useCallback(() => setGigAnimDialogOpen(false), []);

  const handleGigAnimLink = useCallback(() => {
    if (gigAnimLink.status === 'off' || gigAnimLink.status === 'lost') gigAnimLink.start();
    setGigAnimDialogOpen(true);
  }, [gigAnimLink]);

  // Load albums on mount
  useEffect(() => {
    const loadAlbums = async () => {
      try {
        const response = await fetch(`${DATA}/albums.json`);
        if (!response.ok) {
          throw new Error('Failed to load albums');
        }
        const albumsData = await response.json();

        // Load titles for each album
        const albumsWithTitles = await Promise.all(
          albumsData.map(async (album: Album) => {
            try {
              const { title } = await fetchAlbum(album.name);
              if (title) return { ...album, title };
            } catch {
              console.warn(`Failed to load title for album: ${album.name}`);
            }
            // Fallback to capitalized name if title can't be loaded
            return { ...album, title: album.name.charAt(0).toUpperCase() + album.name.slice(1) };
          })
        );

        // Sort albums alphabetically by title
        const sortedAlbums = albumsWithTitles.sort((a: AlbumWithTitle, b: AlbumWithTitle) => {
          const titleA = a.title || a.name;
          const titleB = b.title || b.name;
          return titleA.localeCompare(titleB);
        });

        setAlbums(sortedAlbums);
      } catch (error) {
        console.error('Failed to load albums:', error);
        setError('Failed to load albums');
      } finally {
        setLoading(false);
      }
    };

    loadAlbums();
  }, []);

  // Load album data when album is selected
  useEffect(() => {
    if (!selectedAlbum || selectedAlbum === CUSTOM_PLAYLIST) return;
    let current = true;

    setAlbumData(null);
    fetchAlbum(selectedAlbum)
      .then(data => {
        if (current) setAlbumData(data);
      })
      .catch(error => {
        if (!current) return;
        // Back to the list: the album may have been renamed or removed
        console.error('Failed to load album data:', error);
        setAlbumError(`Failed to load album: ${selectedAlbum}`);
        setSelectedAlbum(null);
      });

    return () => { current = false; };
  }, [selectedAlbum, setSelectedAlbum]);

  // Sync waveform time with player time
  useEffect(() => {
    setWaveformCurrentTime(playerState.currentTime);
  }, [playerState.currentTime]);

  const chosenRef = useRef(false);
  const playSet = useCallback((set: PlayingSet | null) => {
    if (!set) return;
    chosenRef.current = true;
    setPlayingSet(set);
    setLastSong(savedSong(set));
    loadTrack(set.track, true);
  }, [loadTrack, setLastSong]);

  // After a reload, bring the last song back, paused
  const restoreRef = useRef(true);
  useEffect(() => {
    if (!restoreRef.current) return;
    restoreRef.current = false;
    if (!lastSong) return;

    const restore = async () => {
      const items = lastSong.source === CUSTOM_PLAYLIST
        ? customPlaylist
        : albumItems((await fetchAlbum(lastSong.source)).playlist);
      const set = restoreSet(lastSong, items);
      if (!set || chosenRef.current) return;
      setPlayingSet(set);
      loadTrack(set.track, false);
    };
    restore().catch(error => console.warn('Last song not restored:', error));
  }, [lastSong, customPlaylist, loadTrack]);

  // Create lyric regions when lyrics are loaded and WaveSurfer is ready
  useEffect(() => {
    if (isWaveSurferReady && lyrics.length > 0 && currentTrack) {
      createLyricRegions(lyrics);
    }
  }, [isWaveSurferReady, lyrics, currentTrack, createLyricRegions]);

  // Clear audio errors when they occur
  useEffect(() => {
    if (audioError) {
      console.error('Audio error:', audioError);
      // Auto-clear error after 5 seconds
      const timeout = setTimeout(() => {
        clearError();
      }, 5000);
      return () => clearTimeout(timeout);
    }
  }, [audioError, clearError]);

  useEffect(() => {
    if (!albumError) return;
    const timeout = setTimeout(() => setAlbumError(null), 5000);
    return () => clearTimeout(timeout);
  }, [albumError]);

  const handleTrackSelect = useCallback((index: number) => {
    if (selectedAlbum && albumData) playSet(startSet(selectedAlbum, albumItems(albumData.playlist), index));
  }, [selectedAlbum, albumData, playSet]);

  const handleCustomPlaylistTrackSelect = useCallback((index: number) => {
    playSet(startSet(CUSTOM_PLAYLIST, customPlaylist, index));
  }, [customPlaylist, playSet]);

  const handlePrevious = useCallback(() => {
    if (playingSet) playSet(step(playingSet, -1));
  }, [playingSet, playSet]);

  // With no song chosen yet, starts the list on screen
  const handleNext = useCallback(() => {
    if (playingSet) playSet(step(playingSet, 1));
    else if (selectedAlbum === CUSTOM_PLAYLIST) handleCustomPlaylistTrackSelect(0);
    else handleTrackSelect(0);
  }, [playingSet, playSet, selectedAlbum, handleCustomPlaylistTrackSelect, handleTrackSelect]);

  const handleRestart = useCallback(() => {
    seekTo(0);
  }, [seekTo]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target as HTMLElement | null)) return;

      switch (event.code) {
        case 'Space':
          event.preventDefault();
          if (currentTrack) {
            if (playerState.isPlaying) {
              pause();
            } else {
              play();
            }
          }
          break;
        case 'ArrowLeft':
          event.preventDefault();
          handlePrevious();
          break;
        case 'ArrowRight':
          event.preventDefault();
          handleNext();
          break;
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [currentTrack, playerState.isPlaying, play, pause, handlePrevious, handleNext]);

  const handleBackToAlbums = useCallback(() => {
    setSelectedAlbum(null);
    setAlbumData(null);
  }, [setSelectedAlbum]);

  // Custom playlist callbacks
  const handleToggleCustomPlaylist = useCallback(() => {
    setCustomPlaylistVisible(prev => !prev);
  }, [setCustomPlaylistVisible]);

  const handleAddToCustomPlaylist = useCallback((track: Track, albumName: string) => {
    // Not crypto.randomUUID(): it is missing on plain http pages
    const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    setCustomPlaylist(prev => [
      ...prev,
      { id, track, sourceAlbum: albumName }
    ]);
    setCustomPlaylistVisible(true);
  }, [setCustomPlaylist, setCustomPlaylistVisible]);

  const handleRemoveFromCustomPlaylist = useCallback((id: string) => {
    setCustomPlaylist(prev => prev.filter(item => item.id !== id));
  }, [setCustomPlaylist]);

  const handleReorderCustomPlaylist = useCallback((activeId: string, overId: string) => {
    setCustomPlaylist(prev => {
      const oldIndex = prev.findIndex(item => item.id === activeId);
      const newIndex = prev.findIndex(item => item.id === overId);
      if (oldIndex === -1 || newIndex === -1) return prev;
      return arrayMove(prev, oldIndex, newIndex);
    });
  }, [setCustomPlaylist]);

  const handleSelectCustomPlaylist = useCallback(() => {
    setSelectedAlbum(CUSTOM_PLAYLIST);
  }, [setSelectedAlbum]);

  // Changes to the custom playlist while playing it
  useEffect(() => {
    setPlayingSet(set => set?.source === CUSTOM_PLAYLIST ? withItems(set, customPlaylist) : set);
  }, [customPlaylist]);

  // Handle waveform time updates and sync with player state
  const handleWaveformTimeUpdate = useCallback((currentTime: number) => {
    setWaveformCurrentTime(currentTime);
  }, []);

  // Get current and upcoming lyrics based on current time
  // Use the most up-to-date time from either player or waveform
  const currentTime = Math.max(playerState.currentTime, waveformCurrentTime);
  const currentLyric = getCurrentLyric(currentTime);
  const upcomingLyrics = getUpcomingLyrics(currentTime, 3);

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-indigo-50 to-purple-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Loading Lyric Prompter...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-red-50 to-pink-50 flex items-center justify-center">
        <div className="text-center">
          <div className="text-red-600 text-xl mb-4">Error</div>
          <p className="text-gray-600">{error}</p>
        </div>
      </div>
    );
  }

  const notice = audioError
    ? { title: 'Audio Error', text: audioError, clear: clearError }
    : albumError ? { title: 'Album Error', text: albumError, clear: () => setAlbumError(null) } : null;

  return (
    <div className="h-screen bg-gradient-to-br from-indigo-50 to-purple-50 flex overflow-hidden">
      {gigAnimDialogOpen && <GigAnimLinkDialog link={gigAnimLink} onClose={closeGigAnimDialog} />}

      {/* Errors that don't stop the show */}
      {notice && (
        <div className="fixed top-4 right-4 bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded z-50 max-w-md">
          <div className="flex">
            <div className="py-1">
              <strong className="font-bold">{notice.title}: </strong>
              <span className="block sm:inline">{notice.text}</span>
            </div>
            <div className="pl-4">
              <button
                onClick={notice.clear}
                className="text-red-700 hover:text-red-900"
              >
                ×
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sidebar - Fixed height */}
      <div className={`${sidebarCollapsed ? 'w-16' : 'w-80'} transition-all duration-300 ease-in-out flex-shrink-0`}>
        <Sidebar
          albums={albums}
          selectedAlbum={selectedAlbum}
          albumData={albumData}
          currentTrack={currentTrack}
          onAlbumSelect={setSelectedAlbum}
          onTrackSelect={handleTrackSelect}
          onBackToAlbums={handleBackToAlbums}
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
          loading={false}
          customPlaylist={customPlaylist}
          customPlaylistVisible={customPlaylistVisible}
          onToggleCustomPlaylist={handleToggleCustomPlaylist}
          onAddToCustomPlaylist={handleAddToCustomPlaylist}
          onRemoveFromCustomPlaylist={handleRemoveFromCustomPlaylist}
          onReorderCustomPlaylist={handleReorderCustomPlaylist}
          onSelectCustomPlaylist={handleSelectCustomPlaylist}
          onCustomPlaylistTrackSelect={handleCustomPlaylistTrackSelect}
          playingItemId={playingSet?.source === CUSTOM_PLAYLIST
            ? (playingSet.removed ? null : playingSet.items[playingSet.index].id)
            : undefined}
        />
      </div>

      {/* Main Content - Fixed height, no scrolling */}
      <div className="flex-1 min-w-0 h-screen overflow-hidden">
        <div className="h-full flex flex-col p-4 gap-4">
          {/* Waveform at the top - Always present */}
          <div className="flex-shrink-0">
            <Waveform
              audioUrl={currentTrack?.url || null}
              lyrics={lyrics}
              currentTrack={currentTrack ? {
                title: currentTrack.title,
                authors: currentTrack.authors
              } : null}
              currentTime={playerState.currentTime}
              duration={playerState.duration}
              isPlaying={playerState.isPlaying}
              wavesurferRef={wavesurferRef}
              regionsPluginRef={regionsPluginRef}
              initializeWaveSurfer={initializeWaveSurfer}
              createLyricRegions={createLyricRegions}
              isWaveSurferReady={isWaveSurferReady}
              onTimeUpdate={handleWaveformTimeUpdate}
            />
          </div>

          {/* Player Controls and Lyrics side by side */}
          <div className="flex-1 min-h-0 flex gap-4">
            {/* Player Controls - Left side */}
            <div className="w-80 flex-shrink-0">
              <PlayerControls
                playerState={playerState}
                currentTrack={currentTrack}
                onPlay={play}
                onPause={pause}
                onStop={stop}
                onRestart={handleRestart}
                onPrevious={handlePrevious}
                onNext={handleNext}
                onVolumeChange={setVolume}
                gigAnimStatus={gigAnimLink.status}
                onGigAnimLink={handleGigAnimLink}
              />
            </div>

            {/* Lyrics Display - Right side, takes remaining space */}
            <div className="flex-1 min-w-0">
              <LyricDisplay
                currentLyric={currentLyric}
                upcomingLyrics={upcomingLyrics}
                loading={lyricsLoading}
                error={lyricsError}
                currentTime={currentTime}
                currentTrack={currentTrack || null}
                nextTrack={playingSet && upcomingTrack(playingSet)}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;
