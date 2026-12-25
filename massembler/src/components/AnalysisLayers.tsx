import VisibilityIcon from '@mui/icons-material/Visibility';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import type { AnalysisState } from '../utils/analyseFile';
import { LAYERS, LayerInfo, regionColor } from '../utils/analysisLayers';
import type { AnalysisRegion, AudioAnalysis, LayerId } from '../utils/audioAnalysis';
import type { Selection } from '../utils/clipSelection';

/** Beats closer together than this, in pixels, would only blur. */
const MIN_BEAT_SPACING_PX = 5;

interface LayersPanelProps {
  shown: LayerId[];
  onToggle: (id: LayerId) => void;
  state: AnalysisState;
}

/** The list of analysis layers, each with an eye to show or hide its lane. */
export function LayersPanel({ shown, onToggle, state }: LayersPanelProps) {
  const running = shown.length > 0 && !state.analysis && !state.failed;
  return (
    <div className="w-56 shrink-0 border border-gray-700 rounded bg-gray-900/60" aria-label="Layers">
      <div className="px-3 py-2 border-b border-gray-700 flex justify-between items-baseline">
        <h3 className="text-sm font-semibold">Layers</h3>
        <span className={`text-xs ${state.failed ? 'text-red-400' : 'text-gray-400'}`} role="status">
          {state.failed ? 'Analysis failed' : running ? `Listening… ${Math.round(state.progress * 100)}%` : ''}
        </span>
      </div>
      {LAYERS.map((layer) => {
        const on = shown.includes(layer.id);
        const Eye = on ? VisibilityIcon : VisibilityOffIcon;
        return (
          <button
            key={layer.id}
            type="button"
            aria-pressed={on}
            // Focus stays on the waveform, so Space goes on playing.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onToggle(layer.id)}
            className="w-full px-3 py-1.5 flex items-start gap-2 text-left hover:bg-gray-800"
            title={on ? `Hide ${layer.name}` : `Show ${layer.name}`}
          >
            <Eye sx={{ fontSize: 16 }} className={`mt-0.5 ${on ? 'text-gray-200' : 'text-gray-600'}`} />
            <span className="w-2.5 h-2.5 mt-1 rounded-sm shrink-0" style={{ background: layer.color, opacity: on ? 1 : 0.35 }} />
            <span className="min-w-0">
              <span className={`block text-sm leading-tight ${on ? '' : 'text-gray-400'}`}>{layer.name}</span>
              <span className="block text-[11px] leading-tight text-gray-500">{layer.description}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

interface LayerLanesProps {
  shown: LayerId[];
  analysis: AudioAnalysis | null;
  view: Selection;
  /** Width of a lane in pixels. */
  width: number;
  /** Left out when the region cannot change: lanes are then only for reading. */
  onPick?: (region: AnalysisRegion, extend: boolean) => void;
  onHover: (region: AnalysisRegion | null) => void;
}

/** One strip per shown layer, on the waveform's own time axis. */
export function LayerLanes({ shown, analysis, view, width, onPick, onHover }: LayerLanesProps) {
  return (
    <div onMouseLeave={() => onHover(null)}>
      {LAYERS.filter((layer) => shown.includes(layer.id)).map((layer) => (
        <Lane key={layer.id} layer={layer} analysis={analysis} view={view} width={width} onPick={onPick} onHover={onHover} />
      ))}
    </div>
  );
}

function Lane({ layer, analysis, view, width, onPick, onHover }: Omit<LayerLanesProps, 'shown'> & { layer: LayerInfo }) {
  const span = view.end - view.start;
  const percentOf = (time: number) => ((time - view.start) / span) * 100;
  const regions = analysis?.layers[layer.id] ?? [];
  const visible = regions.filter((r) => r.end > view.start && r.start < view.end);

  const beats = layer.id === 'tempo' && analysis ? analysis.beats.filter((b) => b >= view.start && b <= view.end) : [];
  const beatsFit = beats.length > 0 && width / beats.length >= MIN_BEAT_SPACING_PX;

  return (
    <div className="mt-1">
      <div className="text-[10px] leading-3 text-gray-400">{layer.name}</div>
      <div className="relative h-[18px] overflow-hidden rounded-sm bg-gray-900">
        {visible.map((region) => {
          // Cut to the view, so the label of a region starting before it still shows.
          const left = Math.max(0, percentOf(region.start));
          const right = Math.min(100, percentOf(region.end));
          return (
            <button
              key={region.start}
              type="button"
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => onHover(region)}
              onClick={(e) => onPick?.(region, e.shiftKey)}
              className={`absolute top-0 bottom-0 px-1 text-left text-[10px] leading-[18px] text-white truncate border-r border-gray-900 hover:brightness-150 ${
                onPick ? 'cursor-pointer' : 'cursor-default'
              }`}
              style={{ left: `${left}%`, width: `${right - left}%`, background: regionColor(layer, region) }}
              title={`${region.label} · ${region.start.toFixed(2)}s - ${region.end.toFixed(2)}s${
                region.detail ? ` · ${region.detail}` : ''
              }`}
            >
              {region.label}
            </button>
          );
        })}
        {beatsFit &&
          beats.map((beat) => (
            <span
              key={beat}
              className="absolute bottom-0 h-1 w-px bg-white/70 pointer-events-none"
              style={{ left: `${percentOf(beat)}%` }}
            />
          ))}
        {analysis && regions.length === 0 && (
          <span className="px-1 text-[10px] leading-[18px] text-gray-500">{layer.empty}</span>
        )}
      </div>
    </div>
  );
}
