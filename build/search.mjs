/*  ============================================================
 *  Webzicon UI — documentation search index
 *  ============================================================
 *  Builds the index the docs site searches, out of the same page
 *  fragments it serves. Ninety-three pages is past the point
 *  where filtering titles is enough: somebody looking for "focus
 *  ring", "aria-live" or "filter bar" gets nothing from a title
 *  match, because none of those is the name of a component.
 *
 *  The index is section-level rather than page-level, so a result
 *  can link to the part of the page that actually answers the
 *  question instead of the top of a long one.
 *
 *  No search library. The whole index is a few hundred kilobytes
 *  of JSON fetched once on first use, and matching a few thousand
 *  short strings is not slow enough to justify a dependency in a
 *  library whose entire pitch is not having any.
 *  ============================================================ */

const stripTags = (html) => html
  /* code samples are indexed, but their markup is not */
  .replace(/<[^>]+>/g, ' ')
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/&amp;/g, '&')
  .replace(/&quot;/g, '"')
  .replace(/&#\d+;/g, ' ')
  .replace(/&[a-z]+;/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

/* Anatomy and the generated API reference are excluded: they repeat class and
   attribute names already indexed from the prose, and including them makes
   every result list look the same. */
const dropGenerated = (html) => html
  .replace(/<section[^>]*class="[^"]*doc-anatomy[\s\S]*?<\/section>/g, '')
  .replace(/<section[^>]*id="[^"]*-api"[\s\S]*?<\/section>/g, '');

/* Split a fragment on its subsection boundaries so each result can carry the
   anchor of the part it came from. */
function sectionsOf(html) {
  const out = [];
  const re = /<div id="([^"]+)" class="doc-subsection">([\s\S]*?)(?=<div id="[^"]+" class="doc-subsection">|<\/section>)/g;
  for (const m of html.matchAll(re)) {
    const id = m[1];
    const body = m[2];
    const heading = body.match(/<h2 class="doc-subsection-title">([\s\S]*?)<\/h2>/);
    const text = stripTags(body);
    if (!text) continue;
    out.push({
      id,
      title: heading ? stripTags(heading[1]) : id,
      text: text.slice(0, 500),
    });
  }
  return out;
}

export function buildSearchIndex(pages) {
  return pages.map(({ slug, title, html }) => {
    const cleaned = dropGenerated(html);
    const intro = cleaned.match(/<p class="doc-section-desc">([\s\S]*?)<\/p>/);
    return {
      slug,
      title,
      summary: intro ? stripTags(intro[1]).slice(0, 200) : '',
      sections: sectionsOf(cleaned),
    };
  });
}
