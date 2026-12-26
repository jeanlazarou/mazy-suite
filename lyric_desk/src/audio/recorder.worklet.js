/** Sends the microphone's samples to the page, each block with the frame it started at. */
const BLOCK = 1024

class Capture extends AudioWorkletProcessor {
  constructor() {
    super()
    this.port.onmessage = () => {
      this.stopped = true
    }
    this.begin()
  }

  begin() {
    this.blocks = [new Float32Array(BLOCK), new Float32Array(BLOCK)]
    this.filled = 0
  }

  process([input]) {
    if (this.stopped) return false
    if (this.filled === 0) this.frame = currentFrame
    // A mono microphone fills both sides; none at all leaves silence.
    if (input.length) {
      this.blocks[0].set(input[0], this.filled)
      this.blocks[1].set(input[1] ?? input[0], this.filled)
    }
    this.filled += 128
    if (this.filled >= BLOCK) {
      const [left, right] = this.blocks
      this.port.postMessage({ frame: this.frame, left, right, mono: input.length < 2 }, [left.buffer, right.buffer])
      this.begin()
    }
    return true
  }
}

registerProcessor('capture', Capture)
