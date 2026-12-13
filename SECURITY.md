# Security Policy

This document explains how to report a security problem in Webzicon UI and what
will happen once you do. It also sets out, honestly, what the realistic threat surface of a
CSS and vanilla-JavaScript library is, so you can judge how much attention it warrants in
your own review.

## Reporting a vulnerability

**Please do not open a public issue for a security problem.**

Use GitHub's private vulnerability reporting on this repository — the **Security** tab, then
**Report a vulnerability**. That gives us a private thread and does not expose the problem
while it is unfixed. If that is unavailable to you, email
**security@webzicon.com**.

Tell me what you found, how to reproduce it, and what an attacker could do with it. A working
proof of concept is welcome but not required — a clear description is worth more than a
complicated exploit.

## What happens next

I maintain the library alone, with no dedicated security staff, so these are realistic
targets rather than the aspirational ones these documents usually carry:

- I aim to acknowledge a report within **five working days**.
- I aim to tell you within **fifteen working days** whether I agree it is a vulnerability
  and roughly what I intend to do about it.
- A confirmed high-severity problem is picked up ahead of feature work.

If you have had no reply in two weeks, please assume the message was missed rather than
ignored, and send it again.

I will credit you in the changelog and the advisory unless you would rather I did not. If
we disagree about whether something is a vulnerability, I will say so plainly and explain
why, and you are free to disclose publicly on your own timetable; I would ask for 90 days,
but that is a request, not a condition.

## Supported versions

Only the latest release is supported. There are no long-term support branches; a fix ships in
the next release rather than being backported.

## What is realistically in scope

The library is one CSS file, one optional JavaScript file, and a small theme script. It has
no runtime dependencies, and stores only display preferences in `localStorage`. It makes no
network requests, with one exception that stays on your own server: when a reader picks the
Hyperlegible reading font, `theme.js` loads its file from the `fonts` folder beside it (or
from `data-font-base`). `theme.js` writes eight keys (theme, accent, style, recipe, motion,
text size, reading font, and density; the Install page lists them by name). `webzicon-ui.js` writes a width only where a page
opts in with a persist key, as `webzicon-ui-resize-<key>` for a resizable panel or
`webzicon-ui-split-<key>` for a splitter, and the open groups of a tree that opts in, as
`webzicon-ui-tree-<key>`, and the keyboard shortcuts overlay's single-key switch, as
`webzicon-ui-shortcuts-single-keys`, only while single-key shortcuts are off. That rules out
most of what usually goes wrong.

Genuinely worth reporting:

- Any way the JavaScript layer could be made to inject markup or execute script from data it
  reads out of the DOM — component code builds elements with DOM methods rather than
  `innerHTML` specifically to avoid this, so a place where that has slipped is a real finding.
- A CSS construct that could exfiltrate data or defeat a host page's Content Security Policy.
- Anything in the build tooling that would let a malicious token file or documentation page
  execute code during a build.
- A component whose markup pattern leads consumers into an insecure implementation, where a
  safer pattern was available.

## What is out of scope

- **Anything in a consuming application.** The library renders what you give it. If your
  application passes unsanitised user input into markup, that is your bug, and no component
  library can fix it for you.
- **Missing hardening in the documentation site.** The site at `https://ui.webzicon.com` is a
  static demonstration with no accounts, forms or stored data, so a report about its headers
  is welcome but is not treated as a vulnerability in the library.
- **Vulnerabilities in development dependencies** that never reach a consumer. The published
  files have no dependencies at all, so `npm audit --omit=dev` reports nothing. Advisories in
  the build and test tools are fixed with routine updates.
- **Reports generated entirely by a scanner**, with no explanation of the actual impact here.

## What this policy is not

It is not a warranty. `LICENSE` disclaims all warranties and liability, and this document
does not create any. It describes what I intend to do in good faith, which is a different
thing from an obligation you could hold me to. There is no paid support or service agreement;
`SUPPORT.md` says what to expect.
