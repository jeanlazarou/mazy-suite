import { useEffect, useRef, useState } from 'react'
import { goToLine } from '../actions.ts'
import { entryOf, entryProblems } from '../export/entry.ts'
import { draftOf, srtName, type SungLine } from '../export/srt.ts'
import type { Song } from '../model/types.ts'
import { download } from '../storage/songFile.ts'
import { amend, edit, rememberAuthors, rememberedAuthors, useStore } from '../store.ts'

/** Copies without the clipboard API too, which browsers only offer on https pages. */
async function copy(field: HTMLTextAreaElement): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(field.value)
    return true
  } catch {
    field.select()
    return document.execCommand('copy')
  }
}

const FIELDS: { key: 'title' | 'date' | 'authors' | 'link' | 'original'; label: string; hint?: string }[] = [
  { key: 'title', label: 'Title' },
  { key: 'date', label: 'Date' },
  { key: 'authors', label: 'Authors', hint: 'With commas between them' },
  { key: 'link', label: 'Link', hint: 'Where the instrumental comes from, if it has a page' },
  { key: 'original', label: 'Original title', hint: 'The one its composer gave it' },
]

function Entry({ song }: { song: Song }) {
  const text = useRef<HTMLTextAreaElement>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const entry = entryOf(song)
  const problems = entryProblems(song)
  useEffect(() => {
    const authors = rememberedAuthors()
    if (authors) amend((now) => (now.authors.trim() ? now : { ...now, authors }))
  }, [])

  return (
    <>
      <div className="fields">
        {FIELDS.map(({ key, label, hint }) => (
          <label key={key}>
            <span>{label}</span>
            <input
              type={key === 'date' ? 'date' : 'text'}
              value={song[key]}
              placeholder={hint}
              onChange={(e) => {
                const { value } = e.target
                edit((now) => ({ ...now, [key]: value }), key)
                if (key === 'authors') rememberAuthors(value)
              }}
            />
          </label>
        ))}
      </div>
      <textarea className="export-text" readOnly ref={text} value={entry} aria-label="The entry" />
      {problems.length > 0 && (
        <ul className="problem">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      )}
      <footer>
        <button className="primary" onClick={async () => setCopied((await copy(text.current!)) ? entry : null)}>
          Copy
        </button>
        <span className="hint" role="status">
          {copied === entry ? 'Copied. Paste it under its album in lyrics.md.' : 'Repeated words are there once.'}
        </span>
      </footer>
    </>
  )
}

function Lines({ lines, children }: { lines: SungLine[]; children: string }) {
  if (!lines.length) return null
  return (
    <div>
      <p className="problem">{children}</p>
      <ul className="export-lines">
        {lines.map((line) => (
          <li key={line.sectionId + line.lineId}>
            <button className="plain" onClick={() => goToLine(line.sectionId, line.lineId)}>
              {line.text}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Draft({ song }: { song: Song }) {
  const corrections = useStore((s) => s.corrections)
  const { srt, count, untimed, together } = draftOf(song, corrections)
  const name = srtName(song.title)
  return (
    <>
      <p>
        Every line at its moment, each time it is sung. Where a line ends is a guess from its syllables: finish it in the
        Player Editor.
      </p>
      <Lines lines={untimed}>{untimed.length === 1 ? 'This line has no time and is left out:' : `These ${untimed.length} lines have no time and are left out:`}</Lines>
      <Lines lines={together}>These lines start together with the one before them, and are put just after it:</Lines>
      <textarea className="export-text" readOnly value={srt || 'No line has a time yet. While the song plays, press Ctrl+Enter in a line as it should start.'} aria-label="The SRT" />
      <footer>
        <button className="primary" disabled={!count} onClick={() => download(new Blob([srt], { type: 'text/plain' }), name)}>
          Save {name}
        </button>
        <span className="hint">{count === 1 ? '1 line' : `${count} lines`}</span>
      </footer>
    </>
  )
}

/** The two ways out for the words. */
export function ExportPanel() {
  const song = useStore((s) => s.song!)
  const [page, setPage] = useState<'entry' | 'draft'>('entry')
  const panel = useRef<HTMLElement>(null)
  useEffect(() => panel.current?.focus(), [])
  const close = () => useStore.setState({ exporting: false })

  return (
    <div className="veil" onClick={(e) => e.target === e.currentTarget && close()}>
      <section className="export" role="dialog" aria-label="Export" tabIndex={-1} ref={panel} onKeyDown={(e) => e.key === 'Escape' && close()}>
        <header>
          <h2>Export</h2>
          <button aria-pressed={page === 'entry'} onClick={() => setPage('entry')}>
            Lyrics entry
          </button>
          <button aria-pressed={page === 'draft'} onClick={() => setPage('draft')}>
            Draft SRT
          </button>
          <button className="plain" onClick={close}>
            Close
          </button>
        </header>
        {page === 'entry' ? <Entry song={song} /> : <Draft song={song} />}
      </section>
    </div>
  )
}
