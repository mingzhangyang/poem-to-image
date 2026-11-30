# Traditional brush fonts

The editor offers the upstream regular WOFF2 files without modification or subsetting.
They are loaded only when selected or when a saved work requires them. The font
selector uses text labels and does not download fonts for its list. Downloads
are shared across concurrent requests and errors are retried for export.

| Face | Source | Font version | Original TTF bytes | Shipped WOFF2 bytes |
| --- | --- | --- | ---: | ---: |
| Masa | [max32002/masafont](https://github.com/max32002/masafont), commit `8fa528cc22be3294af172634fc6ef70288d5f776` | 2.1 | 17,922,528 | 6,380,692 |
| Bakudai | [max32002/bakudaifont](https://github.com/max32002/bakudaifont), commit `f1eb195cfd665d95311f2fd720068ef5b1cf6115` | 1.46 WOFF2 | 14,232,448 (1.48 TTF) | 6,718,264 |

Both upstream READMEs describe the fonts as beta and license them under the
SIL Open Font License 1.1. The exact font-embedded copyright, reserved names,
and full license are in `public/fonts/traditional-calligraphy/NOTICE-*.txt`.
`OFL-1.1.txt` is the upstream license copy. In particular, Bakudai is a
reserved font name; use the unmodified upstream WOFF2 to retain that name.
The newer upstream TTF identifies itself as 1.48 and was not converted to
avoid creating a modified version under that reserved name. The upstream WOFF2
identifies itself as 1.46, so it should not be represented as 1.48.

Using fontTools `getBestCmap()` on the shipped WOFF2 files yields 23,700 and
24,495 mapped code points, respectively. Their cmap sets match their
corresponding current upstream TTFs, and both cover all characters in the
traditional Chinese acceptance passages. Both files contain GSUB, GPOS, vhea,
and vmtx tables. A cmap check alone does not establish glyph shape quality or
coverage of every historical character; unsupported characters use the
existing fallback stack. Masa's upstream README also documents Japanese glyph
forms and intentionally unusual strokes in some characters.

The shipped files' SHA-256 hashes are:

- Masa: `3e0c3dc48d83c90234978d90687ccd9ab61416bafcde45a3187f83ba572ff13c`
- Bakudai: `66aea3c4d0c8fd10f3021bdf0bf784696473bb7285ca38572c717ade7d2ccc25`

Run `/usr/bin/python3 scripts/check-traditional-calligraphy.py` with fontTools
and Brotli installed to repeat the cmap and table checks.

## Traditional-character suggestions

The typography and custom-text controls suggest a traditional form only when
OpenCC lists it and the selected face's cmap contains it but lacks the input
character (including the known CNS Ning semantic exception). The four local
historical faces and the pinned LXGW TTF reuse the existing binary cmap
loader. For Masa and Bakudai, Vite generates a lazy virtual module from the
exact shipped WOFF2 cmap at build time; it contains only code points present
in the OpenCC character table. No extra font binary or decompressor is sent
to the browser. Unverified fonts and failed coverage requests do not produce
a speculative warning. Suggestions are advisory, preserve the original text,
and do not affect export or the strict seal verification path.
