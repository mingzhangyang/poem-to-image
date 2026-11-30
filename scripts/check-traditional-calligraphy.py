#!/usr/bin/env python3
"""Verify shipped WOFF2 cmap and vertical tables (requires fontTools and brotli)."""
from pathlib import Path
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
SAMPLE = '''山居秋暝王維空山新雨後，天氣晚來秋。明月松間照，清泉石上流。
竹喧歸浣女，蓮動下漁舟。隨意春芳歇，王孫自可留。
捕蛇者說柳宗元永州之野產異蛇，黑質而白章，觸草木盡死；以齧人，無禦之者。
然得而腊之以為餌，可以已大風、攣踠、瘻、癘，去死肌，殺三蟲。'''
for name, count in [('MasaFont-2.1.woff2', 23700), ('Bakudai-1.46.woff2', 24495)]:
    font = TTFont(ROOT / 'public/fonts/traditional-calligraphy' / name)
    cmap = font.getBestCmap()
    missing = sorted({char for char in SAMPLE if not char.isspace() and ord(char) not in cmap})
    assert len(cmap) == count, (name, len(cmap))
    assert not missing, (name, missing)
    for table in ('GSUB', 'GPOS', 'vhea', 'vmtx'):
        assert table in font, (name, table)
    print(f'{name}: {len(cmap)} cmap code points; acceptance text covered; vertical tables present')
