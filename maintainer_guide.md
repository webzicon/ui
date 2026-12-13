# Maintainer Guide

This guide is the hands-on manual for updating and maintaining the Webzicon UI. It explains how the build fits together and walks through the recurring maintenance tasks step by step: cutting a release, adding a component, changing a token, deprecating a name, handling a request from an application, updating the tools, finding why the docs build stopped, and the icon and brand sets. `CONTRIBUTING.md` explains the reasoning behind the library and what a good change looks like; this guide is the procedure you follow once you know what you are changing.

## Contents

1. [How the build fits together](#how-the-build-fits-together)
2. [Packages: adding a component section](#packages-adding-a-component-section)
3. [Cutting a release](#cutting-a-release)
4. [Deploying the site](#deploying-the-site)
5. [Adding a component](#adding-a-component)
6. [Changing a design token](#changing-a-design-token)
7. [Deprecating or renaming a public name](#deprecating-or-renaming-a-public-name)
8. [Handling a request from an application](#handling-a-request-from-an-application)
9. [Updating the tools](#updating-the-tools)
10. [When the docs build stops](#when-the-docs-build-stops)
11. [The icon set at a glance](#the-icon-set-at-a-glance)
12. [Adding an icon](#adding-an-icon)
13. [Choosing the source: Heroicons first, Lucide for the gaps](#choosing-the-source-heroicons-first-lucide-for-the-gaps)
14. [Naming an icon](#naming-an-icon)
15. [Renaming or retiring an icon](#renaming-or-retiring-an-icon)
16. [Upgrading an icon source](#upgrading-an-icon-source)
17. [Glyphs neither source has, and brand logos](#glyphs-neither-source-has-and-brand-logos)
18. [Maintaining the brand logos](#maintaining-the-brand-logos)
19. [When the icon build stops](#when-the-icon-build-stops)
20. [Checklist for any icon change](#checklist-for-any-icon-change)

## How the build fits together

Consumers of the library never run a build: they copy committed files. Every generated file is therefore committed, and CI rebuilds from a clean clone and fails if anything differs, so a source change and its generated output always travel in the same commit. The commands below are shown in Git Bash form, the same as the README, and run from the repository root.

```bash
npm run build
```

This one command runs six scripts in order. `build/build.mjs` assembles the design tokens and `src/components.css` into `webzicon-ui.css`, with every rule in a cascade layer. `build/icons.mjs` turns `icons/icons.json` and the pinned icon packages into `webzicon-icons.css`, `webzicon-icons.json` and `webzicon-brands.css`. `build/standalone.mjs` builds the standalone In-Page Nav into `dist/`. `build/minify.mjs` writes a `.min` version of every shipped file. `build/packages.mjs` splits the all-in-one files into `packages/` (see [Packages: adding a component section](#packages-adding-a-component-section)). `build/docs.mjs` runs last, because the landing page reports core's measured size from `packages/`; it generates the documentation pages, the search index, the sitemap, and the landing page, and validates links, the manifest, and every JavaScript hook. Each page's Package line comes from the `package` and `alsoUses` fields in `docs/src/manifest.json`, and the build fails if one names a package that does not exist. Each script prints a summary line; you know the build worked when they all appear and the command ends without an error.

```bash
npm run lint
npm test
```

`npm run lint` runs stylelint over the hand-written CSS and ESLint over the hand-written JavaScript, and prints nothing when it is clean. `npm test` starts a static server on port 4517 and runs the whole Playwright suite in Chromium, Firefox and WebKit: axe accessibility checks on every docs page in light and dark, component contracts, the lifecycle, teardown and package tests, and the size budget. It ends with a pass count; anything other than "passed" with no failures means the change is not ready. Three engines take three times as long, so while you work, run one with `npx playwright test --project=chromium --workers=4`, and run all three before you commit. On this machine keep `--workers=4`: more workers time out when other heavy applications are open.

## Packages: adding a component section

The library ships twice: as the all-in-one `webzicon-ui.css` and `webzicon-ui.js`, and split into `packages/webzicon-core.*` plus optional packages. The split is made from the all-in-one files, by section heading (the `/* ==========  NAME  ========== */` lines in `src/components.css` and `webzicon-ui.js`). `build/packages.json` lists which headings belong to which optional package; every heading it does not list belongs to core.

So when you add a component, decide where it belongs. If almost every application will use it, do nothing and it lands in core. If it is specialized or heavy, add its CSS heading to the right package's `css` list and its script heading to the `js` list, exactly as written in the source. A new package is a new entry with an `id`, a `title` and a `description`, which the Installation page's package table picks up automatically.

The build refuses a split that would break at runtime. It stops if a listed heading does not exist, if a heading is listed twice, if one package uses a function another package declares (unless the first lists the second under `requires`), if core uses a package's function, or if a package relies on a core variable that core reassigns (a package gets a copy, not the shared value, so share it through a function instead). When it stops, the message names the function and both packages. The usual fix is to move a small shared helper into core, as `svgEl` was, or to declare the dependency. The package tests then check that the packages behave and render exactly like the all-in-one files, and the size budget checks that no file grew past its limit; raise a budget in `tests/size-budget.spec.mjs` only deliberately, with a reason in the changelog.

## Cutting a release

A release is a version number, a changelog entry and a tag, and nothing is released until all three agree. The library follows semantic versioning: the patch number for fixes that change nothing else, the minor number for anything added (a new component, option or event) or anything that looks different, and the major number for anything removed or renamed, which only happens after the old name has worked as a deprecated alias for the whole of the previous major version. Before you start, the work for the release is committed, CI is green on `main`, and the `## In progress` section of `changelog.md` holds every change since the last tag.

First, set the new version in `package.json` and its lockfile without letting npm commit or tag anything:

```bash
npm version 1.1.0 --no-git-tag-version
```

The `--no-git-tag-version` flag matters: without it, npm makes its own commit and tag, which skips the changelog and the checks below. Replace `1.1.0` with the version you chose. Afterwards `package.json` and `package-lock.json` show the new number and nothing else has changed.

Next, turn the changelog's `## In progress` heading into the release. Rename it to `## 1.1.0, released 01/20/2027` with the version and the date you release (month, day and year, each with its leading zero), and put a new empty `## In progress` above it. The build reads exactly these two forms, so it stops on any other heading, on a date that does not exist, and on a release that is not newer than the one below it. Directly under the release heading, write the one-line summary as a quote (`> ...`): what the release adds and anything that looks or works differently, in at most 200 characters and without other apps' request numbers. Below the summary, a short paragraph says whether an application can upgrade without changes and, if not, what it has to change. Then set the **Version** line in the header of `changelog.md` and of `README.md` to the new number, since both mirror `package.json`. Finally, open `roadmap.md` and take out anything under Planned or Requested that this release delivers, since the Changelog page shows the roadmap right after the release and a delivered item would read as still to come.

Now build and check everything, because the version is stamped into the banners of the shipped files, the packages, the standalone In-Page Nav and the documentation:

```bash
npm run build
npm run lint
npx playwright test --project=chromium --workers=4
npx playwright test --project=firefox --workers=2
npx playwright test --project=webkit --workers=4
```

The build fails if the summary is missing or too long, and `tests/release.spec.mjs` fails if `package.json` and the newest changelog release disagree. Each test run ends with a pass count and no failures. Look at the Changelog page in the docs once: the new release is under Latest release at the top, In progress says nothing has changed since it, and the release before it has moved into the Earlier releases table.

Then commit everything the build changed in one commit whose message names the release (for example, "Released 1.1.0, which adds …"), tag that commit and push both:

```bash
git tag v1.1.0
git push origin main v1.1.0
```

The tag name is the version with a leading `v`, which is what the jsDelivr install line on the Installation page expects. After the push, check that CI passed on the tagged commit:

```bash
gh run list --limit 3
```

The newest run for `main` should say "completed" and "success". If it failed, fix the cause in a new commit and tag a patch release; never move a tag that has been pushed, because an application may already pin it.

Last, tell the applications that use the library. The summary line and the upgrade paragraph are the notes they need, and anything they must change in their own markup goes first. Publishing downloadable zips, an npm package and a CDN link is part of the release plan's last phase and is not done yet; when it is, the steps join this section.

## Deploying the site

The public site (the landing page, the documentation, the showcase and the templates) lives at `https://ui.webzicon.com` on Cloudflare Pages. I chose Cloudflare over GitHub Pages because it lets the site send its own security headers and keeps the site on the Webzicon domain. A deploy is always a deliberate, manual act: `.github/workflows/pages.yml` runs only when I start it, and it repeats the whole build, lint and three-engine test run before it uploads anything. It runs those gates by calling `ci.yml`, so they are defined once: the build, drift check and lint on Ubuntu, then the tests on Windows in three jobs at once, one per engine, because the layout tests measure how text fits and were written against the Windows system font. A last job on Ubuntu builds again, checks the output matches, and uploads.

### One-time setup

The workflow needs a Cloudflare Pages project to upload to, a domain, and two repository secrets. I do this once, and none of the values ever go in a file.

First, create the project. Wrangler is Cloudflare's command-line tool; `npx` downloads and runs it without adding it to the project. The first command opens a browser so you can sign in to Cloudflare, and the second creates an empty Pages project named `webzicon-ui` whose production branch is `main`:

```powershell
npx wrangler login
npx wrangler pages project create webzicon-ui --production-branch main
```

Wrangler prints the project's `pages.dev` address when it succeeds. The name must stay `webzicon-ui`, because the workflow uploads to that name.

Next, attach the domain. In the Cloudflare dashboard, open Workers & Pages, choose `webzicon-ui`, open Custom domains, and add `ui.webzicon.com`. Because `webzicon.com` is already on Cloudflare, it adds the DNS record for you, and the domain shows as Active within a few minutes.

Then create the token the workflow signs in with. Under My Profile, API Tokens, create a custom token with the single permission Account, Cloudflare Pages, Edit, limited to your account. Copy it when it is shown, since Cloudflare shows it only once. Also copy the Account ID from the right-hand column of the account's home page.

Last, store both as repository secrets. GitHub CLI asks for each value at a prompt and does not echo it, so the token never lands in your shell history:

```powershell
gh secret set CLOUDFLARE_API_TOKEN
gh secret set CLOUDFLARE_ACCOUNT_ID
```

Each command prints a line saying the secret was set. `gh secret list` shows both names, never their values.

### Each deploy

Deploy from `main` after the work is committed and pushed and CI is green. The first command starts the workflow on `main`, and the second follows the run you just started until it finishes:

```powershell
gh workflow run pages.yml --ref main
gh run watch
```

The run takes as long as the slowest engine's test job on Windows, and ends with "completed" and "success". If it stops at "Verify the committed output matches a fresh build", a generated file was not committed; run `npm run build`, commit, push, and start it again. If it stops at the deploy step with an authentication error, the token has expired or lacks the Pages permission, and you replace it with `gh secret set CLOUDFLARE_API_TOKEN`.

To confirm the site is live with its headers, ask for the landing page's headers only. In PowerShell, write `curl.exe`, because plain `curl` is an alias for a different command there:

```powershell
curl.exe -sI https://ui.webzicon.com/
```

The response starts with `HTTP/1.1 200 OK` (or `HTTP/2 200`) and includes a `content-security-policy` line. Then open the site and a documentation page in a browser.

### What the host does differently

Cloudflare serves every page at its clean address and redirects the `.html` form there, so `/docs/buttons.html` becomes `/docs/buttons`. The repository's links keep `.html`, because that works on any server, but `build/stage.mjs` rewrites every link in the published copy to the clean form (`docs/buttons`, and `docs/` for `docs/index.html`), so a click never costs a redirect. On the published docs, `docs/docs.js` writes clean addresses into the address bar and loads page content from clean addresses too. The sitemap and canonical links use the same form. The test server on port 4518 serves clean addresses the same way, and `tests/static-site.spec.mjs` fails if a published page links an `.html` address or the docs take a redirect.

The staging step also writes `_site/404.html`, which Cloudflare shows with a 404 status for any address that matches no file, and gives every page a canonical link and the tags a link preview reads. Two pages are kept out of search instead: the not-found page and the starter template, which is a file to copy rather than a page to find.

The security headers come from `build/stage.mjs`, which writes them to `_site/_headers` (the file Cloudflare reads) and the same headers to `build/out/serve-site.json` for that test server. `tests/static-site.spec.mjs` opens every page under the policy and fails on any violation, so a page the policy would break fails here first. The policy still allows inline scripts and styles, because the documentation examples and the showcase carry inline handlers and style attributes. Moving those out is the step that a strict policy needs next.

## Adding a component

`CONTRIBUTING.md` gives the order and the reasoning: establish the need, design before building, CSS before script, then the page and the tests. The mechanics are these. The rules go in `src/components.css` under their own section heading (`/* ==========  NAME  ========== */`), using semantic tokens only; the build fails if a `var()` cannot resolve. If the component needs behavior, add an initializer to `webzicon-ui.js` under a matching heading, find its elements by a data attribute, register it in `init()` and expose any methods on `window.WebziconUI`. Decide whether it belongs in core or an optional package (see the section above).

The page goes in `docs/src/pages/<slug>.html` and gets an entry in `docs/src/manifest.json` in the right group. It needs a "When to use" section after the opening description, an "Accessibility" section, and at least one live example; the build generates the classes table, the JavaScript reference, the anatomy diagram and the code panels from what you wrote. Run `npm run build` and fill in whatever it asks for: notes in `docs/src/api-notes.json` for script entries, size notes for a component that takes a size, and a tier entry in `docs/src/token-notes.json` for any component-level custom property. Then add a behavior test in `tests/` for anything the script does; the accessibility tests cover the page automatically in light and dark. Record the addition under `## In progress` in the changelog.

## Changing a design token

The tokens live in `tokens/`: `primitives/` holds the raw scales, `semantic/` holds one file per theme (`light.json`, `dark.json`, `high-contrast.json`), and `accents.json` holds the accents. Components read only semantic tokens, so most changes are a semantic token's value in each theme file. A new semantic token must be defined in all three theme files, or the themes would disagree about what a component looks like.

After the change, run the build and the tests. The build rebuilds `webzicon-ui.css` and fails on any reference that no longer resolves. The tests check contrast for every theme and accent, so a color that drops below WCAG AA fails there, with the pair and the ratio in the message. Look at the affected components in all three themes in the docs before you commit. A semantic token is public, so renaming or removing one follows the deprecation steps below, and changing what one looks like is a visible change for the changelog.

## Deprecating or renaming a public name

Classes, data attributes, events and script methods are public: applications depend on them by name. A rename therefore keeps the old name working until the next major release and says so in four places. The code keeps the old name as an alias, with a comment that names the version it works until. For a renamed event, add the pair to `RENAMED_EVENTS` near the top of `webzicon-ui.js`, which fires the old name after the new one. The changelog entry for the release that adds the new name lists the old name, the new one and the major release that removes it, with a search that finds the old name in an application's code. `tests/naming.spec.mjs` gets a pattern for the old name, so the library's own pages never use it again. And the changelog entry says what to change.

Version 1.0.0 has no aliases. From here on, removing an alias is a breaking change and waits for the next major version, whose changelog entry lists it under "Removed" with what to change.

## Handling a request from an application

Applications that use the library send requests, sometimes with their own numbers. Before changing anything, decide whether the request is a library problem or an application one: a bug, a missing option or a gap in the docs belongs here, and a layout that only one screen wants usually belongs in the application's own CSS. When it belongs here, make the change in the library's own terms, not the application's, and add a test that would have caught it. The changelog entry may name the application's request number, so the two projects can match them, but the release's one-line summary must not. When the release is out, send the application its upgrade notes.

## Updating the tools

Dependabot opens pull requests each week for the npm tooling and the actions the workflows use (`.github/dependabot.yml`). Minor and patch updates arrive grouped. stylelint and ESLint each arrive as one family, because their packages only install together, and the pinned icon packages never arrive, because an icon upgrade is a deliberate change (see "Upgrading an icon source"). For each pull request, check it out locally, run `npm ci`, the build, lint and the three test engines, and merge it only when all pass. A major version can change lint rules or test behavior, so read its release notes first. A Playwright update also needs `npx playwright install chromium firefox webkit` afterwards, so the browsers match the new version. Record what changed in `dependencies.md` and the changelog.

## When the docs build stops

`build/docs.mjs` validates the whole site before it finishes, and when anything fails it prints "docs validation failed:" followed by one line per problem. The common ones are these. A broken link or anchor names the page and the target; fix the `href` or the `id`. "Orphan fragment" means a page exists in `docs/src/pages/` with no manifest entry. "No docs page demonstrates the … hook" or "documents WebziconUI.…" means the script gained something no page shows; add an example or a reference. A missing "When to use" or "Accessibility" section, or a page with neither a classes table nor a script reference, names the page. "Examples have no HTML/copy bar" means an example's markup could not be extracted. A British spelling names the file and line, and a changelog problem names the release. Earlier, the build may also stop with a single message for a missing README marker, an unknown package name in the manifest, or a class pinned to a page that does not exist in `docs/src/class-homes.json`.

If the build finishes but a page looks wrong, serve the site (`npm run stage`, then `npx serve -l 4600 _site`) and look at the page's source fragment in `docs/pages/`, which is exactly what the browser loads when you move between pages.

The staged site differs from the repository in three ways, all made by `build/stage.mjs`. Every docs page also gets its own file, `_site/docs/<slug>.html`: the shell with that page's content already in place, its own title, a description taken from the search index summary, and a canonical link built from `homepage` in `package.json`. Every `?page=` link becomes a link to those files. And every page links the `.min` files, with the docs' own script and styles minified. When a static page looks different from the same page reached by a link, compare `_site/docs/<slug>.html` with `docs/pages/<slug>.html`; `tests/static-site.spec.mjs` covers the usual causes. The site's address lives only in `homepage` (`https://ui.webzicon.com`), so moving the site to another address changes that one line; the host itself is described in [Deploying the site](#deploying-the-site).

## The icon set at a glance

The icon set lives in one optional stylesheet, `webzicon-icons.css`, which consumers link after `webzicon-ui.css`. Each icon is an empty element with two classes, for example `<span class="icon icon-table" aria-hidden="true"></span>`, and the stylesheet draws the glyph as a CSS mask filled with the current text color. That design is why an icon needs no JavaScript, works the same in every stack, follows the theme, and sizes with its text.

The glyphs come from two outline icon sets, both installed as exactly pinned development dependencies: Heroicons (`heroicons`, MIT) is the primary set, and Lucide (`lucide-static`, ISC, with an MIT notice for icons derived from Feather) supplies only the meanings Heroicons does not draw. The two sets are drawn on the same 24px grid with round caps and joins but for different stroke widths (Heroicons 1.5, Lucide 2), so the build redraws every glyph at a 1.5 stroke; that is what lets a Lucide icon sit evenly in a row of Heroicons.

Three files make up the source. `icons/icons.json` is the manifest and the single source of truth: it pins each source's package and version under `sources`, names the `defaultSource`, and lists every icon by group, each with a library `name`, the glyph file it comes `from`, an optional `source`, and a `label`. `build/icons.mjs` validates the manifest, redraws every glyph, and writes the stylesheet, copying each source's own LICENSE file into its header verbatim. `tests/icons.spec.mjs` and its fixture `tests/fixtures/icons.html` check the result, including a test that draws every icon beside its upstream original and requires the two to match. The Icons documentation page, `docs/src/pages/icons.html`, renders its gallery from the same manifest through the `{{ICON_GALLERY}}` placeholder, so the page can never disagree with the stylesheet. You never edit `webzicon-icons.css` by hand; the next build would overwrite the edit and CI would reject it first.

## Adding an icon

This is the common case, and it is one line of JSON plus the normal build.

First, find the glyph, looking in Heroicons before Lucide (the next section says why). Browse [heroicons.com](https://heroicons.com) with the "Outline" style selected, or [lucide.dev](https://lucide.dev), or list the installed files, which are the exact names the build accepts:

```bash
ls node_modules/heroicons/24/outline/
ls node_modules/lucide-static/icons/
```

Each file name without `.svg` is a valid `from` value; for example `cloud-arrow-up.svg` gives `cloud-arrow-up`. If either folder is missing, run `npm ci` first, because both packages are development dependencies.

Next, add an entry to the group in `icons/icons.json` where a reader of the Icons page would look for it. A Heroicons entry has three fields: `name` becomes the class (`icon-upload`), `from` is the file name, and `label` is the short caption shown under the icon in the gallery. A Lucide entry adds `"source": "lucide"`; without it the build looks in Heroicons. If the icon points along the line of text, as back, forward, undo and send do, add `"mirror": true` so it faces the other way in right-to-left text; leave it off for media controls and for pictures of things, which stay as drawn in every language.

```json
{ "name": "upload", "from": "arrow-up-tray", "label": "Upload" },
{ "name": "git-branch", "from": "git-branch", "source": "lucide", "label": "Branch" }
```

The order inside a group is the order on the Icons page, and the groups are the page's headings. A new group is just a new object in `groups` with a `title` and an `icons` array.

Then rebuild and test:

```bash
npm run build
npm test
```

The icon line of the build output shows the new totals per source, for example `webzicon-icons.css built (v1.0.0; 307 icons in 18 groups: 224 from heroicons@2.2.0, 83 from lucide-static@1.84.0; 150.2 KB)`. You do not write a test for the new icon. The icon tests read the manifest, so they check automatically that the stylesheet ships exactly the manifest's icons, that the new glyph matches its upstream original at the shared stroke width, that every source's license is in the header, and that the docs gallery shows it.

Finally, look at it. Serve the repository with `npx serve -l 4173 .`, open `http://localhost:4173/docs/index.html?page=icons`, and check the new icon in the gallery in both light and dark, beside its neighbors. A glyph that is technically valid can still be the wrong picture for its meaning, or look heavier or lighter than the icons around it, and only a person can judge that. Commit `icons/icons.json`, `webzicon-icons.css`, and the regenerated `docs/` files together, and add a line to the `## In progress` section of `changelog.md`.

## Choosing the source: Heroicons first, Lucide for the gaps

Use Heroicons whenever it draws the meaning, even if Lucide's version is slightly closer to the picture you had in mind. Heroicons is the house style, and a set that is mostly one family with a few careful additions looks deliberate; a set that alternates between families on a whim looks assembled. Reach for Lucide only when Heroicons has nothing that means the same thing, which today covers developer concepts (Git branches, commits, pull requests, webhooks), editor controls (headings 4 to 6, quote, drag handle, pin), weather, and a few everyday objects. When you do, check the new icon beside Heroicons ones of similar weight on the Icons page; a Lucide glyph with many fine details can look busier than the rest even at the shared stroke.

If both sets have a glyph for a meaning that is already in the library from Lucide, and Heroicons later adds one, switch the entry to Heroicons by removing `"source": "lucide"` and changing `from`. The class name stays the same, so no application changes.

## Naming an icon

An icon is named for what it means in an application, not for what it depicts: `icon-procedure`, not `icon-code-bracket`; `icon-job`, not `icon-clock`. The reason is maintenance. If a better glyph turns up later, you change one `from` value and every application that uses the icon gets the better drawing with no markup changes. A name that describes the drawing would force a rename across every consumer.

Two names may point at the same glyph when they mean different things. `connected`, `foreign-key`, and `link` all use Heroicons `link`, and `view` and `show` both use `eye`; that is deliberate, because an application should be able to change what "a view" looks like without changing what "show" looks like. Names are lower case with hyphens, start with a letter, and must not be one of the size words `xs`, `sm`, `md`, `lg`, or `xl`, because `icon-sm` and its siblings are size classes. Related icons share a prefix so they sort together on the page and in code completion, for example `weather-rain` and `weather-snow`, or `heading-1` to `heading-6`.

## Renaming or retiring an icon

Removing or renaming an icon is a breaking change for every application that uses it, so it follows the deprecation steps above: ship the new name, keep the old one working for one major version, then remove it. The manifest makes the first step easy, because two entries may share a glyph. To rename `history` to `revisions`, add `{ "name": "revisions", "from": "arrow-uturn-left", "label": "Revisions" }` and leave the old entry in place with its label changed to say "Deprecated: use revisions". Record the deprecation in `changelog.md`, and remove the old entry at the next major version, again with a changelog entry under "Removed".

Changing only the `from` or `source` of an existing name is not breaking in the code sense, but every application's screens change, so treat it as a visible change: note it in the changelog and look at the Icons page before and after.

## Upgrading an icon source

Each source's version is pinned exactly, in two places that must agree: `devDependencies` in `package.json` and that source's `version` under `sources` in `icons/icons.json`. Exact pinning is deliberate. The glyphs ship to every application that uses the library, so a new upstream release must be a reviewed change, never a side effect of `npm install`. The build refuses to run if an installed package and the manifest disagree. For the same reason Dependabot is told to skip the three icon packages (`.github/dependabot.yml`), so an icon upgrade only ever starts here.

To upgrade a source, install the new version exactly, then update the manifest pin to the same number. For Heroicons the command is:

```bash
npm install --save-dev --save-exact heroicons@<version>
```

For Lucide, use `lucide-static@<version>` in the same command. The `--save-exact` flag writes the version without a caret, so later installs cannot drift. Then change the matching `"version"` under `"sources"` in `icons/icons.json`, run `npm run build` and `npm test`, and compare the Icons page before and after in both themes. Upstream sometimes redraws or renames a glyph. A renamed file makes the build stop with a "not in" message naming the icon, and the fix is to pick the new file name for that entry. A redrawn glyph passes the build but changes what applications show, so look at it. Because the header copies each package's LICENSE file verbatim, a license change upstream reaches the stylesheet automatically; read the new LICENSE before you commit to be sure the terms still allow redistribution. Record the upgrade in `dependencies.md` and `changelog.md`.

## Glyphs neither source has, and brand logos

Between them, Heroicons and Lucide cover nearly every meaning a business application needs, so the first move for a missing icon is always to look again in both, for something close enough. A consistent family matters more than a literal picture. If neither has a usable glyph, the plan is a folder of custom glyphs, `icons/custom/`, holding 24px outline SVGs drawn on the same grid with round caps and joins, registered as a third source; the same validation and tests would then apply. This is not built yet (TBD); it is on the maintainer's backlog and will be added with the first icon that needs it.

The loading spinner is deliberately not an icon. "Busy" is a state with its own component, the spinner, which announces itself to screen readers and stops under reduced motion; a spinning glyph would do neither.

Brand and product logos (GitHub, YouTube, Discord, Claude, and so on) are a different kind of icon and live in their own stylesheet, `webzicon-brands.css`; [Maintaining the brand logos](#maintaining-the-brand-logos) covers them.

An application should not define its own icon classes against the library's `--icon-image` variable, even though the base class would draw one. The rule for consuming applications is that anything they need is added to the library, never worked around locally, so an icon an application needs goes into the library's manifest and every application gets it.

## Maintaining the brand logos

Brand logos are filled single-color marks owned as trademarks, so they ship in a separate optional stylesheet, `webzicon-brands.css`, generated by the same `build/icons.mjs` from `icons/brands.json` and the exactly pinned `simple-icons` package. A brand is used with the same `.icon` base class, as `<span class="icon brand-github" role="img" aria-label="GitHub"></span>`, and the brand file carries the same base rules as the icon file (the same string in the build), so either file works alone and the two cannot drift.

To add a brand, find its Simple Icons slug on [simpleicons.org](https://simpleicons.org) (the slug is the file name in `node_modules/simple-icons/icons/` without `.svg`), and add an entry to the right group in `icons/brands.json`. The entry has two fields: `name` becomes the class (`brand-stack-overflow`), and `from` is the slug (`stackoverflow`). The label shown on the docs page comes from Simple Icons' own title, so it is always the brand's real name.

```json
{ "name": "stack-overflow", "from": "stackoverflow" }
```

Then run `npm run build` and `npm test`, look at the Brand Logos page in light and dark, and add a changelog line, as for an icon.

Licenses decide what may be added, and the build enforces them. Simple Icons is CC0, but individual icons can record a license of their own. `allowedLicenses` in the manifest lists what the library accepts: CC0, and the CC BY attribution licenses, for which the build writes the credit (title, source and license) into the stylesheet header. Anything else stops the build with a message naming the brand and its license. Three logos are on the `excluded` list with the reason: Vue (CC BY-NC-SA, which an MIT library cannot pass on) and JavaScript and GitHub Copilot (MIT with no copyright holder recorded, so the required notice cannot be reproduced); adding one of them stops the build too. When a credited logo is added, add its credit to `third_party_notices.md` as well. Brands Simple Icons does not carry (LinkedIn, Microsoft, OpenAI, Grok, Slack, Amazon) are listed under `notAvailable`, which the docs page shows; they would come from each owner's press kit under its own terms, and most of those terms rule out redistribution in a library.

Official colors are applied by the `brand-color` class only where they hold 3:1 against every surface a theme paints content on (`--surface`, `--surface-raised` and `--surface-sunken`, read from the generated `webzicon-ui.css`), in light and in dark; elsewhere the logo uses the text color, and high contrast and forced colors always do. The build's summary line reports how many brands keep their color in each theme. A brand whose color falls back is not a defect: it is the rule protecting a near-black mark in dark mode or a pale one in light mode. The brand test checks every logo against Simple Icons' own drawing and checks 3:1 for every `brand-color` logo in all three themes.

Upgrading Simple Icons works like upgrading an icon source: `npm install --save-dev --save-exact simple-icons@<version>`, then the same number in `source.version` in `icons/brands.json`. Brands are renamed or removed upstream more often than icons, usually at an owner's request, so read the Simple Icons release notes for every brand in the manifest, and re-check each icon's license, which the build does for you.

## When the icon build stops

The icon build validates the manifest and every glyph before writing anything, and every message names the icon at fault. The table lists each message, what causes it, and the fix.

| Message | Cause | Fix |
|---|---|---|
| `"<name>" is not a lower-case, hyphenated name` | Upper case, spaces, underscores, or a leading digit in `name`. | Rename following [Naming an icon](#naming-an-icon). |
| `"<name>" is reserved for a size class` | `name` is `xs`, `sm`, `md`, `lg`, or `xl`. | Choose a name that describes the meaning. |
| `"<name>" is listed twice` | Two entries share a `name`. | Remove one, or give one a different meaning and name. |
| `"<name>" has no label` | The `label` field is missing or empty. | Add a short caption. |
| `"<name>": source "<key>" is not one of the sources` | `source` is misspelled or names a source that is not under `sources`. | Use `lucide`, or omit `source` for Heroicons. |
| `"<name>": <set>/<from>.svg is not in <package>@<version>` | The `from` value is misspelled, the glyph is in the other source, or upstream renamed it. | List the source's folder and use the exact file name, or set `source`. |
| `icons/icons.json pins <package>@<a> but <b> is installed` | A manifest pin and the installed package disagree. | Run `npm ci`, or finish the upgrade in [Upgrading an icon source](#upgrading-an-icon-source). |
| `<package> is not installed` | The development dependencies are missing. | Run `npm ci`. |
| `brand "<name>": <slug> is not in simple-icons@<version>` | The slug is misspelled, or Simple Icons renamed or removed the brand. | Check the slug on simpleicons.org or in `node_modules/simple-icons/icons/`. |
| `brand "<name>" (<slug>) is licensed <license>, which is not in allowedLicenses` | The icon carries a license the library cannot redistribute. | Leave the brand out, and add it to `excluded` with the reason. |
| `brand "<name>" (<slug>) is excluded: <reason>` | The brand is on the `excluded` list. | Leave it out; the reason says why. |
| `"<name>" (<from>) is not a plain outline glyph` | The file contains something other than simple shapes (a group, definitions, a gradient). | Pick a different glyph. |
| `has a <shape> filled with <color>`, `has a <shape> with an unexpected <attribute> attribute`, or `has a <shape> with attributes the build cannot read` | A shape uses styling the mask cannot reproduce. | Pick a different glyph. |
| `has a <shape> without <attribute>` or `has a line without coordinates` | A shape is missing the geometry that makes it visible. | Pick a different glyph, and report it upstream if it is a genuine defect. |

## Checklist for any icon change

Before you commit an icon change, confirm each of these. The manifest entry is in the right group with a meaningful name and label, and comes from Heroicons unless Heroicons has nothing suitable; `npm run build` printed all four summary lines; `npm run lint` printed nothing; `npm test` passed with no failures; you looked at the Icons page in light and dark; `icons/icons.json`, `webzicon-icons.css`, and the regenerated `docs/` files are all staged; and `changelog.md` has a line under `## In progress`. For a source upgrade, `dependencies.md` is updated as well and you have read the new LICENSE, and for a rename or removal, the deprecation is recorded.
