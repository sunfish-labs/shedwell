// Microphone input: analyser frames -> pitch -> notes, timed on the AudioContext clock so they line up
// with the band. Audio never leaves the device.

import { detectPitch, hzToMidi, Segmenter, type Heard } from './pitch';

export interface MicEvents {
  onNote: (n: Heard) => void; // times are on the scheduling clock (what the band was told to play)
  onFrame: (level: number, midi: number | null) => void;
}

export class Mic {
  private stream: MediaStream | null = null;
  private src: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private worker: Worker | null = null;
  private seg: Segmenter | null = null;
  private buf: Float32Array<ArrayBuffer> | null = null;
  private inputLatency = 0.01;
  private ev: MicEvents | null = null;
  calibrationMs = 0;
  running = false;

  constructor(
    private ctx: AudioContext,
    private outputLatency: () => number,
  ) {}

  /** Ask for the microphone (needs a user gesture on iOS) and start listening. `lowHz` is the lowest note expected. */
  async start(lowHz: number, highHz: number, calibrationMs: number, ev: MicEvents): Promise<void> {
    this.stop();
    this.ev = ev;
    this.calibrationMs = calibrationMs;
    this.stream = await navigator.mediaDevices.getUserMedia({
      // processing meant for voice calls smears pitch and level; turn it off
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    this.inputLatency = inputLatency(this.stream);
    this.src = this.ctx.createMediaStreamSource(this.stream);
    this.analyser = this.ctx.createAnalyser();
    // two periods of the lowest note must fit in half the window
    this.analyser.fftSize = lowHz < 60 ? 4096 : 2048;
    this.src.connect(this.analyser); // not connected to the speakers
    this.buf = new Float32Array(this.analyser.fftSize);
    const hop = 0.025;
    this.seg = new Segmenter(hop);
    const half = this.analyser.fftSize / 2 / this.ctx.sampleRate;
    const shift = () => half + this.inputLatency + this.outputLatency() + this.calibrationMs / 1000;
    let floor = 0.004; // adapts upward to steady room noise
    this.worker = new Worker(URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${hop * 1000})`], { type: 'text/javascript' })));
    this.worker.onmessage = () => {
      if (!this.analyser || !this.buf || !this.seg) return;
      this.analyser.getFloatTimeDomainData(this.buf);
      let ss = 0;
      for (const x of this.buf) ss += x * x;
      const rms = Math.sqrt(ss / this.buf.length);
      floor = Math.min(0.05, rms < floor * 2 ? floor * 0.98 + rms * 0.02 : floor);
      let midi: number | null = null;
      if (rms > Math.max(0.006, floor * 2.5)) {
        const p = detectPitch(this.buf, this.ctx.sampleRate, lowHz, highHz);
        if (p && p.clarity > 0.75) midi = hzToMidi(p.hz);
      }
      ev.onFrame(Math.min(1, rms * 8), midi);
      const t = this.ctx.currentTime - shift();
      const done = this.seg.push({ t, midi, rms });
      if (done) ev.onNote(done);
    };
    this.running = true;
  }

  stop() {
    const s = this.seg;
    this.seg = null;
    const last = s?.flush(this.ctx.currentTime - 0.05);
    if (last) this.ev?.onNote(last);
    this.worker?.terminate();
    this.worker = null;
    this.src?.disconnect();
    this.src = null;
    this.analyser = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.running = false;
  }
}

/** The input latency a mic track reports, or 10 ms when it reports none. */
export function inputLatency(stream: MediaStream): number {
  const lat = (stream.getAudioTracks()[0]?.getSettings() as MediaTrackSettings & { latency?: number }).latency;
  return typeof lat === 'number' && lat > 0 && lat < 0.5 ? lat : 0.01;
}

/** Median of a list (for latency calibration). */
export function median(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
