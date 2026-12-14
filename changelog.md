# Changelog

This file records every notable change to Webzicon UI from the first public release on, so you
can see what changed between versions without reading the git history. The project uses
semantic versioning (major.minor.patch). Changes that are not released yet sit under
`## In progress` at the top; a release turns that heading into `## 1.1.0, released mm/dd/yyyy`
and opens with a one-line summary in a quote, which the documentation's Changelog page lists in
its table of earlier releases.

## In progress

### Fixed

- **Back to Top.** A button inside a scrolling panel with `data-back-to-top-reveal="up"` no
  longer comes back by itself at the end of the panel. Hiding it shortened the panel, and the
  browser moving the scroll position to fit looked like scrolling up.

## 1.0.0, released 12/13/2026

> The first public release: 94 documented components, light, dark and high-contrast themes, and
> no dependencies or build step.

Webzicon UI was built and used privately before this release, in my own applications, and this
repository starts at 1.0.0. From here on every change is recorded below and every release is a
tagged version.

### Added

- **The library.** `webzicon-ui.css`, the optional behavior script `webzicon-ui.js` with its
  TypeScript types, and the optional `theme.js`, each readable and minified. The `packages/`
  folder splits the library into a core and optional packages for an application that wants to
  load less.
- **Themes and tokens.** Light, dark and high-contrast themes that meet WCAG 2.1 AA, six
  accents, button styles and text sizes, all built from design tokens (CSS custom properties).
  The page follows the system's light or dark setting without any script.
- **Icons.** 307 interface icons and 69 brand logos in `webzicon-icons.css` and
  `webzicon-brands.css`.
- **The documentation site.** A page for every component with live examples, when to use it and
  when not to, keyboard and screen-reader behavior, and a reference generated from the source;
  page templates for whole screens; and a theme generator.
