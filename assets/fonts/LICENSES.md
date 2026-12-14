# Bundled fonts

Only open-licence fonts are bundled. Nothing is loaded from a CDN at run time.

## Barlow Condensed (Latin letters and digits)

| | |
|---|---|
| Family | Barlow Condensed |
| Files | `barlow-condensed-400-latin.woff2` (Regular 400), `barlow-condensed-700-latin.woff2` (Bold 700) |
| Slice | the `latin` slice only (U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD) |
| Version | 1.408 (read from the `name` table of the files) |
| Copyright | Copyright 2017 The Barlow Project Authors (https://github.com/jpt/barlow) (read from the `name` table of the files) |
| Licence | SIL Open Font License, Version 1.1, as listed on Google Fonts for this family; licence URL inside the files: http://scripts.sil.org/OFL (full text: https://openfontlicense.org/open-font-license-official-text/) |
| Source | `https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@400;700` (answered to a desktop Chrome User-Agent on 2026-12-11) |
| File URLs | `https://fonts.gstatic.com/s/barlowcondensed/v13/HTx3L3I-JCGChYJ8VI-L6OO_au7B6xHT2g.woff2` (400, latin), `https://fonts.gstatic.com/s/barlowcondensed/v13/HTxwL3I-JCGChYJ8VI-L6OO_au7B46r2z3bWuQ.woff2` (700, latin) |
| Check | both files start with the bytes `wOF2` (WOFF2 magic) |

Barlow Condensed stands in for Agency FB, which the Figma design uses but which cannot be licensed for the web.
The files are used unmodified. The OFL allows bundling and redistribution with software as long as this notice stays with the files.

Hangul is not part of these files. It comes from the system gothic font of the visitor
(`"Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans CJK KR", "Noto Sans KR", sans-serif`), as in the Figma renders.
The font stack deliberately names neither "Agency FB" nor "Segoe UI": visitors do not have them, and the tests must see what visitors see.

## Afacad (the large percentage figure of the weather tab)

| | |
|---|---|
| Family | Afacad |
| File | `afacad-700-latin.woff2` (Bold 700) |
| Slice | the `latin` slice only (U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD) |
| Version | 1.000 (read from the `name` table of the file) |
| Copyright | Copyright 2023 The Afacad Project Authors (https://github.com/Dicotype/Afacad) (read from the `name` table of the file) |
| Licence | SIL Open Font License, Version 1.1, as listed on Google Fonts for this family; licence URL inside the file: https://scripts.sil.org/OFL (full text: https://openfontlicense.org/open-font-license-official-text/) |
| Source | `https://fonts.googleapis.com/css2?family=Afacad:wght@700` (answered to a desktop Chrome User-Agent on 2026-12-14) |
| File URL | `https://fonts.gstatic.com/s/afacad/v3/6NUK8FKMIQOGaw6wjYT7ZHG_zsBBfvLqamc-8w.woff2` (700, latin) |
| Check | the file starts with the bytes `wOF2` (WOFF2 magic) and has the digits, "%" and the degree sign |

The Figma design sets the "42%" of the umbrella tile in Afacad Bold; everything else in the weather tab uses Barlow Condensed. The file is used unmodified.
The OFL allows bundling and redistribution with software as long as this notice stays with the file.
