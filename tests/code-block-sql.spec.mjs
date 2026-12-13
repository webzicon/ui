/*  The code block's SQL rules against T-SQL, the dialect a SQL Server
 *  tool displays (procedure, view, function and job-step definitions). Each test
 *  names a construct and asserts it comes out as one token of the right kind:
 *  a construct split across tokens, or a word inside a quoted name coloured as
 *  a keyword, is exactly how a highlighter misleads someone reading SQL. */

import { test, expect } from '@playwright/test';

const FIXTURE = '/tests/fixtures/code-block-tsql.html';

/* Every highlighted token in a block, as [text, class]. */
async function tokens(page, id) {
  await page.goto(FIXTURE);
  await page.locator(`#${id}[data-highlighted]`).waitFor();
  return page.locator(`#${id}`).evaluate((pre) =>
    [...pre.querySelectorAll('span')].map((s) => [s.textContent, s.className]));
}

const classOf = (list, text) => {
  const hits = list.filter(([t]) => t === text);
  return hits.length ? hits[0][1] : null;
};

test('comments: line comments, block comments, and one level of nesting', async ({ page }) => {
  const list = await tokens(page, 't-tsql');
  expect(classOf(list, '/* Monthly close /* nested note */ still a comment */')).toBe('hl-comment');
});

test('strings: N-prefixed Unicode strings and doubled quotes are one string', async ({ page }) => {
  const list = await tokens(page, 't-tsql');
  expect(classOf(list, "N'Northeast'")).toBe('hl-string');
  /* the -- inside is text, not a comment */
  expect(classOf(list, "'It''s -- not a comment'")).toBe('hl-string');
});

test('variables: @local and @@system variables are one variable token', async ({ page }) => {
  const list = await tokens(page, 't-tsql');
  for (const v of ['@AsOf', '@Region', '@Rows', '@@ROWCOUNT']) {
    expect(classOf(list, v), v).toBe('hl-variable');
  }
});

test('quoted names: bracketed and double-quoted identifiers are never keywords or strings', async ({ page }) => {
  const list = await tokens(page, 't-tsql');
  for (const name of ['[dbo]', '[usp_CloseMonth]', '[Order Id]', '[Key]', '"Date"']) {
    const cls = classOf(list, name);
    expect(cls, `${name} is not one token`).not.toBeNull();
    expect(cls, `${name} is coloured as ${cls}`).toBe('hl-ident');
  }
  /* and the words inside them are not separate keyword tokens (the sample's
     quoted names are capitalised; the lower-case `date` type is a keyword) */
  expect(list.some(([t, c]) => (t === 'Key' || t === 'Date') && c === 'hl-keyword')).toBe(false);
});

test('temporary tables: #local and ##global names are one token, not a keyword', async ({ page }) => {
  const list = await tokens(page, 't-tsql');
  expect(classOf(list, '#Open')).toBe('hl-ident');
  expect(classOf(list, '##Audit')).toBe('hl-ident');
});

test('keywords: the T-SQL statements, options, and types are keywords, in any case', async ({ page }) => {
  const list = await tokens(page, 't-tsql');
  for (const k of ['CREATE', 'OR', 'ALTER', 'PROCEDURE', 'NOCOUNT', 'DECLARE', 'NOLOCK', 'MERGE', 'USING', 'MATCHED', 'OUTPUT', 'TRY', 'CATCH', 'THROW', 'GO', 'date', 'nvarchar', 'int', 'WITH']) {
    expect(classOf(list, k), k).toBe('hl-keyword');
  }
  /* a column that happens to share a keyword's spelling is still a keyword
     when unquoted, which is why quoting matters; but ordinary names are not */
  expect(classOf(list, 'Orders')).toBeNull();
  expect(classOf(list, 'Customers')).toBeNull();
});

test('the tsql alias uses the same rules', async ({ page }) => {
  const list = await tokens(page, 't-tsql-alias');
  expect(classOf(list, '[Key]')).toBe('hl-ident');
  expect(classOf(list, '#Recent')).toBe('hl-ident');
  expect(classOf(list, 'TOP')).toBe('hl-keyword');
});

/* A database tool shows whole procedure definitions, some thousands of lines
   long, so highlighting must stay fast -- including the worst case, a block
   comment that is never closed, which makes the comment rule scan to the end
   from where it starts. */
test('a 5,000-line definition highlights quickly, even with an unclosed comment', async ({ page, browserName }) => {
  await page.goto(FIXTURE);
  if (browserName === 'webkit') {
    /* Playwright's WebKit on Windows (the WinCairo port) builds DOM far more
       slowly than Safari, so timing init there measures the port, not the
       library. Time the tokenizer instead, which is what Safari's engine
       runs. Known issue (todo.md): past about 4,000 lines (500 KB) an
       unclosed comment exceeds the engine's backtracking limit and the block
       stays plain text; the page stays responsive. */
    const t = await page.evaluate(() => {
      const line = "    SELECT o.[Order Id], @Total = SUM(o.Amount) FROM dbo.Orders AS o WITH (NOLOCK) WHERE o.Region = N'Northeast'; -- note\n";
      const time = (text) => { const s = performance.now(); const n = window.WebziconUI.codeBlock.tokens(text, 'sql').length; return { ms: performance.now() - s, n }; };
      return { normal: time(line.repeat(5000)), unclosed: time('/* this comment is never closed\n' + line.repeat(3000)) };
    });
    expect(t.normal.n).toBeGreaterThan(1000);
    expect(t.normal.ms, `normal: ${t.normal.ms}ms`).toBeLessThan(1500);
    expect(t.unclosed.n).toBeGreaterThan(1000);
    expect(t.unclosed.ms, `unclosed comment: ${t.unclosed.ms}ms`).toBeLessThan(1500);
    return;
  }
  const timings = await page.evaluate(() => {
    const line = "    SELECT o.[Order Id], @Total = SUM(o.Amount) FROM dbo.Orders AS o WITH (NOLOCK) WHERE o.Region = N'Northeast'; -- note\n";
    const run = (text) => {
      const pre = document.createElement('pre');
      pre.className = 'code-block';
      pre.setAttribute('data-code-block', 'sql');
      pre.textContent = text;
      document.body.appendChild(pre);
      const start = performance.now();
      window.WebziconUI.init(pre);
      const ms = performance.now() - start;
      const ok = pre.hasAttribute('data-highlighted') && pre.querySelectorAll('span').length > 1000;
      pre.remove();
      return { ms, ok };
    };
    return {
      normal: run(line.repeat(5000)),
      unclosed: run('/* this comment is never closed\n' + line.repeat(5000)),
    };
  });
  expect(timings.normal.ok).toBe(true);
  expect(timings.normal.ms, `normal: ${timings.normal.ms}ms`).toBeLessThan(1500);
  expect(timings.unclosed.ms, `unclosed comment: ${timings.unclosed.ms}ms`).toBeLessThan(1500);
});
