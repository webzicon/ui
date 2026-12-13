# Contributing

This document explains how Webzicon UI is built and what kinds of contribution
are likely to be accepted. It is written for two audiences: people outside Webzicon who want
to help, and Webzicon developers who will maintain this after the people who started it have
moved on to something else. The second audience is the reason parts of it are more detailed
than a contribution guide usually is.

## Read this first

This library has a specific and fairly opinionated design philosophy. It is not a community
design system and we are not trying to turn it into one. Every component here exists because
a real project needed it, was designed against a written rationale, and carries documentation
explaining not just how it works but when *not* to use it.

That means the most valuable outside contribution is usually **a bug report or a considered
argument**, not code. A pull request adding a component is likely to be declined — not
because it is bad, but because a component that arrives without the reasoning behind it does
not match what is already here, and that reasoning is the actual product.

Please open an issue before writing any non-trivial code. We would much rather say "no" in a
comment than in a review of work already done.

## What is genuinely welcome

- **Bug reports.** Especially anything that reproduces on a platform we do not have. Several
  defects here have only ever appeared on Linux, so a report from a different environment is
  disproportionately valuable.
- **Accessibility problems.** The library makes strong accessibility claims and should be
  held to them. If something is announced badly, unreachable by keyboard, or fails at 200%
  zoom, we want to know even if you cannot say what the fix is.
- **Documentation corrections.** Anything inaccurate, out of date, or that taught you the
  wrong thing. A recent example: the Badges page documented a class as doing something it did
  not do, and the copyable sample propagated the mistake.
- **Disagreements with a decision.** `design_philosophy.md` records the reasoning behind most
  of what is here, and `changelog.md` records why each change since 1.0.0 was made. If a decision looks wrong from outside, say so.
- **Small, focused fixes** where the right behavior is not in question.

## What will probably be declined

- New components without prior discussion.
- Adding a build step, a framework, or a runtime dependency. Having none of those is the
  point of the project, not an accident of its youth.
- Utility classes. There is a deliberately small set of layout helpers and no intention of
  growing it into a utility framework — that path was evaluated and rejected.
- Reformatting, renaming, or restructuring for its own sake.
- Anything that widens the browser support floor without a stated reason.

## How the project is put together

Two things will trip you up if you do not know them.

**The stylesheet is generated.** `webzicon-ui.css` is committed but assembled by the build
from `tokens/` (W3C DTCG JSON) and `src/components.css`. Never edit it directly; edit the
source and run `npm run build`. The same is true of the documentation: the pages under
`docs/pages/` are generated from `docs/src/pages/` and `docs/src/manifest.json`.

**The build refuses more than it warns.** Several classes of mistake that have shipped at
least once are now build failures rather than review comments — a `var()` with no definition
and no fallback, a size modifier with no note, a custom property with no tier, an API entry
with no description, a structural rule broken in a generated page. If the build stops, read
the message; it is trying to tell you something specific.

## Getting set up

The library has no runtime dependencies. Everything installed here is build and test tooling.

```bash
npm ci
npm run build
npm run lint
npx playwright test
```

`npm ci` installs exactly what the lockfile specifies. `npm run build` regenerates the
stylesheet, the standalone bundles, the packages and every documentation page, and exits
non-zero if any of its guards fail. `npm run lint` runs stylelint over the hand-written CSS and ESLint over the hand-written
JavaScript. The docs, comments and Markdown use American spelling (color, behavior, center),
and the build fails with the file and line of any British form it finds.
`npx playwright test` runs the whole suite in Chromium, Firefox and WebKit: axe against every
documentation page in light and dark (and a subset in high contrast), component behavior
contracts, contrast assertions for every accent, and a runtime sweep for JavaScript errors. On
an ordinary machine, run one engine at a time with `--project=chromium --workers=4` and so on;
all three at once can time out tests that pass on their own.

To look at your changes, serve the repository root and open the documentation:

```bash
npx serve -l 4173 .
```

Then visit `http://localhost:4173/docs/index.html`. There is also a standalone component
showcase at `http://localhost:4173/showcase.html`.

## Before you open a pull request

- [ ] `npm run build` succeeds and you have committed the regenerated output.
- [ ] `npm run lint` is silent.
- [ ] `npx playwright test` passes in full — not just the tests you think are relevant.
- [ ] `changelog.md` has an entry under `## In progress`.
- [ ] You checked the change in all three themes: light, dark, and high contrast.
- [ ] You checked it with the keyboard alone.
- [ ] If you added a component, class, custom property or JavaScript API, you documented it.
      The build will usually force this, but not always.

Two habits that have caught real bugs here and are worth adopting: **verify names against the
source rather than from memory** — invented token and class names have shipped more than once
— and **do not assert equality between something we style and something the browser styles**,
because the browser's font metrics differ by platform and the test will pass locally and fail
in CI.

---

# For Webzicon maintainers

Everything above applies to you too. This section is the part that does not fit in a public
contribution guide: what to preserve, and where the reasoning lives.

## What makes this library good, and what would erode it

The components are ordinary. What is not ordinary is that every one of them was designed
before it was built, documented with its own limitations, and checked by something automatic
rather than by somebody remembering. That is the whole of the value, and it is also the
easiest thing to lose, because each individual shortcut looks harmless.

The three failure modes to watch for, in order of likelihood:

1. **Adding a component because another library has one.** Breadth is not the goal and never
   was. Open an issue describing the need before proposing an addition, because the
   argument may already have been had, and the changelog records what was declined and why.
2. **Documenting how something works without documenting when not to use it.** Every page
   here answers both. A page that only answers the first is half-written, and the half it
   skipped is the half that made the documentation worth reading.
3. **Weakening a guard to get a change through.** If a build gate is in your way, the
   question is whether the gate is wrong, not whether it can be bypassed. Every one of them
   exists because the class of bug it catches shipped at least once.

## Where the reasoning is written down

Read these before making a significant change. They are in the repository specifically so
that the reasoning outlives the people who had it.

| File | What it holds |
|---|---|
| `changelog.md` | Every release since 1.0.0, newest first, with the reason for each change; work not yet released sits under `## In progress` at the top. Each release opens with a one-line summary written as a quote (`> ...`) under its heading, which the docs list in a table at the top of the Changelog page; the build fails when a release has none, when it runs past 200 characters, or when it names another app's request number. |
| `maintainer_guide.md` | Step-by-step maintenance procedures: cutting a release, adding a component, changing a token, deprecating a name, the icon and brand sets, tool updates, and what to do when the build stops. |
| `design_philosophy.md` | Why the library is semantic rather than utility-first, and the component, variant and application-class model. |

## Adding a component

The process is deliberately slow, in this order:

1. **Establish the need.** A real project has to want it. Open an issue with the argument
   if there is not one already.
2. **Design before building.** Decide the markup, the accessibility model, the keyboard
   interaction and the failure cases first. The accessibility model is not something to
   retrofit; almost everything difficult here was difficult because of it.
3. **Build the CSS in `src/components.css`**, semantic tokens only. A component that
   hard-codes a color works in one theme and silently breaks in the other two, and no test
   will tell you.
4. **Add behavior to `webzicon-ui.js` only if it genuinely needs it.** A component that
   works without JavaScript should not have any. Follow the existing initializer pattern and
   register it on `window.WebziconUI`.
5. **Write the documentation page** in `docs/src/pages/` and register it in
   `docs/src/manifest.json`. Every component page follows one template, which the build checks:
   a "When to use" section right after the opening description (when to choose this component
   and what to use instead), an "Accessibility" section, and a classes table or a JavaScript
   reference, both of which the build generates. Match the surrounding prose style rather than
   writing a reference manual. If the generated classes table puts a class on the wrong page,
   pin it in `docs/src/class-homes.json`.
6. **Fill in whatever the build demands** — API notes, anatomy descriptions, size notes,
   token tiers. If the build stops, it has found something you skipped.
7. **Write the tests.** At minimum a behavior contract; axe coverage comes free with the
   page.
8. **Record the decision** in `changelog.md`, including anything that turned out to be
   harder than expected. Future maintainers will read that entry, not the diff.

To add or change an **icon**, follow `maintainer_guide.md` instead: an icon is one line in
`icons/icons.json` and the normal build, not a new component.

## Maintaining the guards

The build gates live in `build/`: `api.mjs` (JavaScript API coverage), `anatomy.mjs`
(component part descriptions), `structure.mjs` (structural containment), `sizes.mjs` (the
size scale), `tokens.mjs` (token tiers), and the `var()` resolution guard inside `build.mjs`.

When you add or change one, **verify it fires by breaking the thing it exists to catch.**
This has twice found a defect in the guard rather than in the code — most recently a token
classifier that missed any custom property defined inside a single-line rule, which meant one
property had been escaping classification entirely. A guard that has never been seen to fail
is not yet evidence of anything.

## Writing style

The documentation is prose in a direct voice, not bullet lists. It explains when not to use a
component as much as how to use one, and it is honest about limitations rather than quiet
about them. If what you are adding reads like a reference manual and its neighbors read like
an explanation, it is the wrong shape.

Every Markdown document opens the same way: a title, a short description, and a metadata
block with the project, author, version and dates. Follow the existing files, and raise the
version and the last-updated date when you change one.

## License and ownership

By contributing, you agree that your contribution is licensed under the same terms as the
project — see `LICENSE`. Please only submit work you have the right to submit.

Everyone taking part follows `CODE_OF_CONDUCT.md`. Support expectations are in `SUPPORT.md`.
Contributing does not create an obligation on either side.
