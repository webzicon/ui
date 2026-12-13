# Roadmap

This roadmap lists the work planned for Webzicon UI after the 1.0 release and the requests
people have made, so you can see what is coming before you ask for it. Nothing here is a
promise or has a date; the changelog records what actually shipped.

## Planned

I plan to publish the library as an npm package, with a CDN link to match, once 1.0 has
settled. An ES module build of the script would come with it, for applications that import
rather than load a script tag.

Right-to-left support is partly done: most of the stylesheet follows the text direction, and
the components with arrow keys or a direction of travel mirror on purpose. I plan a full audit
of every component in an Arabic or Hebrew interface, and to fix what it finds.

The date picker writes any day, month and year order and starts its week on any day, but its
month and day names and its buttons are English. I plan to take those names from the browser's
own locale data, with a way for an app to supply its own labels.

A few smaller items are planned as well. A modal will make the page behind it inert rather
than only trapping focus. The init methods will share one naming pattern (`init` beside
`initSortable` and `initResize` today). The Installation page will lead with the core and the
optional packages for an application that wants to load less. The library will honor the
system's `prefers-contrast: more` setting by offering the high contrast theme. And the
Installation page will give an integrity hash beside the CDN line.

## Requested

Requests from people using the library appear here once they are accepted. There are none
yet.

## Considered for later

These are ideas I may take up after the planned work, depending on what people ask for: a
carousel, a date range picker, a range slider with two thumbs, a lightbox for images, a design
kit for design tools, and a live playground for trying markup in the browser.
