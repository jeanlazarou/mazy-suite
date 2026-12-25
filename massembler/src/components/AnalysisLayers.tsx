import { useState } from 'react';
import VisibilityIcon from '@mui/icons-material/Visibility';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import type { AnalysisState } from '../utils/analyseFile';
import { AnyLayerId, LayerInfo, isServerLayer, regionColor } from '../utils/analysisLayers';
import { DEFAULT_SERVER_URL, normaliseServerUrl } from '../utils/analysisServer';
import type { AnalysisRegion } from '../utils/audioAnalysis';
import type { Selection } from '../utils/clipSelection';
import type { LaneData } from '../utils/laneData';
import type { ServerConnection } from '../utils/useAnalysisServer';

/** Beats closer together than this, in pixels, would only blur. */
const MIN_BEAT_SPACING_PX = 5;

interface LayersPanelProps {
  layers: LayerInfo[];
  shown: AnyLayerId[];
  onToggle: (id: AnyLayerId) => void;
  state: AnalysisState;
  server: ServerConnection;
}

/** The list of analysis layers, each with an eye to show or hide its lane. */
export function LayersPanel({ layers, shown, onToggle, state, server }: LayersPanelProps) {
  const running = !state.analysis && !state.failed && shown.some((id) => !isServerLayer(id));
  return (
    <div className="w-56 shrink-0 border border-gray-700 rounded bg-gray-900/60" aria-label="Layers">
      <div className="px-3 py-2 border-b border-gray-700 flex justify-between items-baseline">
        <h3 className="text-sm font-semibold">Layers</h3>
        <span className={`text-xs ${state.failed ? 'text-red-400' : 'text-gray-400'}`} role="status">
          {state.failed ? 'Analysis failed' : running ? `Listening… ${Math.round(state.progress * 100)}%` : ''}
        </span>
      </div>
      {layers.map((layer) => {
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
            <Eye sx={{ fontSize: 16 }} className={`${on ? 'text-gray-200' : 'text-gray-600'}`} />
            <span className="w-2.5 h-2.5 mt-[3px] rounded-sm shrink-0" style={{ background: layer.color, opacity: on ? 1 : 0.35 }} />
            <span className="min-w-0">
              <span className={`block text-sm leading-4 ${on ? '' : 'text-gray-400'}`}>{layer.name}</span>
              {layer.description && (
                <span className="block text-[11px] leading-tight text-gray-500">{layer.description}</span>
              )}
            </span>
          </button>
        );
      })}
      <ServerSetting server={server} />
    </div>
  );
}

/** Where the address of the optional server is given, changed or taken away. */
function ServerSetting({ server }: { server: ServerConnection }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);

  if (draft !== null) {
    return (
      <form
        className="px-3 py-2 border-t border-gray-700"
        onSubmit={(e) => {
          e.preventDefault();
          const url = draft.trim() ? normaliseServerUrl(draft) : '';
          if (url === null) {
            setInvalid(true);
            return;
          }
          server.connect(url);
          setDraft(null);
        }}
      >
        <label className="block text-[11px] text-gray-400 mb-1" htmlFor="analysis-server">
          Address of massembler_server
        </label>
        <input
          id="analysis-server"
          type="text"
          autoFocus
          spellCheck={false}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setInvalid(false);
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return;
            // Only out of this field, not out of the editor.
            e.stopPropagation();
            setDraft(null);
          }}
          className="w-full bg-gray-900 border border-gray-700 rounded px-2 py-1 text-xs"
        />
        {invalid && <p className="mt-1 text-[11px] text-red-400">This is not an address</p>}
        <div className="mt-1.5 flex justify-end gap-3 text-xs">
          {server.url && (
            <button
              type="button"
              className="mr-auto text-gray-400 hover:text-white"
              onClick={() => {
                server.connect('');
                setDraft(null);
              }}
            >
              Remove
            </button>
          )}
          <button type="button" className="text-gray-400 hover:text-white" onClick={() => setDraft(null)}>
            Cancel
          </button>
          <button type="submit" className="text-blue-400 hover:text-blue-300">
            Connect
          </button>
        </div>
      </form>
    );
  }

  const edit = () => {
    setInvalid(false);
    setDraft(server.url || DEFAULT_SERVER_URL);
  };
  if (!server.url) {
    return (
      <button
        type="button"
        onClick={edit}
        className="w-full px-3 py-1.5 border-t border-gray-700 text-left text-[11px] text-gray-400 hover:text-white"
        title="With massembler_server running, layers for vocals, drums, bass and other instruments"
      >
        Vocals, drums…: set a server
      </button>
    );
  }
  return (
    <div className="px-3 py-1.5 border-t border-gray-700 text-[11px]">
      <div className="flex justify-between gap-2">
        <span className={server.problem ? 'text-yellow-400' : 'text-gray-400'} title={server.url}>
          {server.connected ? 'Server connected' : server.problem ? 'Server not usable' : 'Connecting…'}
        </span>
        <span className="flex gap-2">
          {server.problem && (
            <button type="button" className="text-blue-400 hover:text-blue-300" onClick={() => server.connect(server.url)}>
              Retry
            </button>
          )}
          <button type="button" className="text-gray-400 hover:text-white" onClick={edit}>
            Change
          </button>
        </span>
      </div>
      {server.problem && <p className="mt-0.5 text-gray-400 break-words">{server.problem}</p>}
    </div>
  );
}

interface LayerLanesProps {
  /** The layers switched on, in order. */
  layers: LayerInfo[];
  data: LaneData;
  /** What to say in the server's lanes until they have something to show. */
  serverNote: string;
  view: Selection;
  /** Width of a lane in pixels. */
  width: number;
  /** Left out when the region cannot change: lanes are then only for reading. */
  onPick?: (region: AnalysisRegion, extend: boolean) => void;
  onHover: (region: AnalysisRegion | null) => void;
}

/** One strip per shown layer, on the waveform's own time axis. */
export function LayerLanes({ layers, onHover, ...lane }: LayerLanesProps) {
  return (
    <div onMouseLeave={() => onHover(null)}>
      {layers.map((layer) => (
        <Lane key={layer.id} layer={layer} onHover={onHover} {...lane} />
      ))}
    </div>
  );
}

function Lane({
  layer,
  data,
  serverNote,
  view,
  width,
  onPick,
  onHover,
}: Omit<LayerLanesProps, 'layers'> & { layer: LayerInfo }) {
  const span = view.end - view.start;
  const percentOf = (time: number) => ((time - view.start) / span) * 100;
  const found = data.regions[layer.id];
  const regions = found ?? [];
  const note = found ? (found.length === 0 ? layer.empty : '') : isServerLayer(layer.id) ? serverNote : '';
  const visible = regions.filter((r) => r.end > view.start && r.start < view.end);

  const inView = (times: number[]) =>
    layer.id === 'tempo' ? times.filter((time) => time >= view.start && time <= view.end) : [];
  const fit = (times: number[]) => (width / Math.max(1, times.length) >= MIN_BEAT_SPACING_PX ? times : []);
  const beats = fit(inView(data.beats));
  const downbeats = fit(inView(data.downbeats));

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
        {beats.map((beat) => (
          <span
            key={beat}
            className="absolute bottom-0 h-1 w-px bg-white/70 pointer-events-none"
            style={{ left: `${percentOf(beat)}%` }}
          />
        ))}
        {/* The first beat of a bar stands taller */}
        {downbeats.map((beat) => (
          <span
            key={`bar ${beat}`}
            className="absolute bottom-0 h-2 w-px bg-white pointer-events-none"
            style={{ left: `${percentOf(beat)}%` }}
          />
        ))}
        {note && <span className="px-1 text-[10px] leading-[18px] text-gray-400">{note}</span>}
      </div>
    </div>
  );
}
