#!/usr/bin/env python3
"""Build Shedwell's drum samples from CC0 sources.

Downloads the chosen one-shots, blends microphones, trims tails with a fade, and encodes mono MP3s into
public/samples/drums/. Velocity layers keep their recorded level differences (no per-file normalizing).

Sources (all CC0 1.0, license files in each repository):
  Virtuosity Drums (Versilian Studios, Karoryfer Samples)  https://github.com/sfzinstruments/virtuosity_drums
  Swirly Drums (Karoryfer Samples), brushes                 https://github.com/sfzinstruments/karoryfer.swirly-drums
  VCSL (Versilian Community Sample Library), shaker         https://github.com/sgossner/VCSL

Usage: python3 -I scripts/build-drum-samples.py [cache_dir]     (needs ffmpeg)
The generated list of files is printed as a TypeScript constant to paste into src/lib/audio/drumkit.ts.
"""
import array
import os
import subprocess
import sys
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public', 'samples', 'drums')
CACHE = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'node_modules', '.cache', 'drum-sources')

VD = 'https://raw.githubusercontent.com/sfzinstruments/virtuosity_drums/master/Samples/'
SW = 'https://raw.githubusercontent.com/sfzinstruments/karoryfer.swirly-drums/main/Samples/'
VC = 'https://raw.githubusercontent.com/sgossner/VCSL/master/'


def vd(*mics_and_gains):
    """Virtuosity paths: list of (relative path, gain) to sum."""
    return [(VD + p, g) for p, g in mics_and_gains]


def kick(v, rr):
    n = f'kick_snon_vl{v}_rr{rr}.flac'
    return vd((f'oh/kick/oh_{n}', 1.0), (f'kickmic/kick/kickmic_{n}', 0.55))


def snare(v):
    n = f'snare_center_vl{v}.flac'
    return vd((f'oh/snare/oh_{n}', 1.0), (f'snaremic/snare/snaremic_{n}', 0.45))


def xstick(v):
    n = f'snare_crossstick_vl{v}.flac'
    return vd((f'oh/snare/oh_{n}', 1.0), (f'snaremic/snare/snaremic_{n}', 0.45))


def sw_snare(v, rr):
    n = f'snare_main/snare_hit_vl{v}_rr{rr}'
    return [(SW + n + '_top.wav', 1.0), (SW + n + '_btm.wav', 0.35)]


# voice -> list of velocity layers (soft to loud) -> list of round robins -> sources to mix
# plus (max seconds, fade seconds, gain)
KIT = {
    'ride': ([[vd((f'oh/ride/oh_ride_ride_vl{v}_rr{r}.flac', 1.0)) for r in (1, 2)] for v in (1, 2, 3)], 2.6, 1.2, 1.0),
    'hhClosed': ([[vd((f'oh/hh/oh_hh_closed_vl{v}_rr{r}.flac', 1.0)) for r in (1, 2)] for v in (2, 4)], 0.5, 0.2, 1.0),
    'hhFoot': ([[vd((f'oh/hh/oh_hh_pedal_vl{v}_rr{r}.flac', 1.0)) for r in (1, 2)] for v in (2, 3)], 0.6, 0.25, 1.0),
    'hhOpen': ([[vd((f'oh/hh/oh_hh_open_vl{v}_rr1.flac', 1.0))] for v in (2, 4)], 1.4, 0.6, 1.0),
    'kick': ([[kick(v, r) for r in (1, 2)] for v in (1, 2, 4)], 0.7, 0.25, 1.0),
    'snare': ([[snare(v)] for v in (5, 14, 24, 34)], 0.7, 0.3, 1.0),
    'rim': ([[xstick(v)] for v in (4, 12)], 0.45, 0.2, 1.0),
    'tom': ([[vd((f'oh/ltom/oh_ltom_center_vl{v}.flac', 1.0))] for v in (6, 13)], 1.2, 0.5, 1.0),
    'crash': ([[vd((f'oh/crash/oh_crash_crash_vl{v}_rr1.flac', 1.0))] for v in (2, 3)], 3.2, 1.8, 1.0),
    'shaker': ([[[(VC + 'Idiophones/Struck Idiophones/Shaker, Small/' + f'Mid_ShakerDouble_{d}_rr1.wav', 1.0)] for d in ('Down', 'Up')]], 0.4, 0.15, 1.0),
    # brushes (ballad): taps on the snare and a sweep for the "brush" voice
    'brushTap': ([[sw_snare(v, r) for r in (1, 2)] for v in (2, 6, 10)], 0.8, 0.35, 1.0),
    'brush': ([[[(SW + f'snare_stir/stir_dl{d}_rr{r}.wav', 1.0)] for r in (1, 2)] for d in (2, 3)], 1.1, 0.4, 1.0),
}


def fetch(url):
    os.makedirs(CACHE, exist_ok=True)
    local = os.path.join(CACHE, urllib.parse.unquote(url.split('/Samples/')[-1].split('/master/')[-1]).replace('/', '__'))
    if not os.path.exists(local):
        print('  get', url, file=sys.stderr)
        urllib.request.urlretrieve(urllib.parse.quote(url, safe=':/'), local)
    return local


PRE_ROLL = 0.002  # seconds kept before the attack


def onset(args, flt):
    """Seconds to the first sample above 10% of the peak, so hits land on the beat (some takes start with pedal noise)."""
    raw = subprocess.run(args + ['-filter_complex', flt, '-f', 'f32le', '-ac', '1', '-'], check=True, capture_output=True).stdout
    a = array.array('f', raw)
    pk = max(map(abs, a))
    return next(i for i, x in enumerate(a) if abs(x) > pk * 0.1) / 44100


def build(name, srcs, max_s, fade_s, gain):
    files = [fetch(u) for u, _ in srcs]
    args = ['ffmpeg', '-y', '-loglevel', 'error']
    for f in files:
        args += ['-i', f]
    # each input to mono at its gain, then sum (amix would rescale levels, so use weights with normalize=0)
    chains = ''.join(f'[{i}:a]aformat=channel_layouts=mono,aresample=44100,volume={g * gain}[a{i}];' for i, (_, g) in enumerate(srcs))
    mix = ''.join(f'[a{i}]' for i in range(len(srcs))) + f'amix=inputs={len(srcs)}:normalize=0' if len(srcs) > 1 else '[a0]anull'
    start = max(0.0, onset(args, chains + mix) - PRE_ROLL)
    end = start + max_s
    flt = chains + mix + f',atrim={start:.4f}:{end:.4f},asetpts=PTS-STARTPTS,afade=t=out:st={max(0, max_s - fade_s)}:d={fade_s}'
    out = os.path.join(OUT, name + '.mp3')
    args += ['-filter_complex', flt, '-ac', '1', '-codec:a', 'libmp3lame', '-b:a', '96k', out]
    subprocess.run(args, check=True)


def main():
    os.makedirs(OUT, exist_ok=True)
    manifest = {}
    for voice, (layers, max_s, fade_s, gain) in KIT.items():
        manifest[voice] = []
        for li, rrs in enumerate(layers):
            manifest[voice].append(len(rrs))
            for ri, srcs in enumerate(rrs):
                name = f'{voice}_{li + 1}_{ri + 1}'
                build(name, srcs, max_s, fade_s, gain)
    print('export const DRUM_LAYERS = ' + str(manifest).replace("'", '') + ';')


if __name__ == '__main__':
    main()
