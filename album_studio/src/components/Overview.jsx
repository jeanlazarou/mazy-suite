import { useRef, useState } from 'react';

import { DESCRIPTION_THEMES, familyOf } from '../player.js';
import { PreviewFrame } from './PreviewFrame.jsx';
import { DownloadTag } from './Trail.jsx';

const THUMB_WIDTH = 176;
const THUMB_HEIGHT = 110;

// a few at a time: every one of them is a whole player
const AT_ONCE = 3;

function Thumb({ theme, list, playerUrl, view, active, slots, inFile, note, downloaded, pending, onPick, onDone }) {
  const done = useRef(false);

  const finish = () => {
    if (done.current) return;
    done.current = true;
    onDone();
  };

  const classes = ['thumb', slots.a ? 'in-a' : '', slots.b ? 'in-b' : ''].filter(Boolean).join(' ');

  return (
    <div
      className={classes}
      role="button"
      tabIndex={0}
      title={`${theme}: click to show it in A, shift-click for B${note ? `\n\n${note}` : ''}`}
      onClick={(event) => onPick(event.shiftKey ? 'b' : 'a', theme)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') onPick(event.shiftKey ? 'b' : 'a', theme);
      }}
    >
      <div className="thumb-frame" style={{ width: THUMB_WIDTH, height: THUMB_HEIGHT }}>
        {active ? (
          <PreviewFrame
            playerUrl={playerUrl}
            list={list}
            view={{ ...view, theme, mobile: false }}
            width={THUMB_WIDTH}
            height={THUMB_HEIGHT}
            interactive={false}
            onLoad={finish}
            onSilent={finish}
            title={`${theme} preview`}
          />
        ) : null}
      </div>
      <div className="thumb-label">
        <span className="thumb-name">{theme}</span>
        {inFile ? <span className="tag tag-file" title="the theme the description file uses">file</span> : null}
        {downloaded ? <DownloadTag at={downloaded} pending={pending} /> : null}
        {note ? <span className="tag" title={note}>✎</span> : null}
        <span className="thumb-slots">
          {slots.a ? <span className="slot-mark slot-a">A</span> : null}
          {slots.b ? <span className="slot-mark slot-b">B</span> : null}
          {!slots.b ? (
            <button
              className="to-b"
              title="show it in B"
              onClick={(event) => {
                event.stopPropagation();
                onPick('b', theme);
              }}
            >
              B
            </button>
          ) : null}
        </span>
      </div>
    </div>
  );
}

// Every theme at once, drawn small with slot A's switches. Give it a `key`
// that changes with the album, so the frames are loaded again from the start.
export function Overview({ list, playerUrl, view, a, b, fileTheme, pending, record, onPick }) {
  const [finished, setFinished] = useState(0);

  let family = null;

  return (
    <div className="overview">
      {DESCRIPTION_THEMES.map((theme, index) => {
        const themeFamily = familyOf(theme);
        const startsFamily = themeFamily && themeFamily !== family;

        family = themeFamily;

        return (
          <div key={theme} className={`overview-item${startsFamily ? ' starts-family' : ''}`}>
            {startsFamily ? <span className="family-label">{themeFamily}</span> : null}
            <Thumb
              theme={theme}
              list={list}
              playerUrl={playerUrl}
              view={view}
              active={index < finished + AT_ONCE}
              slots={{ a: a?.theme === theme, b: b?.theme === theme }}
              inFile={fileTheme === theme}
              note={record.notes[theme]}
              downloaded={record.downloaded[theme]}
              pending={pending?.theme === theme}
              onPick={onPick}
              onDone={() => setFinished((n) => n + 1)}
            />
          </div>
        );
      })}
    </div>
  );
}
