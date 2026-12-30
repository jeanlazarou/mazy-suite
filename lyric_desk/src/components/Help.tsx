const KEYS: [string, string][] = [
  ['Space', 'Play or pause'],
  ['Ctrl + Space', 'Play or pause while typing'],
  ['Enter', 'Catch a word at this moment; Enter again keeps it'],
  ['Shift + Enter', 'In the catch field: keep it as a loose scrap'],
  ['R', 'Record; again, or Space, to stop'],
  ['V', 'Kept takes heard or not'],
  ['E', 'Effects on the takes heard or not'],
  ['L', 'Loop on or off'],
  ['C', 'Click on or off'],
  ['← →', 'Previous or next bar'],
  ['↑ ↓', 'Previous or next part'],
  ['Ctrl + Z', 'Undo; with Shift, redo'],
  ['Ctrl + S', 'Save the song as a file'],
]
const LINE_KEYS: [string, string][] = [
  ['Enter', 'New line below'],
  ['↑ ↓', 'Line above or below'],
  ['Alt + ↑ ↓', 'Move the line'],
  ['Ctrl + Enter', 'The line starts at the moment being heard; then on to the next, if it has no time'],
  ['Alt + Enter', 'Keep the line and write another version'],
  ['Backspace', 'On an empty line: remove it'],
  ['Esc', 'Stop typing'],
]

const List = ({ keys }: { keys: [string, string][] }) => (
  <dl>
    {keys.map(([key, what]) => (
      <div key={key}>
        <dt>
          <kbd>{key}</kbd>
        </dt>
        <dd>{what}</dd>
      </div>
    ))}
  </dl>
)

export const Help = ({ onClose }: { onClose: () => void }) => (
  <div className="veil" onClick={onClose}>
    <section className="help" role="dialog" aria-label="Keyboard shortcuts" onClick={(e) => e.stopPropagation()}>
      <header>
        <h2>Keys</h2>
        <button className="plain" onClick={onClose}>
          Close
        </button>
      </header>
      <List keys={KEYS} />
      <h3>In a line</h3>
      <List keys={LINE_KEYS} />
      <h3>On the waveform</h3>
      <p>Drag to loop a stretch; it follows the beats, unless you hold Alt. Click to go to a moment.</p>
      <h3>On a take</h3>
      <p>Drag to keep only that stretch. Shift+drag to silence one; More puts it back. Click to listen from there.</p>
      <p>The arrows move an effects slider after a click on it.</p>
      <p>On a Mac, ⌘ works for Ctrl, except with Space.</p>
    </section>
  </div>
)
