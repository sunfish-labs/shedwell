// Synthesized drum kit rendered into sample buffers once (pure JS DSP, no external samples).
import type { DrumVoice } from './arranger';

const SR = 44100;

function noise(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) / 4294967296) * 2 - 1;
  };
}

/** One-pole filters, good enough for drum coloring. */
function hp(x: Float32Array, fc: number) {
  const rc = 1 / (2 * Math.PI * fc);
  const a = rc / (rc + 1 / SR);
  let py = 0;
  let px = 0;
  for (let i = 0; i < x.length; i++) {
    const y = a * (py + x[i] - px);
    px = x[i];
    x[i] = py = y;
  }
}
function lp(x: Float32Array, fc: number) {
  const a = 1 - Math.exp((-2 * Math.PI * fc) / SR);
  let y = 0;
  for (let i = 0; i < x.length; i++) x[i] = y += a * (x[i] - y);
}
function normalize(x: Float32Array, peak: number) {
  let m = 0;
  for (const v of x) m = Math.max(m, Math.abs(v));
  if (m > 0) for (let i = 0; i < x.length; i++) x[i] *= peak / m;
  return x;
}

function render(voice: DrumVoice): Float32Array {
  const n = noise(voice.length * 7919 + voice.charCodeAt(0));
  const len = (sec: number) => new Float32Array(Math.floor(sec * SR));
  switch (voice) {
    case 'kick': {
      const x = len(0.45);
      let ph = 0;
      for (let i = 0; i < x.length; i++) {
        const t = i / SR;
        const f = 48 + 70 * Math.exp(-t / 0.03);
        ph += (2 * Math.PI * f) / SR;
        x[i] = Math.sin(ph) * Math.exp(-t / 0.16) + (i < 200 ? n() * 0.3 * (1 - i / 200) : 0);
      }
      return normalize(x, 0.9);
    }
    case 'snare': {
      const x = len(0.3);
      const tone = len(0.3);
      for (let i = 0; i < x.length; i++) {
        const t = i / SR;
        x[i] = n() * Math.exp(-t / 0.07);
        tone[i] = Math.sin(2 * Math.PI * 185 * t) * Math.exp(-t / 0.04);
      }
      hp(x, 900);
      lp(x, 7000);
      for (let i = 0; i < x.length; i++) x[i] = x[i] * 1.4 + tone[i] * 0.6;
      return normalize(x, 0.7);
    }
    case 'ride':
    case 'crash': {
      const crash = voice === 'crash';
      const x = len(crash ? 2.6 : 1.6);
      const partials = [1, 1.483, 1.932, 2.546, 2.63, 3.06, 3.97, 5.21].map((r) => r * (crash ? 380 : 512));
      const phases = partials.map(() => n() * Math.PI);
      for (let i = 0; i < x.length; i++) {
        const t = i / SR;
        let s = 0;
        partials.forEach((f, k) => (s += Math.sign(Math.sin(2 * Math.PI * f * t + phases[k])) * (1 / (k + 2))));
        const body = crash ? Math.exp(-t / 0.9) : Math.exp(-t / 0.45);
        const ping = Math.exp(-t / 0.012);
        x[i] = s * 0.35 * body + n() * (crash ? 0.9 * body : 0.35 * body + 0.6 * ping);
      }
      hp(x, crash ? 3500 : 5000);
      hp(x, crash ? 3000 : 4000);
      lp(x, 14000);
      return normalize(x, crash ? 0.55 : 0.5);
    }
    case 'hhFoot':
    case 'hhClosed':
    case 'hhOpen': {
      const dec = voice === 'hhOpen' ? 0.22 : voice === 'hhFoot' ? 0.035 : 0.04;
      const x = len(dec * 6);
      for (let i = 0; i < x.length; i++) {
        const t = i / SR;
        const env = voice === 'hhFoot' ? Math.min(1, t / 0.004) * Math.exp(-t / dec) : Math.exp(-t / dec);
        x[i] = n() * env;
      }
      hp(x, 7000);
      hp(x, 6000);
      return normalize(x, voice === 'hhFoot' ? 0.4 : 0.45);
    }
    case 'rim':
    case 'stick': {
      const x = len(0.08);
      for (let i = 0; i < x.length; i++) {
        const t = i / SR;
        x[i] = (Math.sin(2 * Math.PI * (voice === 'stick' ? 2100 : 1650) * t) * 0.8 + n() * 0.5) * Math.exp(-t / 0.012);
      }
      hp(x, 600);
      return normalize(x, 0.6);
    }
    case 'brushTap':
    case 'brush': {
      const x = len(0.5);
      for (let i = 0; i < x.length; i++) {
        const t = i / SR;
        x[i] = n() * Math.min(1, t / 0.07) * Math.exp(-Math.max(0, t - 0.07) / 0.12);
      }
      hp(x, 2500);
      lp(x, 9000);
      return normalize(x, 0.32);
    }
    case 'tom': {
      const x = len(0.5);
      let ph = 0;
      for (let i = 0; i < x.length; i++) {
        const t = i / SR;
        ph += (2 * Math.PI * (120 + 40 * Math.exp(-t / 0.05))) / SR;
        x[i] = Math.sin(ph) * Math.exp(-t / 0.18) + n() * 0.15 * Math.exp(-t / 0.03);
      }
      return normalize(x, 0.75);
    }
    case 'shaker': {
      const x = len(0.1);
      for (let i = 0; i < x.length; i++) {
        const t = i / SR;
        x[i] = n() * Math.min(1, t / 0.012) * Math.exp(-t / 0.03);
      }
      hp(x, 5000);
      return normalize(x, 0.3);
    }
  }
}

const VOICES: DrumVoice[] = ['ride', 'hhFoot', 'hhClosed', 'hhOpen', 'kick', 'snare', 'rim', 'brush', 'brushTap', 'tom', 'crash', 'shaker', 'stick'];

export const DRUM_PAN: Partial<Record<DrumVoice, number>> = { ride: 0.35, crash: -0.3, hhFoot: -0.3, hhClosed: -0.3, hhOpen: -0.3, tom: 0.2, shaker: 0.25 };

export function renderKit(ctx: BaseAudioContext): Record<DrumVoice, AudioBuffer> {
  const out = {} as Record<DrumVoice, AudioBuffer>;
  for (const v of VOICES) {
    const data = render(v);
    const buf = ctx.createBuffer(1, data.length, SR);
    buf.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
    out[v] = buf;
  }
  return out;
}
