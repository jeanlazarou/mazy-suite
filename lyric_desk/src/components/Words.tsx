import { useLayoutEffect, useRef, useState, type DragEvent, type KeyboardEvent } from 'react'
import { goTo } from '../actions.ts'
import { player } from '../audio/player.ts'
import {
  changeLine,
  indexOfSection,
  insertLines,
  lineAt,
  lineToScrap,
  moveLine,
  newLine,
  placeLine,
  removeLine,
  renameSection,
  scrapToLine,
  sectionEnd,
  sectionTitle,
} from '../model/song.ts'
import type { Line, Section } from '../model/types.ts'
import { correctSyllables, edit, endEdit, say, useStore } from '../store.ts'
import { countLine, countWords } from '../text/syllables.ts'
import { hueOf, moment } from './format.ts'
import { useAtPlayhead } from './hooks.ts'
import { SCRAP_TYPE, ScrapNote } from './ScrapNote.tsx'
import { Takes } from './Takes.tsx'

const NAMES = ['Intro', 'Verse 1', 'Verse 2', 'Verse 3', 'Pre-chorus', 'Chorus', 'Bridge', 'Break', 'Solo', 'Outro']

/** A line's syllables word by word, each one correctable. */
function Syllables({ text }: { text: string }) {
  const corrections = useStore((s) => s.corrections)
  return (
    <div className="syllables">
      {countWords(text, corrections).map(({ text: word, key, count }, i) => (
        <span key={i}>
          {word}
          <button aria-label={`One less in ${word}`} disabled={count <= 1} onClick={() => correctSyllables({ [key]: count - 1 })}>
            −
          </button>
          <b>{count}</b>
          <button aria-label={`One more in ${word}`} onClick={() => correctSyllables({ [key]: count + 1 })}>
            +
          </button>
        </span>
      ))}
      <span className="hint">A corrected count is remembered for every song.</span>
    </div>
  )
}

interface RowProps {
  section: Section
  line: Line
  index: number
  current: boolean
  /** The line at the same place in the part compared with. */
  other: Line | null | undefined
  focus: (id: string | null) => void
  onDropScrap: (event: DragEvent, index: number) => void
}

function LineRow({ section, line, index, current, other, focus, onDropScrap }: RowProps) {
  const grid = useStore((s) => s.song!.grid)
  const corrections = useStore((s) => s.corrections)
  const [counting, setCounting] = useState(false)
  const [over, setOver] = useState(false)
  const count = countLine(line.text, corrections)
  const target = other ? countLine(other.text, corrections) : null
  const placeNow = () => edit((song) => placeLine(song, section.id, line.id, player.position))

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return
    const { key } = event
    const field = event.currentTarget
    if (key === 'Enter' && (event.ctrlKey || event.metaKey)) placeNow()
    else if (key === 'Enter') {
      // As in any text: what follows the caret goes to the new line.
      const caret = field.selectionStart ?? line.text.length
      const added = newLine(line.text.slice(caret).trimStart())
      edit((song) =>
        insertLines(changeLine(song, section.id, line.id, { text: line.text.slice(0, caret).trimEnd() }), section.id, index + 1, [added])
      )
      endEdit()
      focus(added.id)
    } else if (key === 'Backspace' && !line.text) {
      edit((song) => removeLine(song, section.id, line.id))
      focus(section.lines[index - 1]?.id ?? section.lines[index + 1]?.id ?? null)
    } else if (key === 'ArrowUp' || key === 'ArrowDown') {
      const by = key === 'ArrowUp' ? -1 : 1
      if (event.altKey) edit((song) => moveLine(song, section.id, line.id, by))
      else focus(section.lines[index + by]?.id ?? line.id)
      if (event.altKey) focus(line.id)
    } else return
    event.preventDefault()
  }

  return (
    <li
      className={`line${current ? ' current' : ''}${over ? ' over' : ''}`}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes(SCRAP_TYPE)) return
        event.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        setOver(false)
        onDropScrap(event, index)
      }}
    >
      <button
        className="when"
        onClick={() => (line.at === null ? placeNow() : goTo(section.start + line.at))}
        title={line.at === null ? 'Start this line at the moment being heard (Ctrl+Enter)' : 'Go to where this line starts'}
      >
        {line.at === null ? 'place' : moment(grid, section.start + line.at)}
      </button>
      <input
        data-line={line.id}
        value={line.text}
        aria-label={`Line ${index + 1}`}
        spellCheck
        onChange={(event) => edit((song) => changeLine(song, section.id, line.id, { text: event.target.value }), `line ${line.id}`)}
        onKeyDown={onKeyDown}
        onBlur={() => {
          endEdit()
          if (!line.text.trim()) edit((song) => removeLine(song, section.id, line.id), `line ${line.id}`)
        }}
        onPaste={(event) => {
          const pasted = event.clipboardData.getData('text').split(/\r?\n/).map((text) => text.trim()).filter(Boolean)
          if (pasted.length < 2) return
          event.preventDefault()
          const added = pasted.map((text) => newLine(text))
          edit((song) => {
            const filled = insertLines(song, section.id, index + 1, added)
            return line.text.trim() ? filled : removeLine(filled, section.id, line.id)
          })
          focus(added[added.length - 1].id)
        }}
      />
      <button className="count" aria-expanded={counting} onClick={() => setCounting(!counting)} title="Syllables; click to check them">
        {count}
        {target !== null && <small className={target === count ? 'fits' : 'off'}>/ {target}</small>}
      </button>
      {other !== undefined && <span className="other">{other?.text}</span>}
      <span className="line-actions">
        <button
          className="plain"
          onClick={() => edit((song) => lineToScrap(song, section.id, line.id))}
          title="Take this line out and keep its words as a scrap"
        >
          Set aside
        </button>
        <button className="plain" onClick={() => edit((song) => removeLine(song, section.id, line.id))}>
          Delete
        </button>
      </span>
      {counting && <Syllables text={line.text} />}
    </li>
  )
}

/** The words of the selected part. */
export function Words() {
  const song = useStore((s) => s.song!)
  const [focused, setFocused] = useState<{ id: string } | null>(null)
  const [compared, setCompared] = useState<string>('')
  const list = useRef<HTMLUListElement>(null)

  const index = Math.max(0, indexOfSection(song, song.view.sectionId))
  const section = song.sections[index]
  const end = sectionEnd(song, index)
  const pinned = song.scraps
    .filter((s) => s.at !== null && s.at >= section.start && (s.at < end || index === song.sections.length - 1))
    .sort((a, b) => a.at! - b.at!)
  // Parts that sound alike first: their words usually share a melody.
  const others = song.sections
    .map((s, i) => ({ s, title: sectionTitle(song, i), n: i + 1 }))
    .filter(({ s }) => s.id !== section.id && s.lines.length > 0)
    .sort((a, b) => Number(b.s.letter === section.letter) - Number(a.s.letter === section.letter))
  const other = others.find(({ s }) => s.id === compared)?.s
  const currentLine = useAtPlayhead((position) => (position < end ? (lineAt(section, position)?.id ?? null) : null))

  useLayoutEffect(() => {
    if (focused) list.current?.querySelector<HTMLInputElement>(`[data-line="${focused.id}"]`)?.focus()
  }, [focused])
  const focus = (id: string | null) => setFocused(id ? { id } : null)

  const writeLine = () => {
    const line = newLine()
    edit((s) => insertLines(s, section.id, section.lines.length, [line]), `line ${line.id}`)
    focus(line.id)
  }
  const useScrap = (id: string, at?: number) => {
    const made = scrapToLine(song, id, section.id, at)
    if (!made) return say('That scrap is gone.')
    edit(() => made.song)
    focus(made.line.id)
  }
  const dropScrap = (event: DragEvent, at: number) => {
    const id = event.dataTransfer.getData(SCRAP_TYPE)
    if (!id) return
    event.preventDefault()
    useScrap(id, at)
  }

  return (
    <section className="words" aria-label="Words">
      <header style={{ '--hue': hueOf(section.letter) } as React.CSSProperties}>
        {section.letter && <b className="letter">{section.letter}</b>}
        <input
          className="part-name"
          list="part-names"
          value={section.name}
          placeholder="Name this part"
          aria-label="Name of this part"
          onChange={(e) => edit((s) => renameSection(s, section.id, e.target.value), `name ${section.id}`)}
        />
        <datalist id="part-names">
          {NAMES.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        {others.length > 0 && (
          <label className="compare">
            Compare with
            <select value={other ? compared : ''} onChange={(e) => setCompared(e.target.value)}>
              <option value="">nothing</option>
              {others.map(({ s, title, n }) => (
                <option key={s.id} value={s.id}>
                  {title} (part {n})
                </option>
              ))}
            </select>
          </label>
        )}
      </header>

      {pinned.length > 0 && (
        <ul className="notes-row" aria-label="Scraps caught in this part">
          {pinned.map((scrap) => (
            <ScrapNote key={scrap.id} scrap={scrap} onUse={() => useScrap(scrap.id)} />
          ))}
        </ul>
      )}

      <ul className={`lines${other ? ' comparing' : ''}`} ref={list}>
        {section.lines.map((line, i) => (
          <LineRow
            key={line.id}
            section={section}
            line={line}
            index={i}
            current={line.id === currentLine}
            other={other ? (other.lines[i] ?? null) : undefined}
            focus={focus}
            onDropScrap={dropScrap}
          />
        ))}
        {other?.lines.slice(section.lines.length).map((line) => (
          <li key={line.id} className="line still">
            <span className="other">{line.text}</span>
          </li>
        ))}
      </ul>
      <button
        className="write"
        onClick={writeLine}
        onDragOver={(event) => event.dataTransfer.types.includes(SCRAP_TYPE) && event.preventDefault()}
        onDrop={(event) => dropScrap(event, section.lines.length)}
      >
        Write a line
      </button>
      <Takes index={index} />
    </section>
  )
}
