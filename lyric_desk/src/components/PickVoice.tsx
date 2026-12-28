import { useRef } from 'react'

/** A button that asks for a WAV file. */
export function PickVoice({ label, title, onPick }: { label: string; title: string; onPick: (file: File) => void }) {
  const picker = useRef<HTMLInputElement>(null)
  return (
    <>
      <button onClick={() => picker.current?.click()} title={title}>
        {label}
      </button>
      <input
        ref={picker}
        type="file"
        accept=".wav,audio/wav"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) onPick(file)
        }}
      />
    </>
  )
}
