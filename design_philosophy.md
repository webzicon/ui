# Design Philosophy

This document explains how I think about CSS and why Webzicon UI is built the way it is. It is written for anyone deciding whether to use the library, contributing to it, or simply curious why I do not reach for a utility-class framework, and it is meant to be read on its own, without knowing the rest of the project.

## Contents

1. [Where I stand](#where-i-stand)
2. [The separation exists for a reason](#the-separation-exists-for-a-reason)
3. [Utility classes are inline styles with shorter names](#utility-classes-are-inline-styles-with-shorter-names)
4. [What utility frameworks get right](#what-utility-frameworks-get-right)
5. [CSS has grown up](#css-has-grown-up)
6. [Applications are not web pages](#applications-are-not-web-pages)
7. [Component, variant, app class](#component-variant-app-class)
8. [Adopt first, customize second](#adopt-first-customize-second)
9. [What this looks like day to day](#what-this-looks-like-day-to-day)
10. [Where I would choose differently](#where-i-would-choose-differently)

## Where I stand

I believe HTML should describe what something is, and CSS should decide how it looks. A button should say it is a button, and perhaps what kind of button it is, and that should be enough for it to look and behave like every other button in the application. The details of its padding, color, border, radius and focus ring belong in a stylesheet, written once, where they can be read as a whole and changed in one place.

I also believe CSS is now robust, mature and flexible enough to do this well without help. It has variables, layers, nesting, relational selectors, container queries and fluid sizing built in. Given all of that, I find it strange to give up the separation between structure and style in exchange for a vocabulary of tiny classes that amount to writing styles inline. The library is my answer: a set of components that carry sensible, consistent defaults, a few short variants, and a clean way to customize them, so that the HTML stays readable and the styling stays in stylesheets.

## The separation exists for a reason

The web did not separate HTML and CSS by accident. In the early days, presentation lived in the markup itself, in `<font>` tags, `bgcolor` attributes and table layouts, and every page carried its own copy of how it should look. Changing the look of a site meant editing every page. Cascading Style Sheets arrived to fix exactly that problem: describe the content once in HTML, describe its appearance once in CSS, and let either change without touching the other.

That separation is what lets one stylesheet restyle a thousand pages, what lets a theme switch from light to dark without editing markup, and what lets a screen reader, a search engine or a print stylesheet each see the same clean structure. Inline `style` attributes have always been allowed, but they were never the recommended way to work, because every inline declaration is a small piece of presentation stuck back into the content, where nothing else can reuse it and nothing else can easily override it.

## Utility classes are inline styles with shorter names

A utility-class framework gives every small piece of styling its own class name: one for a padding value, one for a text size, one for a color, one for a hover state, one for a breakpoint. You build an element's appearance by listing those classes in its markup. Here is a button written that way, followed by the same button written with the library.

```html
<!-- utility style -->
<button class="inline-flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-50">
    Save order
</button>

<!-- semantic style -->
<button class="btn btn-primary">Save order</button>
```

Both render a primary button. The first spells out every property in the markup; the second names what the element is and lets the stylesheet supply the rest. Look closely at the first one and you will see it is a list of style declarations, just written with predefined names instead of property syntax. `px-4` is `padding-left` and `padding-right`, `text-sm` is a font size, `bg-blue-600` is a background color. It is shorter than the equivalent `style` attribute, and it can express hover and breakpoints that an inline style cannot, but in spirit it is the same thing: the presentation has moved back into the HTML.

That has consequences I do not want in an application. The class string has to be repeated, or wrapped in a component, everywhere a primary button appears, and every copy is a place where one value can quietly drift from the others. The markup becomes hard to read, because the one fact that matters, that this is the primary action, is buried among a dozen facts about pixels. And reviewing a change to the look of the application means reading HTML diffs instead of stylesheet diffs. My view is simple: if inline styling was never the preferred way to write CSS, a framework built on a shorthand for inline styling should not become the preferred way either.

## What utility frameworks get right

I want to be fair, because utility frameworks became popular for real reasons, and a philosophy that ignores them is not worth much. They give everyone the same spacing and color scale, so values stop being invented one page at a time. They spare you from naming things, which is genuinely one of the hard parts of CSS. They keep the styling next to the markup it affects, so you can change a component without hunting for its rules. And their build step strips out unused styles, so the shipped file stays small.

Each of those is a good goal, and each one can be met without moving styles into the markup. A shared scale is what design tokens are for: the library defines its spacing, type, color, radius and motion once as CSS custom properties, and every component reads them, so a value cannot be invented by accident. The naming problem mostly disappears when the names come from the components themselves (`card`, `badge`, `sidebar-link`) rather than from each page. Colocation matters most when styles are scattered and unpredictable; when every component has one documented set of classes and one section of the stylesheet, there is little to hunt for. And a library that is one well-organized stylesheet does not need a purge step to stay manageable. The difference is that all of this happens in the stylesheet, where it belongs.

## CSS has grown up

Much of the case for frameworks, preprocessors and post-processors was made when CSS could not do very much. That is no longer true, and I think it is worth saying plainly how much the language now does on its own.

Custom properties give CSS real variables that cascade, can be scoped to a component and can change at runtime, which is what makes a light and dark theme a matter of swapping values rather than rewriting rules. Cascade layers let a library put its rules in a named layer that an application's own CSS always beats, so overriding a component no longer means fighting specificity or reaching for `!important`. Nesting arrived natively, which was the main reason many people used a preprocessor. The `:has()` selector lets a parent style itself from its children's state, which replaces a surprising amount of JavaScript. Container queries let a component respond to the space it is given rather than to the whole window. And functions such as `clamp()`, `min()`, `max()` and `color-mix()` handle fluid sizing and color arithmetic that once needed a build tool.

With that much in the language itself, a preprocessor often adds a second syntax to learn and a build step to maintain without adding much capability. Tools still have their place, for linting, formatting and minifying, but I would rather write CSS that a browser reads directly and that the next person can understand without knowing my toolchain.

## Applications are not web pages

My view applies to applications, and I draw a sharp line between those and web pages. A marketing page, a portfolio or a landing page is designed for its purpose. Its look is part of its message, every section may be laid out differently, and it is reasonable for that page to carry a lot of one-off styling.

A web application is different. It is closer to a desktop program than to a brochure. People use it every day to get work done, and what they need from its interface is consistency: a button that looks and behaves the same on every screen, form fields that line up, tables that read the same way everywhere, dialogs that open and close the same way. Desktop operating systems have always provided that baseline through their native controls, so every Windows or macOS application starts from the same well-made buttons, lists and menus. The browser's default elements do not provide it; they are deliberately plain. The library's job is to supply the baseline the browser leaves out, components with considered padding, color, typography, focus states, motion and accessibility, so that a web application starts where a desktop application starts, from a finished set of controls.

## Component, variant, app class

The library organizes styling in three layers, and the whole approach rests on them.

The **component** is the base. `btn` defines what every button in every application shares: its size, border, radius, font, spacing, alignment, focus ring and transitions. Nobody should need to restate any of that.

A **variant** is a short, standard modifier the library defines once: `btn-primary` for the main action, `btn-danger` for a destructive one, `btn-sm` for a compact one. Variants change one aspect of the component, such as its color or its size, and they mean the same thing in every application that uses the library.

An **app class** belongs to one application. If an order screen needs its submit button wider than usual and green, that application adds its own class in its own stylesheet and puts it beside the library's classes. The markup stays short and still says what the element is.

```html
<button class="btn btn-primary btn-order">Place order</button>
```

```css
/* the application's own stylesheet */
.btn-order {
    min-width: 10rem;
    background-color: var(--status-success-solid-bg);
}
```

The HTML reads as a sentence: a button, the primary one, the order button. The stylesheet holds the one thing that is particular to this application, and it uses the library's tokens rather than raw values, so it still follows the theme. Because every library rule lives in a cascade layer, the application's class wins without `!important` and without a longer selector. Customization is possible everywhere, but it is the exception, made with intent, rather than the way every element is built.

## Adopt first, customize second

When an application moves onto the library, I ask it to adopt the components as they are before customizing anything. That means accepting the library's spacing, proportions and colors instead of reproducing the exact pixels of whatever framework the application used before. Most of those small differences turn out not to matter, and the consistency gained is worth far more than the precision lost.

Where a difference does matter, the application adds an app class for it. Where a difference is too large for a class, or the same app class keeps appearing in application after application, that is a signal the library is missing something, and the right fix is a new component or variant in the library rather than the same workaround in every project. This is how the library grows: from real applications, in small, deliberate steps, with every addition documented and tested.

## What this looks like day to day

In practice, a page built with the library is mostly components with short class lists. The few layout helpers it offers (`stack`, `cluster`, `auto-grid` and a handful of others) arrange components rather than decorate them. There are no classes for padding values, margins, font sizes or flex alignment, because the components already decide those and an application decides the rest in its own stylesheet. The small set of helpers that do exist describe behavior, such as truncating text or making a region scroll, rather than appearance.

The stylesheet side is just as plain. Colors, spacing, type and motion come from tokens, so a theme or a brand change is a change of values in one place. Every component works in light, dark and high-contrast themes and respects reduced motion, because that is engineered into the components rather than left to each page. And an application's own CSS is small, readable and obviously its own.

## Where I would choose differently

I hold these views firmly, but not blindly. A utility framework is a reasonable choice for a team that has already standardized on one and built its components around it, for rapid prototypes that will be thrown away, or for one-off marketing pages where every section is meant to look different. A design system with its own component library and its own tooling may have good reasons for a different structure. None of that bothers me.

What I am arguing is narrower. For web applications that should look and behave consistently, and that I want to be able to read and maintain years from now, I want the HTML to say what things are, the CSS to say how they look, and a library that gives me well-made components to start from. CSS is more than capable of carrying that weight on its own, and that is what Webzicon UI is built to show.
