import { useEffect, useRef, useState } from 'react'
import { player } from '../audio/player.ts'
import { canChooseOutput, listDevices, recorder, type Channel } from '../audio/recorder.ts'
import { CLICK_GAP_S, CLICKS } from '../audio/delay.ts'
import { useStore } from '../store.ts'
import { Level } from './Level.tsx'

type Devices = Awaited<ReturnType<typeof listDevices>>

const PROBLEMS = {
  silent: 'The clicks were not heard. Hold an earcup right against the microphone, turn the headphones up, and check that the level moves.',
  unsteady: 'The clicks came back at different times, so nothing was changed. Close other programs using the interface and try again.',
}

/** Choosing the microphone, and measuring how late it is. */
export function MicPanel() {
  const [settings, setSettings] = useState(recorder.settings)
  const [devices, setDevices] = useState<Devices>({ inputs: [], outputs: [] })
  const [error, setError] = useState<string | null>(null)
  const [opened, setOpened] = useState(false)
  const [measuring, setMeasuring] = useState(false)
  const [result, setResult] = useState<string | null>(null)
  const panel = useRef<HTMLElement>(null)

  const change = (next: Parameters<typeof recorder.change>[0]) => {
    recorder.change(next)
    setSettings(recorder.settings)
  }
  const open = async () => {
    setError(null)
    setOpened(false)
    try {
      await recorder.open()
      setDevices(await listDevices())
      setOpened(recorder.isOpen)
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : String(problem))
      // Without permission the list has no names, but may still offer a way out.
      if (navigator.mediaDevices) setDevices(await listDevices())
    }
    setSettings(recorder.settings)
  }
  useEffect(() => {
    if (player.playing) player.pause()
    useStore.setState({ playing: false })
    panel.current?.focus()
    void open()
    navigator.mediaDevices?.addEventListener('devicechange', refresh)
    return () => navigator.mediaDevices?.removeEventListener('devicechange', refresh)
    async function refresh() {
      setDevices(await listDevices())
    }
  }, [])

  const close = () => {
    if (measuring) return
    if (opened) recorder.change({ ready: true })
    useStore.setState({ micPanel: false })
  }
  const measure = async () => {
    setMeasuring(true)
    setResult(null)
    const found = await recorder.measure()
    setMeasuring(false)
    setSettings(recorder.settings)
    setResult('problem' in found ? PROBLEMS[found.problem] : null)
  }
  const delay = recorder.measuredDelay

  return (
    <div className="veil" onClick={(e) => e.target === e.currentTarget && close()}>
      <section
        className="mic"
        role="dialog"
        aria-label="Microphone"
        tabIndex={-1}
        ref={panel}
        onKeyDown={(e) => e.key === 'Escape' && close()}
      >
        <h2>Microphone</h2>
        <p>Sing with headphones on, or the microphone picks up the music. To hear yourself, use your interface's own monitoring.</p>
        {error && (
          <div className="problem" role="alert">
            <p>{error}</p>
            <button onClick={() => void open()}>Try again</button>
          </div>
        )}

        <label className="field">
          <span>Input</span>
          <select
            value={settings.input}
            disabled={measuring}
            onChange={(e) => {
              change({ input: e.target.value })
              void open()
            }}
          >
            <option value="">The computer's default</option>
            {devices.inputs.map((d) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label || 'Unnamed microphone'}
              </option>
            ))}
          </select>
        </label>

        <fieldset className="field" disabled={!opened || measuring}>
          <legend>Record</legend>
          {(['left', 'right', 'both'] as Channel[]).map((channel, i) => (
            <label key={channel} className="channel">
              <input type="radio" name="channel" checked={settings.channel === channel} onChange={() => change({ channel })} />
              <span>{['Left', 'Right', 'Both, mixed'][i]}</span>
              {i < 2 && opened && <Level side={i as 0 | 1} />}
            </label>
          ))}
        </fieldset>
        <p className="hint">Sing a little and choose the side that moves.</p>

        {canChooseOutput() && (
          <label className="field">
            <span>Music plays on</span>
            <select
              value={settings.output}
              disabled={measuring}
              onChange={(e) => {
                change({ output: e.target.value })
                void open()
              }}
            >
              <option value="">The computer's default</option>
              {devices.outputs.map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label || 'Unnamed output'}
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="field">
          <span>Delay</span>
          <div>
            <p>
              A recording always comes in a little late.{' '}
              {delay === null ? 'It has not been measured for these devices, so takes may sound off the beat.' : `Measured: ${Math.round(delay * 1000)} ms, taken off every take.`}
            </p>
            <button disabled={!opened || measuring} onClick={() => void measure()}>
              {measuring ? 'Listening…' : delay === null ? 'Measure the delay' : 'Measure again'}
            </button>
            <p className="hint">
              Hold an earcup against the microphone first. You will hear {CLICKS} clicks, for {Math.round(CLICKS * CLICK_GAP_S)} seconds.
            </p>
            {result && (
              <p className="problem" role="alert">
                {result}
              </p>
            )}
          </div>
        </div>

        <footer>
          <button className="primary" disabled={measuring} onClick={close}>
            {opened ? 'Done' : 'Close'}
          </button>
          {opened && <span className="hint">Then press R to record.</span>}
        </footer>
      </section>
    </div>
  )
}
