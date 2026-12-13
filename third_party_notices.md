# Third-Party Notices

This document lists the third-party material that ships inside the Webzicon UI repository, with the license each piece is distributed under, so the development team and anyone redistributing the library can see what is not mine and under what terms it is included. The library has no runtime dependencies, so this list is short; the maintainer-only tooling is listed separately in `dependencies.md`.

## Heroicons

The outline icons drawn inline as SVG paths in `build/docs.mjs`, `docs/src/shell.html`, `showcase.html`, and `index.html`, the eye, eye-slash, calendar and chevron drawn as masks for the password toggle and the date picker in `src/components.css`, and the glyphs in the optional icon stylesheet `webzicon-icons.css`, come from [Heroicons](https://heroicons.com) by Tailwind Labs, which is distributed under the MIT License. `webzicon-icons.css` is generated from Heroicons 2.2.0 by `build/icons.mjs` and carries this notice in its header, so it stays with the file wherever a consumer copies it. The paths are embedded so that the library, the documentation site, and the showcase stay dependency-free; the notice below is reproduced as the license requires.

```text
MIT License

Copyright (c) Tailwind Labs, Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Tailwind CSS color palette

The color values of the library's palette primitives (`tokens/primitives/color.json`, emitted as `--gray-50` to `--orange-950` in `webzicon-ui.css`) are the default color palette of [Tailwind CSS](https://tailwindcss.com) version 3, also by Tailwind Labs and distributed under the MIT License. The original nine hues follow it, and the twelve added on 10/26/2026 (slate, zinc, stone, orange, yellow, lime, emerald, cyan, sky, purple, fuchsia, pink) were copied from it. Only the color values are used, not Tailwind's code. The MIT notice reproduced under Heroicons above, which carries the same copyright holder, covers them.

## Lucide

The glyphs in `webzicon-icons.css` that Heroicons does not draw (83 of them, marked `"source": "lucide"` in `icons/icons.json`) come from [Lucide](https://lucide.dev), version 1.84.0 of the `lucide-static` package, which is distributed under the ISC License; the Lucide icons derived from the Feather project are also under the MIT License. `build/icons.mjs` redraws these glyphs at a 1.5px stroke and copies Lucide's LICENSE file, reproduced below, into the stylesheet header verbatim.

```text
ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

---

The following Lucide icons are derived from the Feather project:

airplay, alert-circle, alert-octagon, alert-triangle, aperture, arrow-down-circle, arrow-down-left, arrow-down-right, arrow-down, arrow-left-circle, arrow-left, arrow-right-circle, arrow-right, arrow-up-circle, arrow-up-left, arrow-up-right, arrow-up, at-sign, calendar, cast, check, chevron-down, chevron-left, chevron-right, chevron-up, chevrons-down, chevrons-left, chevrons-right, chevrons-up, circle, clipboard, clock, code, columns, command, compass, corner-down-left, corner-down-right, corner-left-down, corner-left-up, corner-right-down, corner-right-up, corner-up-left, corner-up-right, crosshair, database, divide-circle, divide-square, dollar-sign, download, external-link, feather, frown, hash, headphones, help-circle, info, italic, key, layout, life-buoy, link-2, link, loader, lock, log-in, log-out, maximize, meh, minimize, minimize-2, minus-circle, minus-square, minus, monitor, moon, more-horizontal, more-vertical, move, music, navigation-2, navigation, octagon, pause-circle, percent, plus-circle, plus-square, plus, power, radio, rss, search, server, share, shopping-bag, sidebar, smartphone, smile, square, table-2, tablet, target, terminal, trash-2, trash, triangle, tv, type, upload, x-circle, x-octagon, x-square, x, zoom-in, zoom-out

The MIT License (MIT) (for the icons listed above)

Copyright (c) 2013-present Cole Bemis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Simple Icons (brand logos)

The brand logos in the optional stylesheet `webzicon-brands.css` come from [Simple Icons](https://simpleicons.org), version 16.39.0 of the `simple-icons` package, released under CC0 1.0 Universal (a public domain dedication, so no notice is required). Three of the logos the library includes record an attribution license of their own, credited here and in the stylesheet header:

- Git logo, from https://git-scm.com/community/logos, licensed CC BY 3.0 (https://creativecommons.org/licenses/by/3.0/).
- Android logo, from Google's Android visual identity guidelines, licensed CC BY 3.0 (https://creativecommons.org/licenses/by/3.0/).
- Angular logo, from https://angular.dev/press-kit, licensed CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).

Every brand logo is a trademark of its owner. The licenses above cover the drawings only; they grant no right to use a brand, and each brand's own guidelines apply. The documentation's Brand Logos page links each brand's guidelines.

## Atkinson Hyperlegible Next (reading font)

The optional Hyperlegible reading font in `fonts/` is [Atkinson Hyperlegible Next](https://github.com/googlefonts/atkinson-hyperlegible-next), designed for the Braille Institute of America. It ships as four WOFF2 files (Latin and extended Latin, upright and italic, each a variable font covering weights 200 to 800) taken from Google Fonts on 12/04/2026. It is licensed under the SIL Open Font License, version 1.1, whose full text ships beside the files as `fonts/OFL.txt`:

Copyright 2020-2024 The Atkinson Hyperlegible Next Project Authors (https://github.com/googlefonts/atkinson-hyperlegible-next).

The license lets the font be bundled and redistributed with software, provided the license text travels with it and the font itself is not sold on its own. `theme.js` loads these files only when a reader chooses the Hyperlegible reading font.

## Everything else

The design tokens, components, behavior layer, documentation, page templates, the social preview image (generated from `docs/src/social-preview.svg`), and the people photographs in `images/people/` (generated for this project with ElevenLabs, of people who do not exist) are original work released under the MIT License in `LICENSE`. No code from other component libraries is copied. Apart from the optional reading font above, no fonts are bundled; the stylesheet uses the system font stack.
