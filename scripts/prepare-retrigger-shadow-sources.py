#!/usr/bin/env python3
"""Prepare SHA-locked, offline-only repeat-shadow inputs; no source audio is committed."""
import array
import hashlib
import json
from pathlib import Path
import subprocess
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(__import__('sys').argv[1])
MANIFEST = json.loads((ROOT / 'scripts/pesto/padding-holdout-sources.json').read_text())
SELECTED = [
    'guitar_acoustic_002-060-025',
    'flute_acoustic_003-060-025',
    'brass_acoustic_002-060-025',
]
GUITARSET = [
    ('legato', 'https://raw.githubusercontent.com/magcil/guitar_style_dataset/eb27d7b0bd7172e7ce31b5ec40ebd4700b7651d2/data/wav/legato/class_1_carvin_dc-modern_1_1.wav',
     'e7907af91399e4265ea1152c5891376558ba0ef5a77782f88a91709fac04a0dd'),
    ('slide', 'https://raw.githubusercontent.com/magcil/guitar_style_dataset/eb27d7b0bd7172e7ce31b5ec40ebd4700b7651d2/data/wav/slide/class_7_carvin_dc-modern_1_1.wav',
     '6077bff8da83267966dce1143d289b0cf632ef7c42808cee8798dc016cd26ce4'),
    ('vibrato', 'https://raw.githubusercontent.com/magcil/guitar_style_dataset/eb27d7b0bd7172e7ce31b5ec40ebd4700b7651d2/data/wav/vibrato/class_4_carvin_dc-modern_1_1.wav',
     '4d2e0e36d2b4eae102e3ce100ae0754be2f3cd44ac5367356f6d0bf847fd345f'),
]

def sha(data):
    return hashlib.sha256(data).hexdigest()

def decode(data, name, duration=3):
    source = OUT / (name + '.source')
    source.write_bytes(data)
    command = ['ffmpeg', '-nostdin', '-v', 'error', '-i', str(source)]
    if duration is not None:
        command += ['-t', str(duration)]
    command += ['-ar', '48000', '-ac', '1', '-f', 'f32le', 'pipe:1']
    pcm = subprocess.run(command, check=True, stdout=subprocess.PIPE).stdout
    if len(pcm) % 4:
        raise ValueError('invalid f32 byte count: ' + name)
    values = array.array('f')
    values.frombytes(pcm)
    if __import__('sys').byteorder != 'little':
        values.byteswap()
    if not values or any(not __import__('math').isfinite(v) for v in values):
        raise ValueError('invalid decoded PCM: ' + name)
    return values

def onset_index(values):
    energy = [sum(v*v for v in values[s:s+240]) / 240 for s in range(0, len(values)-239, 240)]
    threshold = max(1e-6, max(energy) * 1e-4)
    hit = next((i for i in range(len(energy)-1) if energy[i] > threshold and energy[i+1] > threshold), None)
    if hit is None:
        raise ValueError('no onset')
    return max(0, hit * 240 - 960), hit * 240

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    records = []
    by_id = {x['id']: x for x in MANIFEST['cases']}
    for case_id in SELECTED:
        case = by_id[case_id]
        raw = urllib.request.urlopen(case['sourceUrl'], timeout=90).read()
        if sha(raw) != case['sourceSha256']:
            raise ValueError('NSynth source hash mismatch: ' + case_id)
        values = decode(raw, case_id)
        first, onset = onset_index(values)
        pcm = values[first:first+38400]  # onset-aligned 800ms, 20ms pre-roll when available
        if len(pcm) != 38400:
            raise ValueError('short aligned NSynth PCM: ' + case_id)
        out = OUT / (case_id + '.f32')
        data = pcm.tobytes()
        out.write_bytes(data)
        records.append({**case, 'pcmFile': out.name, 'pcmSha256': sha(data),
                        'sourceOnsetSample': onset-first, 'pcmSamples': len(pcm),
                        'preparation': 'ffmpeg mono/48k, 800ms onset-aligned crop'})
        print('prepared NSynth ' + case_id, flush=True)
    for name, url, expected in GUITARSET:
        raw = urllib.request.urlopen(url, timeout=90).read()
        if sha(raw) != expected:
            raise ValueError('Guitar Style Dataset source hash mismatch: ' + name)
        values = decode(raw, 'guitar-style-' + name, duration=None)
        out = OUT / ('guitar-style-' + name + '.f32')
        data = values.tobytes()
        out.write_bytes(data)
        records.append({'id': 'guitar-style-' + name, 'instrument': 'electric-guitar',
                        'license': 'CC BY 4.0, Guitar Style Dataset v1.0.0',
                        'sourceUrl': url, 'sourceSha256': expected, 'pcmFile': out.name,
                        'pcmSha256': sha(data), 'pcmSamples': len(values),
                        'preparation': 'ffmpeg mono/48k, full source; source SHA verified'})
        print('prepared GuitarSet ' + name, flush=True)
    (OUT / 'sources.json').write_text(json.dumps({'version':1, 'sources':records}, indent=2) + '\n')

if __name__ == '__main__':
    main()
