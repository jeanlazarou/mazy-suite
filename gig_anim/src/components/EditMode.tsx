import React, { useState, useEffect, useRef } from 'react';
import {
    Box,
    Button,
    Select,
    MenuItem,
    TextField,
    FormControl,
    InputLabel,
    Typography,
    Dialog,
    SelectChangeEvent,
    Divider,
    FormControlLabel,
    Switch
} from '@mui/material';
import { LyricDisplay } from './LyricDisplay';
import { PerformanceData, Track, Album, AnimationType } from '../types';
import { savePerformanceData, fetchAlbums, API_BASE_URL } from '../api/endpoints';
import { defaultTheme, themes } from '../themes';
import { AlbumSelectionDialog } from './AlbumSelectionDialog';
import { PrompterLink } from './PrompterLink';
import { useExternalCommands } from '../context/ExternalCommandsContext';
import { usePlayback } from '../context/PlaybackContext';
import { readPerformance } from '../utils/performance';
import { pictureOf, pictures } from '../pictures';
import { CAN_FOLLOW_SONG, followsSong } from '../hooks/useSongTimeline';

import './EditMode.css';

interface EditModeProps {
    performanceData: PerformanceData;
    performanceFile: string;
    // With the file's name when it's another performance
    onChange: (data: PerformanceData, file?: string) => void;
}

export const EditMode: React.FC<EditModeProps> = ({
    performanceData,
    performanceFile,
    onChange
}) => {
    const previewRef = useRef<HTMLDivElement>(null);
    const [openError, setOpenError] = useState<string | null>(null);
    const [albums, setAlbums] = useState<Album[]>([]);
    const [isAlbumDialogOpen, setIsAlbumDialogOpen] = useState<boolean>(false);
    const { setEnabled } = useExternalCommands();
    const { isPlaying, currentTrackIndex, setCurrentTrackIndex } = usePlayback();

    useEffect(() => {
        fetchAlbums().then(setAlbums).catch(() => { /* logged; there's still the performance to edit */ });
    }, []);

    // The prompter's commands are followed in the fullscreen preview only,
    // however it is left
    useEffect(() => {
        const followInFullscreen = () => {
            setEnabled(document.fullscreenElement !== null && document.fullscreenElement === previewRef.current);
        };
        document.addEventListener('fullscreenchange', followInFullscreen);
        return () => document.removeEventListener('fullscreenchange', followInFullscreen);
    }, [setEnabled]);

    const changeCurrentTrack = (changes: Partial<Track>) => {
        onChange({
            ...performanceData,
            tracks: performanceData.tracks.map((track, index) =>
                index === currentTrackIndex ? { ...track, ...changes } : track)
        });
    };

    const handleTrackChange = (event: SelectChangeEvent<number | ''>): void => {
        if (event.target.value || event.target.value === 0) {
            setCurrentTrackIndex(event.target.value as number);
        }
    };

    const handleThemeChange = (event: SelectChangeEvent<string>): void => {
        changeCurrentTrack({ theme: event.target.value });
    };

    const handleDelayChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        changeCurrentTrack({ animationDelay: parseInt(event.target.value) || 0 });
    };

    const handleAnimationTypeChange = (event: SelectChangeEvent<AnimationType>) => {
        changeCurrentTrack({ animationType: event.target.value as AnimationType });
    };

    const handlePictureChange = (event: SelectChangeEvent<string>) => {
        changeCurrentTrack({ picture: event.target.value });
    };

    const handleFollowSongChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        changeCurrentTrack({ followSong: event.target.checked });
    };

    const handleFullscreen = () => {
        previewRef.current?.requestFullscreen().catch(error => console.error('No fullscreen:', error));
    };

    const handleSave = () => {
        savePerformanceData(performanceFile, performanceData);
    };

    const handleTracksSelected = (selectedTracks: Track[], selectedAlbums: Album[]) => {
        onChange({
            ...performanceData,
            tracks: selectedTracks.map(track => ({
                ...track,
                theme: track.theme || 'default',
                animationDelay: track.animationDelay || 0
            })),
            albums: selectedAlbums,
        });
        setIsAlbumDialogOpen(false);
    };

    const handleNewProject = () => {
        setOpenError(null);
        onChange({
            title: 'New Project',
            date: new Date().toISOString().split('T')[0],
            albums: [],
            tracks: [],
            themes: []
        }, 'new_performance.json');
    };

    const handleOpenProject = () => {
        const fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.accept = '.json';
        fileInput.onchange = async () => {
            const file = fileInput.files?.[0];
            if (!file) return;
            try {
                onChange(readPerformance(JSON.parse(await file.text())), file.name);
                setOpenError(null);
            } catch (error) {
                console.error('Error opening project:', error);
                setOpenError(`${file.name} isn't a performance file`);
            }
        };
        fileInput.click();
    };

    const currentTrack = performanceData.tracks[currentTrackIndex];

    return (
        <div className="edit-mode">
            <div className="preview-panel" ref={previewRef}>
                {isPlaying && currentTrack && <LyricDisplay
                    performanceData={performanceData}
                    currentTrack={currentTrack}
                />}
            </div>
            <div className="properties-panel">
                <Typography variant="h6" gutterBottom color="black">Properties</Typography>
                <FormControl fullWidth margin="normal">
                    <InputLabel id="theme-select-label">Track</InputLabel>
                    <Select
                        label="Track"
                        id="track-select"
                        value={currentTrack ? currentTrackIndex : ''}
                        onChange={handleTrackChange}
                    >
                        {performanceData.tracks.map((track, index) => (
                            <MenuItem key={track.id} value={index}>
                                <Box display="flex" alignItems="center">
                                    <img
                                        src={`${API_BASE_URL}/${albums.find(a => a.id === track.albumId)?.coverImage}`}
                                        alt={track.albumId}
                                        style={{ width: 30, height: 30, marginRight: 10 }}
                                    />
                                    {track.title}
                                </Box>
                            </MenuItem>
                        ))}
                    </Select>
                </FormControl>
                <FormControl fullWidth margin="normal">
                    <InputLabel id="theme-select-label">Theme</InputLabel>
                    <Select<string>
                        label="Theme"
                        id="theme-select"
                        value={currentTrack && currentTrack.theme ? currentTrack.theme : defaultTheme.name}
                        onChange={handleThemeChange}
                    >
                        {themes.map(theme => (
                            <MenuItem key={theme.name} value={theme.name}>{theme.name}</MenuItem>
                        ))}
                    </Select>
                </FormControl>
                <FormControl fullWidth margin="normal">
                    <InputLabel id="animation-type-select-label">Animation Type</InputLabel>
                    <Select<AnimationType>
                        label="Animation Type"
                        id="animation-type-select"
                        value={currentTrack && currentTrack.animationType ? currentTrack.animationType : "default"}
                        onChange={handleAnimationTypeChange}
                    >
                        <MenuItem value="blinds">Blinds</MenuItem>
                        <MenuItem value="carousel">Carousel</MenuItem>
                        <MenuItem value="constellation">Constellation</MenuItem>
                        <MenuItem value="mosaic">Cover mosaic</MenuItem>
                        <MenuItem value="default">Default</MenuItem>
                        <MenuItem value="echo">Echo</MenuItem>
                        <MenuItem value="fade">Fade</MenuItem>
                        <MenuItem value="falling">Falling</MenuItem>
                        <MenuItem value="filings">Filings</MenuItem>
                        <MenuItem value="glitch">Glitch</MenuItem>
                        <MenuItem value="manuscript">Manuscript</MenuItem>
                        <MenuItem value="neon">Neon</MenuItem>
                        <MenuItem value="none">None</MenuItem>
                        <MenuItem value="grid">Grid</MenuItem>
                        <MenuItem value="layer">Layer picture</MenuItem>
                        <MenuItem value="scatter">Scatter</MenuItem>
                        <MenuItem value="spiral">Spiral</MenuItem>
                        <MenuItem value="splitflap">Split-flap board</MenuItem>
                        <MenuItem value="spotlight">Spotlight</MenuItem>
                        <MenuItem value="teletype">Teletype</MenuItem>
                        <MenuItem value="typewriter">Typewriter</MenuItem>
                        <MenuItem value="typography">Typography</MenuItem>
                        <MenuItem value="wall">Wall</MenuItem>
                        <MenuItem value="warp">Warp</MenuItem>
                        <MenuItem value="wave">Wave</MenuItem>
                        <MenuItem value="cloud">Word cloud</MenuItem>
                    </Select>
                </FormControl>
                {currentTrack?.animationType === 'layer' && (
                    <FormControl fullWidth margin="normal">
                        <InputLabel id="picture-select-label">Picture</InputLabel>
                        <Select<string>
                            label="Picture"
                            labelId="picture-select-label"
                            id="picture-select"
                            value={pictureOf(currentTrack.picture)}
                            onChange={handlePictureChange}
                        >
                            {Object.keys(pictures).map(name => (
                                <MenuItem key={name} value={name}>{name}</MenuItem>
                            ))}
                        </Select>
                    </FormControl>
                )}
                {currentTrack && CAN_FOLLOW_SONG.includes(currentTrack.animationType) && (
                    <FormControlLabel
                        sx={{ color: 'black' }}
                        label="Follow the song"
                        control={<Switch checked={followsSong(currentTrack)} onChange={handleFollowSongChange} />}
                    />
                )}
                <TextField
                    fullWidth
                    margin="normal"
                    label="Delay (ms)"
                    type="number"
                    value={currentTrack && currentTrack.animationDelay ? currentTrack.animationDelay : 0}
                    onChange={handleDelayChange}
                />
                <Box mb={2}>
                    <Button variant="outlined" color="secondary" onClick={() => setIsAlbumDialogOpen(true)} fullWidth>
                        Select Albums and Tracks
                    </Button>
                </Box>
                <Box mb={2}>
                    <Button variant="contained" color="primary" onClick={handleNewProject} fullWidth>
                        New Project
                    </Button>
                </Box>
                <Box mb={2}>
                    <Button variant="contained" color="primary" onClick={handleOpenProject} fullWidth>
                        Open Project
                    </Button>
                    {openError && <Typography variant="body2" color="error">{openError}</Typography>}
                </Box>
                <Box mt={2}>
                    <Button variant="contained" color="primary" onClick={handleSave} fullWidth>
                        Save to File
                    </Button>
                </Box>
                <Divider variant="middle" component="li" />
                <Box mt={2}>
                    <Button variant="contained" color="success" onClick={handleFullscreen} fullWidth>
                        Fullscreen
                    </Button>
                </Box>
                <Divider variant="middle" component="li" />
                <PrompterLink />
            </div>
            <Dialog
                open={isAlbumDialogOpen}
                onClose={() => setIsAlbumDialogOpen(false)}
                fullWidth
                maxWidth="md"
            >
                <AlbumSelectionDialog
                    albums={albums}
                    initialTracks={performanceData ? performanceData.tracks : []}
                    onTracksSelected={handleTracksSelected}
                    onClose={() => setIsAlbumDialogOpen(false)}
                />
            </Dialog>
        </div>
    );
};