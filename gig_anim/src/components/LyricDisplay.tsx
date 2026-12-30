import React, { useState, useEffect, useMemo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Lyric, PerformanceData, Track } from '../types';
import { AnimatedElement } from './AnimatedElement';
import { AnimationGuard } from './AnimationGuard';
import { themes } from '../themes';
import { shuffleArray } from '../utils/arrayUtils';
import { API_BASE_URL } from '../api/endpoints';
import { fetchLyrics } from '../api/endpoints';
import { GridAnimation } from './GridAnimation';
import { TeletypeAnimation } from './TeletypeAnimation';
import { CarouselAnimation } from './CarouselAnimation';
import { FallingAnimation } from './FallingAnimation';
import { FadeAnimation } from './FadeAnimation';

import './LyricDisplay.css';
import SpiralAnimation from './SpiralAnimation';
import TypewriterAnimation from './TypewriterAnimation';
import LetterWallAnimation from './LetterWallAnimation';
import WaveAnimation from './WaveAnimation';
import ConstellationAnimation from './ConstellationAnimation';
import TypographyAnimation from './TypographyAnimation';
import ManuscriptAnimation from './ManuscriptAnimation';
import SplitFlapAnimation from './SplitFlapAnimation';
import EchoAnimation from './EchoAnimation';
import WordCloudAnimation from './WordCloudAnimation';
import WarpAnimation from './WarpAnimation';
import NeonAnimation from './NeonAnimation';
import MosaicAnimation from './MosaicAnimation';
import GlitchAnimation from './GlitchAnimation';
import SpotlightAnimation from './SpotlightAnimation';
import BlindsAnimation from './BlindsAnimation';
import FilingsAnimation from './FilingsAnimation';
import ScatterAnimation from './ScatterAnimation';
import LayerAnimation from './LayerAnimation';
import { pictureOf } from '../pictures';
import { ShownTrack, followsSong } from '../hooks/useSongTimeline';

import '../vendor/khoshnus/style.css'


interface LyricDisplayProps {
    performanceData: PerformanceData;
    currentTrack: Track;
}

const MAX_DISPLAYED_ELEMENTS = Math.floor(Math.random() * 11) + 20;

export const LyricDisplay: React.FC<LyricDisplayProps> = ({ performanceData, currentTrack }) => {
    const [lyrics, setLyrics] = useState<Lyric[]>([]);
    const [currentLyricIndex, setCurrentLyricIndex] = useState<number>(0);

    useEffect(() => {
        const load = new AbortController();

        setLyrics([]);
        setCurrentLyricIndex(0); // Reset lyric index when track changes
        fetchLyrics(currentTrack.title, load.signal)
            .then(fetched => {
                if (!load.signal.aborted) setLyrics(shuffleArray(fetched));
            })
            .catch(() => { /* logged; shown without words */ });

        return () => load.abort();
    }, [currentTrack.title]);

    useEffect(() => {
        const interval = setInterval(() => {
            setCurrentLyricIndex((prevIndex) => (prevIndex + 1) % MAX_DISPLAYED_ELEMENTS);
        }, 5000);

        return () => clearInterval(interval);
    }, [lyrics]);

    const currentAlbum = performanceData.albums.find(album => album.id === currentTrack.albumId);
    const currentTheme = themes.find(theme => theme.name === currentTrack.theme) ||
        { name: 'default', backgroundColor: 'black', textColors: 'random' };
    const follow = followsSong(currentTrack);

    const displayedElements = useMemo(() => {
        const allElements = [
            ...(currentAlbum
                ? [{ content: `${API_BASE_URL}/${currentAlbum.coverImage}`, isImage: true, isHighlighted: false }]
                : []),
            { content: performanceData.title },
            { content: currentTrack.title },
            { content: currentAlbum?.title || 'Unknown Album' },
            ...currentTrack.authors.map(author => ({ content: author })),
            ...lyrics
                .slice(0, MAX_DISPLAYED_ELEMENTS)
                .map((lyric, index) => ({ content: lyric.text, isHighlighted: index === currentLyricIndex }))
        ];

        return allElements;
    }, [performanceData, currentTrack, currentAlbum, lyrics, currentLyricIndex]);

    const renderAnimation = () => {
        switch (currentTrack.animationType) {
            case "none":
                return null;
            case "grid":
                return <GridAnimation lyrics={lyrics} theme={currentTheme} follow={follow} />;
            case "teletype":
                return <TeletypeAnimation lyrics={lyrics} theme={currentTheme} album={currentAlbum} />;
            case 'carousel':
                return <CarouselAnimation lyrics={lyrics} theme={currentTheme} album={currentAlbum} />;
            case 'falling':
                return <FallingAnimation lyrics={lyrics} theme={currentTheme} album={currentAlbum} />;
            case 'fade':
                return <FadeAnimation lyrics={lyrics} theme={currentTheme} album={currentAlbum} />;
            case 'manuscript':
                return <ManuscriptAnimation lyrics={lyrics} theme={currentTheme} album={currentAlbum} />;
            case 'spiral':
                return <SpiralAnimation lyrics={lyrics} theme={currentTheme} album={currentAlbum} follow={follow} />;
            case 'typewriter':
                return <TypewriterAnimation lyrics={lyrics} theme={currentTheme} />;
            case 'wall':
                return <LetterWallAnimation lyrics={lyrics} theme={currentTheme} />;
            case 'wave':
                return <WaveAnimation lyrics={lyrics} theme={currentTheme} />;
            case 'constellation':
                return <ConstellationAnimation lyrics={lyrics} theme={currentTheme} />;
            case 'typography':
                return <TypographyAnimation lyrics={lyrics} theme={currentTheme} />;
            case 'splitflap':
                return <SplitFlapAnimation lyrics={lyrics} theme={currentTheme} />;
            case 'echo':
                return <EchoAnimation lyrics={lyrics} theme={currentTheme} />;
            case 'cloud':
                return <WordCloudAnimation lyrics={lyrics} theme={currentTheme} />;
            case 'warp':
                return <WarpAnimation lyrics={lyrics} theme={currentTheme} />;
            case 'neon':
                return <NeonAnimation lyrics={lyrics} theme={currentTheme} />;
            case 'mosaic':
                return <MosaicAnimation lyrics={lyrics} theme={currentTheme} album={currentAlbum} />;
            case 'glitch':
                return <GlitchAnimation lyrics={lyrics} theme={currentTheme} />;
            case 'spotlight':
                return <SpotlightAnimation lyrics={lyrics} theme={currentTheme} follow={follow} />;
            case 'blinds':
                return <BlindsAnimation lyrics={lyrics} theme={currentTheme} follow={follow} />;
            case 'filings':
                return <FilingsAnimation lyrics={lyrics} theme={currentTheme} follow={follow} />;
            case 'scatter':
                return <ScatterAnimation lyrics={lyrics} theme={currentTheme} follow={follow} />;
            case 'layer':
                return <LayerAnimation lyrics={lyrics} theme={currentTheme} follow={follow} picture={pictureOf(currentTrack.picture)} />;
            default:
                return (
                    <>
                        {displayedElements.map((element, index) => (
                            <AnimatedElement
                                key={`${currentTrack.title}-${index}`}
                                content={element.content}
                                isImage={element.isImage}
                                isHighlighted={element.isHighlighted}
                                theme={currentTheme}
                                delay={currentTrack.animationDelay === undefined ? 0 : currentTrack.animationDelay + index * 100}
                            />
                        ))}
                    </>
                );
        }
    };

    return (
        <div className="lyric-display" style={{ backgroundColor: currentTheme.backgroundColor }}>
            <AnimatePresence mode="wait">
                <motion.div
                    key={currentTrack.title} // Use track title as key to force remount on track change
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.5 }}
                >
                    <ShownTrack.Provider value={currentTrack}>
                        <AnimationGuard key={currentTrack.animationType}>{renderAnimation()}</AnimationGuard>
                    </ShownTrack.Provider>
                </motion.div>
            </AnimatePresence>
        </div>
    );
};