# Webzicon UI Dependencies

This document lists everything Webzicon UI depends on, so the development team knows what each piece is for and under which license it ships. The short version is that consumers depend on nothing: the library ships as plain CSS and optional vanilla JavaScript, and every package below is maintainer-only tooling. Version specs come from `package.json`; installed versions and licenses were read from `node_modules` on 10/07/2026.

## Runtime dependencies

None. `webzicon-ui.css`, `webzicon-ui.js`, `theme.js`, and the standalone In-Page Nav in `dist/` have no third-party runtime dependencies, which is the library's central design decision. `package.json` declares no `dependencies` block. The optional reading font in `fonts/` (below) is a bundled asset, not a package: `theme.js` loads it from the application's own server only when a reader picks it.

## Development dependencies

| Name | Version spec | Installed | Purpose | License |
| --- | --- | --- | --- | --- |
| `style-dictionary` | ^5.5.2 | 5.8.0 | Builds the W3C DTCG design tokens into the theme, accent, style, and recipe blocks of `webzicon-ui.css` (`build/build.mjs`) | Apache-2.0 |
| `stylelint` | ^18.2.0 | 18.2.0 | Lints `src/**/*.css` and `docs/docs.css` | MIT |
| `stylelint-config-standard` | ^41.1.0 | 41.1.0 | The standard stylelint rule set | MIT |
| `eslint` | ^10.16.0 | 10.16.0 | Lints the hand-written JavaScript (`webzicon-ui.js`, `theme.js`, the docs scripts, `build/`, `tests/`) through `eslint.config.mjs` | MIT |
| `@eslint/js` | ^10.0.1 | 10.0.1 | ESLint's recommended rule set | MIT |
| `globals` | ^17.15.0 | 17.15.0 | The browser and Node global names, so ESLint knows which globals each file may use | MIT |
| `@playwright/test` | ^1.65.2 | 1.65.2 | Runs the accessibility, contract, and keyboard tests; also renders the social preview image (`build/social.mjs`) | Apache-2.0 |
| `@axe-core/playwright` | ^4.14.1 | 4.14.1 | axe-core accessibility checks on every docs page and the showcase, in every theme | MPL-2.0 |
| `serve` | ^14.2.6 | 14.2.8 | Static server for the tests (port 4517) and for browsing the docs locally | MIT |
| `heroicons` | 2.2.0 (exact) | 2.2.0 | Primary source glyphs for `webzicon-icons.css`; `build/icons.mjs` reads `24/outline/*.svg` and refuses to build if the installed version differs from the pin in `icons/icons.json` | MIT |
| `lucide-static` | 1.84.0 (exact) | 1.84.0 | Second source glyphs for `webzicon-icons.css`, used only for meanings Heroicons does not draw; `build/icons.mjs` reads `icons/*.svg`, redraws them at Heroicons' 1.5 stroke, and checks the same pin | ISC (Feather-derived icons MIT) |
| `esbuild` | ^0.28.2 | 0.28.2 | Minifies every shipped script into its `.min.js` (`build/minify.mjs`, also used by `build/packages.mjs`), with syntax lowering off so the output runs exactly where the source does | MIT |
| `lightningcss` | ^1.33.0 | 1.33.0 | Minifies every shipped stylesheet into its `.min.css`, keeping `/*!` license notices and leaving modern syntax (layers, `:has()`, `@starting-style`) untouched | MPL-2.0 |
| `postcss` | ^8.5.34 | 8.5.34 | Runs Autoprefixer over the assembled stylesheets (`build/prefix.mjs`) and adds the system dark twins (`build/system-dark.mjs`), keeping every comment and the readable formatting | MIT |
| `autoprefixer` | ^10.7.1 | 10.7.1 | Adds the `-webkit-` prefixes the browser floor in `package.json`'s `browserslist` still needs (masks, `user-select`, `backdrop-filter`) to the readable stylesheets | MIT |
| `browserslist` | ^4.29.6 | 4.29.6 | Reads the browser floor from `package.json` for Lightning CSS, so the minifier keeps the prefixes instead of merging them away | MIT |
| `typescript` | ^7.0.2 | 7.0.2 | Compiles a strict consumer and a misuse sample against the generated `webzicon-ui.d.ts` in `tests/types.spec.mjs`; the declarations themselves are written by `build/types.mjs` without it | Apache-2.0 |
| `simple-icons` | 16.39.0 (exact) | 16.39.0 | Brand logos for `webzicon-brands.css`; `build/icons.mjs` and `build/docs.mjs` read each brand's path, title, official color, source, guidelines and license from its JavaScript entry, and the build refuses any license outside `allowedLicenses` in `icons/brands.json` | CC0-1.0 (three included logos CC BY) |

esbuild and Lightning CSS produce the minified files: minifying halves the shipped weight, and both are fast, well established and used only by the maintainer build, so consumers still need no tooling. I chose Lightning CSS over esbuild's own CSS minifier because it keeps the library's modern CSS exactly as written when no browser targets are set.

PostCSS, Autoprefixer and browserslist are there because unprefixed masks draw every icon as a solid square on Chrome and Edge 111 to 119, which are inside the stated browser floor. The sources stay standard CSS; the build adds exactly the prefixes the floor in `package.json` needs, and a release test checks that every mask has its twin. Autoprefixer is the mainstream tool for this and keeps the readable files readable, which Lightning CSS alone would not, since it reformats and drops comments.

TypeScript is used only to test the generated declarations, so the build still writes them with plain Node, and consumers need no TypeScript unless their own app uses it.

I chose Style Dictionary because the tokens are authored in the W3C DTCG format and it is the mainstream tool that builds that format to CSS. I deliberately avoided a Markdown library for the changelog page and a CSS framework for the components, because a project whose argument is having no dependencies should not add them for convenience.

## Required tools

| Tool | Version | Why |
| --- | --- | --- |
| Node.js and npm | 22.22 or later (stylelint 18 needs it); CI runs 26, the current LTS | Runs the build, lint, and test scripts |
| Playwright Chromium, Firefox and WebKit | Match `@playwright/test` | Headless browsers for the tests, which run in all three engines, and Chromium for the social image; install with `npx playwright install chromium firefox webkit` |
| Git and GitHub | Current | Source control and CI |
| Wrangler (Cloudflare's CLI) | Latest, through `npx` | Only for the one-time Pages project setup in `maintainer_guide.md`; the deploy workflow runs it through `cloudflare/wrangler-action`. Not a project dependency. |

## External services and APIs

| Service | Used by | Purpose |
| --- | --- | --- |
| GitHub Actions | `.github/workflows/ci.yml`, `.github/workflows/pages.yml` | CI (build-drift check, stylelint, ESLint, Playwright and axe on Node 26, build and lint on `ubuntu-latest`, tests on `windows-latest` in one job per engine because the layout tests measure text against the Windows system font) and the docs deployment (which calls CI for its gates, then uploads from `ubuntu-latest`) |
| GitHub Dependabot | `.github/dependabot.yml` | Opens weekly update pull requests for the npm tooling and for the actions the workflows use. Minor and patch updates arrive grouped; stylelint and ESLint each arrive as one family, since their packages only install together; the pinned icon sets are skipped, because they are upgraded by hand with `icons/icons.json` |
| Cloudflare Pages | `pages.yml`, `_site/_headers` | Hosts the public site at `https://ui.webzicon.com` and sends its security headers. Chosen over GitHub Pages because it can set those headers and keeps the site on the Webzicon domain. The workflow signs in with the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repository secrets, limited to Pages. |
| GitHub private vulnerability reporting | `SECURITY.md` | Receives security reports |
| ElevenLabs image generation | `images/people/` (made once, by hand) | Generated the six people photographs the docs and the templates show, so the examples have realistic faces without photographing anyone or licensing stock images. Not used by the build, the tests or the library. Under ElevenLabs' terms the account holder keeps the rights in its output. |
| jsDelivr CDN | Install snippet in `index.html` | An optional way for consumers to load a tagged release of `webzicon-ui.css`; the library itself never loads anything from it |

The workflows use the standard GitHub actions `actions/checkout@v7` and `actions/setup-node@v7`, on the Node 24 runtime, and the deploy workflow uses `cloudflare/wrangler-action@v4`, Cloudflare's own action, to upload `_site/` with Wrangler 4. The only secrets are the two deploy secrets above, held by GitHub and read only by the manual deploy workflow; the build and the library use none.

## Known advisories

As of 1.0.0, Lucide and Simple Icons are held one release behind on purpose: an icon update redraws glyphs and can change the icon counts a release states, so it gets its own reviewed round after 1.0.0.

`npm audit` reports no advisories. `style-dictionary` 5.8.0, its latest release, reaches `glob` through `@bundled-es-modules/glob`, which only allows `glob` 13, and four moderate advisories in `glob` 13 and its `minimatch` 10 are fixed only in `glob` 14 and `minimatch` 11. An `overrides` entry in `package.json` gives that one package `glob` 14, which brings `minimatch` 11 with it; the build output is byte for byte the same. I remove the override once `@bundled-es-modules/glob` or `style-dictionary` moves to `glob` 14 on its own.

## Bundled third-party material

| Material | Where it is used | License | Notice |
| --- | --- | --- | --- |
| Heroicons (outline icon paths, by Tailwind Labs) | Inline SVG paths in `build/docs.mjs`, `docs/src/shell.html`, `showcase.html`, and `index.html`; 224 glyphs generated into `webzicon-icons.css` | MIT | `third_party_notices.md`, and the header of `webzicon-icons.css` |
| Lucide (outline icons, by Lucide Icons and Contributors) | 83 glyphs generated into `webzicon-icons.css` | ISC; icons derived from Feather are also MIT | `third_party_notices.md`, and the header of `webzicon-icons.css` |
| Atkinson Hyperlegible Next (the Hyperlegible reading font, Braille Institute of America) | Four WOFF2 files in `fonts/` (Latin and extended Latin, upright and italic, variable 200 to 800; 33 KB for the Latin upright file), registered by `theme.js` when a reader picks it | SIL Open Font License 1.1 | `fonts/OFL.txt`, and `third_party_notices.md` |
| Simple Icons (brand logos) | 69 logos generated into `webzicon-brands.css` | CC0, with Git and Android under CC BY 3.0 and Angular under CC BY 4.0; every logo is a trademark of its owner | `third_party_notices.md`, and the header of `webzicon-brands.css` |

The icons are the only third-party content that ships inside the repository. The people photographs in `images/people/` are not third-party material: they are images I generated for this project with ElevenLabs, of people who do not exist, cropped to 128 pixels and saved as WebP. They ship with the site, not with the library. Heroicons is pinned to an exact version, rather than a caret range like the other tools, because its glyphs ship to consumers: a new upstream release must be a deliberate change that rebuilds and re-tests the icon set, never a side effect of `npm install`. The same exact pinning applies to Lucide. I chose Heroicons as the primary set because its outline set is drawn on one 24px grid with one stroke width, which keeps a row of icons visually even, it covers the database and admin vocabulary that application screens need, and its MIT license allows redistribution with a short notice. I added Lucide as a second source only for meanings Heroicons does not draw (developer, editor, weather, and a few everyday glyphs): it uses the same 24px grid with round caps and joins, its ISC license is as permissive as MIT, and the build redraws its glyphs at Heroicons' 1.5 stroke so the two families sit together. I chose Simple Icons for the brand logos because it is the one maintained, permissively licensed set of single-color brand marks, it records each brand's official color, source, guidelines and license as data the build can check, and it removes logos when an owner objects, which keeps the library on the right side of the brands it ships. I chose Atkinson Hyperlegible Next as the one bundled reading font because it was designed to keep every letter distinct (I, l and 1; O and 0), which is the legibility trait reading research supports most clearly, because its variable files cover every weight the components use in about 33 KB, and because the Open Font License allows it to ship with the library; the font files are copied from Google Fonts rather than an npm package so they are fixed and re-fetched only deliberately, like the pinned icons. The social preview image is generated from my own `docs/src/social-preview.svg`, and no other fonts are bundled.

## Related packages

The React wrapper for the In-Page Nav, `@webzicon/progress-nav-scrollspy`, is a separate package with its own TypeScript build. It imports `dist/webzicon-toc.esm.js` and is not a dependency of this project.
