#!/usr/bin/env python3
"""Publish the ending's paintings (tools/assets/gen_ending_codex.sh) as assets/scenes/ending/<key>.webp at their full size.
    python3 hd2d-mvp/tools/assets/build_ending.py
"""
from pathlib import Path
from PIL import Image

MVP = Path(__file__).resolve().parents[2]
SRC, OUT = MVP / 'assets/scenes/ending/source', MVP / 'assets/scenes/ending'
for f in sorted(SRC.glob('*.png')):
    Image.open(f).convert('RGB').save(OUT / f'{f.stem}.webp', quality=86, method=6)
    print(f.stem, (OUT / f'{f.stem}.webp').stat().st_size // 1024, 'KB')
