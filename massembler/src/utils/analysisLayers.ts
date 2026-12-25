import type { AnalysisRegion, LayerId } from './audioAnalysis';
import type { StemId } from './stemLayers';

/** Every layer there is: the browser's own, and those that need the server. */
export type AnyLayerId = LayerId | StemId;

export interface LayerInfo {
  id: AnyLayerId;
  name: string;
  /** Left out where the name says it all. */
  description?: string;
  /** Said in the lane when the analysis found nothing to show. */
  empty: string;
  color: string;
}

/** The layers that need the server, listed only once its address is set. */
export const SERVER_LAYERS: LayerInfo[] = [
  { id: 'vocals', name: 'Vocals', empty: 'No vocals', color: '#e879f9' },
  { id: 'drums', name: 'Drums', empty: 'No drums', color: '#f87171' },
  { id: 'bass', name: 'Bass', empty: 'No bass', color: '#818cf8' },
  { id: 'other', name: 'Other instruments', empty: 'No other instruments', color: '#a3e635' },
];

export const isServerLayer = (id: AnyLayerId) => SERVER_LAYERS.some((layer) => layer.id === id);

/** The browser's own layers, in the order the panel lists them and the lanes stack. */
export const LAYERS: LayerInfo[] = [
  {
    id: 'sections',
    name: 'Sections',
    description: 'Alike parts share a letter',
    empty: 'Too short to split into parts',
    color: '#94a3b8',
  },
  {
    id: 'loudness',
    name: 'Loudness',
    description: 'Silent, quiet or loud',
    empty: 'Nothing to hear',
    color: '#38bdf8',
  },
  {
    id: 'tempo',
    name: 'Tempo',
    description: 'Speed; zoom in for the beats',
    empty: 'No steady beat',
    color: '#f472b6',
  },
  {
    id: 'activity',
    name: 'Busy / sparse',
    description: 'How many notes or hits',
    empty: 'No separate notes',
    color: '#fb923c',
  },
  {
    id: 'texture',
    name: 'Percussive / tonal',
    description: 'Mostly hits or held notes',
    empty: 'Nothing to hear',
    color: '#a78bfa',
  },
  {
    id: 'brightness',
    name: 'Dark / bright',
    description: 'Tone, next to the rest',
    empty: 'Nothing to hear',
    color: '#facc15',
  },
  {
    id: 'key',
    name: 'Key',
    description: 'A guess: trust your ears',
    empty: 'No clear key',
    color: '#2dd4bf',
  },
];

const SECTION_COLORS = ['#60a5fa', '#f87171', '#fbbf24', '#c084fc', '#2dd4bf', '#fb923c', '#f472b6', '#a3e635'];

/** A region's fill: its layer's colour, stronger with its level; sections by letter. */
export function regionColor(layer: LayerInfo, region: AnalysisRegion) {
  const color = region.group === undefined ? layer.color : SECTION_COLORS[region.group % SECTION_COLORS.length];
  const alpha = Math.round((0.15 + 0.4 * region.level) * 255);
  return `${color}${alpha.toString(16).padStart(2, '0')}`;
}

const SHOWN_KEY = 'massembler.analysisLayers';
const SHOWN_AT_FIRST: AnyLayerId[] = ['sections', 'loudness'];

/** The layers switched on in this browser, a couple of them on a first visit. */
export function loadShownLayers(): AnyLayerId[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(SHOWN_KEY) ?? 'null');
    if (!Array.isArray(saved)) return SHOWN_AT_FIRST;
    return [...LAYERS, ...SERVER_LAYERS].map((layer) => layer.id).filter((id) => saved.includes(id));
  } catch {
    return SHOWN_AT_FIRST;
  }
}

export function saveShownLayers(ids: AnyLayerId[]) {
  try {
    localStorage.setItem(SHOWN_KEY, JSON.stringify(ids));
  } catch {
    // storage unavailable: the choice lasts as long as the editor is open
  }
}
