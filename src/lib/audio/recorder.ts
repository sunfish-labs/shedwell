// Records the player over the band: the mic and the band's final mix, summed into one file on this device.

import { inputLatency } from '../solo/mic';

const MIMES = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'];

export const canRecord = () => typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

export class Recorder {
  private stream: MediaStream | null = null;
  private rec: MediaRecorder | null = null;
  private nodes: AudioNode[] = [];
  private chunks: Blob[] = [];

  constructor(
    private ctx: AudioContext,
    private band: AudioNode,
  ) {}

  get recording() {
    return this.rec?.state === 'recording';
  }

  /** Open the mic and start. `roundTrip` is how late the player's notes reach the mic after the band was scheduled
   * (output latency + calibration); the band is delayed by that plus the mic's input latency so both line up. */
  async start(roundTrip: number): Promise<void> {
    this.release();
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    const ctx = this.ctx;
    const delay = ctx.createDelay(2);
    delay.delayTime.value = Math.max(0, Math.min(1.9, roundTrip + inputLatency(this.stream)));
    const bandGain = ctx.createGain();
    bandGain.gain.value = 0.7; // leave room for the horn
    const mic = ctx.createMediaStreamSource(this.stream);
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -6;
    limit.ratio.value = 12;
    limit.attack.value = 0.003;
    const dest = ctx.createMediaStreamDestination();
    this.band.connect(delay).connect(bandGain).connect(limit);
    mic.connect(limit);
    limit.connect(dest);
    this.nodes = [delay, bandGain, mic, limit];
    const mimeType = MIMES.find((m) => MediaRecorder.isTypeSupported?.(m));
    this.rec = new MediaRecorder(dest.stream, mimeType ? { mimeType, audioBitsPerSecond: 128_000 } : undefined);
    this.chunks = [];
    this.rec.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
    this.rec.start(1000);
  }

  /** Stop and return the take (null if nothing was recorded). */
  stop(): Promise<Blob | null> {
    const rec = this.rec;
    if (!rec || rec.state === 'inactive') {
      this.release();
      return Promise.resolve(null);
    }
    return new Promise((done) => {
      rec.onstop = () => {
        const blob = this.chunks.length ? new Blob(this.chunks, { type: rec.mimeType || this.chunks[0].type }) : null;
        this.release();
        done(blob);
      };
      rec.stop();
    });
  }

  private release() {
    if (this.nodes[0]) this.band.disconnect(this.nodes[0]);
    for (const n of this.nodes) n.disconnect();
    this.nodes = [];
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.rec = null;
  }
}
