/*  Webzicon UI — TypeScript declarations
 *  ---------------------------------------------------------------
 *  Writes webzicon-ui.d.ts (and the same file into packages/) from the API
 *  that build/api.mjs extracts for the docs, so the declarations name
 *  exactly the namespaces, methods, instance APIs and events the script has
 *  and cannot drift from it.
 *
 *  The source is plain JavaScript, so names are all the extraction knows.
 *  Types come from the parameter and detail-key names below, and anything
 *  this table does not name is `any`: a loose type is a nuisance, a wrong
 *  one is a bug in every app that trusts it. A parameter is optional when
 *  the function tests for its absence (`!opts`, `opts ||`, `if (opener)`).
 *  The most-used calls also get their options and return values written out
 *  below, checked against the script by the same test, which fails
 *  when a function reads an option its shape does not list or the reverse.
 *  The declarations are checked by tests/types.spec.mjs, which compiles a
 *  consumer against them with tsc.
 */

import { readFileSync, writeFileSync } from './fs.mjs';
import { extractApi } from './api.mjs';

const ELEMENT = 'Element';
const OPTIONS = 'WebziconUI.Options';

/* what a parameter name means everywhere the library uses it */
const PARAM_TYPES = {
  idOrEl: 'string | Element',
  root: ELEMENT, el: ELEMENT, host: ELEMENT, table: ELEMENT, menu: ELEMENT,
  dropdown: ELEMENT, btn: ELEMENT, form: ELEMENT, zone: ELEMENT, nav: ELEMENT,
  pop: ELEMENT, card: ELEMENT, picker: ELEMENT, bar: ELEMENT, acc: ELEMENT,
  container: ELEMENT, group: ELEMENT, drawer: ELEMENT, target: ELEMENT, item: ELEMENT,
  opener: 'Element | null',
  message: 'string', text: 'string', lang: 'string', src: 'string',
  focusLast: 'boolean', focusFirst: 'boolean', refocus: 'boolean', expand: 'boolean',
  step: 'number', page: 'number', total: 'number',
  opts: OPTIONS,
};

/* what an event detail key means wherever the library sends it */
const DETAIL_TYPES = {
  checked: 'boolean', open: 'boolean', pressed: 'boolean', flipped: 'boolean',
  complete: 'boolean', collapsed: 'boolean', controlled: 'boolean',
  external: 'boolean', virtual: 'boolean', expanded: 'boolean', stacked: 'boolean',
  item: 'HTMLElement', button: 'HTMLElement', target: 'HTMLElement',
  backdrop: 'HTMLElement', pane: 'HTMLElement', row: 'HTMLElement | null',
  exited: 'Promise<void>',
  count: 'number', percent: 'number', size: 'number', column: 'number', alpha: 'number',
  tags: 'string[]', values: 'string[]', activeIds: 'string[]', files: 'File[]',
  added: 'string | null', removed: 'string | null', key: 'string | null',
  label: 'string', id: 'string', date: 'string', direction: 'string',
};

/* where one event's key means something else, checked against the source */
const EVENT_DETAIL_TYPES = {
  'webzicon:toc-navigate.item': 'any',
  'webzicon:files-change.rejected': "Array<{ file: File; reason: 'type' | 'count' }>",
  'webzicon:property-change.key': 'string',
  'webzicon:date-change.value': 'string',
  'webzicon:rating-change.value': 'number',
  'webzicon:tree-toggle.value': 'string | null',
  'webzicon:tree-activate.value': 'string | null',
  'webzicon:palette-select.item': 'any',
  'webzicon:palette-select.query': 'string',
  'webzicon:calendar-select.events': 'any[]',
  'webzicon:calendar-month.year': 'number',
  'webzicon:page-change.page': 'number',
  'webzicon:page-change.previous': 'number',
  'webzicon:page-change.total': 'number',
  'webzicon:calendar-month.month': 'number',
  'webzicon:calendar-month.first': 'string',
  'webzicon:calendar-month.last': 'string',
  'webzicon:calendar-month.from': 'string',
  'webzicon:calendar-month.to': 'string',
};

/* The options a function reads, by its name in the script. Every
   key here must be read as opts.<key> in that function and every key it
   reads must be here; tests/types.spec.mjs checks both ways. */
export const OPTION_SHAPES = {
  toastShow: ['ToastOptions', {
    variant: ["'info' | 'success' | 'warning' | 'danger'", "'info' (the default), 'success', 'warning' or 'danger'"],
    title: ['string', 'a bold line above the message'],
    duration: ['number', 'milliseconds before it dismisses itself; 0 keeps it until dismissed (default 5000, or 10000 with an action)'],
    action: ['{ label: string; onClick?: () => unknown }', 'one button beside the message, such as Undo, that runs onClick and closes the toast'],
    dismissible: ['boolean', 'false hides the close button (default true)'],
    region: ['Element | string', "another .toast-region to show it in, as an element or a selector, such as a contained one inside a panel (default: the page's region)"],
    icon: ['boolean', "false leaves out the tone's icon (default true)"],
    timer: ['boolean', 'a bar along the bottom showing the time left, which pauses with the countdown (default false)'],
  }],
  loadingShow: ['LoadingOptions', {
    text: ['string', "what is loading, read out politely (default 'Loading')"],
    delay: ['number', 'milliseconds before the overlay shows, so a quick refresh shows nothing (default 300)'],
    cancel: ['() => unknown', 'adds a Cancel button that lifts the overlay and runs this'],
    cancelLabel: ['string', "the Cancel button's label (default 'Cancel')"],
    progress: ['number', 'adds a progress bar at this value, 0 to 100; update() moves it'],
  }, ['loadingCover']],
  sessionTimeoutInit: ['SessionTimeoutOptions', {
    timeout: ['number', 'milliseconds of inactivity before the session ends (default 20 minutes)'],
    warning: ['number', 'how long before the end the warning shows, in milliseconds (default 2 minutes)'],
    onExtend: ['() => unknown', 'keeps the session on the server; a returned promise keeps the Stay button busy, and a rejection keeps the warning open with extendError'],
    onTimeout: ["(detail: { reason: 'timeout' | 'signout' }) => unknown", 'runs once when time runs out or the person chooses Sign out now; the handle is finished after it'],
    extendOnActivity: ['number | boolean', 'also calls onExtend while somebody works, at most this often in milliseconds (true: every 5 minutes)'],
    channel: ['string | false', "the BroadcastChannel tabs of one app share activity over (default 'webzicon-session'); false keeps each tab apart"],
    title: ['string', "the warning's heading (default 'Are you still there?')"],
    message: ['string', 'what happens if nothing is done; {time} marks where the countdown goes'],
    stayLabel: ['string', "the button that keeps the session (default 'Stay signed in')"],
    signOutLabel: ['string | false', "the button that signs out now (default 'Sign out now'); false leaves it out"],
    extendError: ['string', 'shown when onExtend fails'],
  }],
  checklistSet: ['ChecklistSetOptions', {
    label: ['string', 'the state word in place of the default (Passed, Needs attention, Missing, Checking, Not needed)'],
    detail: ['string', 'the new detail line'],
  }],
  confirmDialog: ['ConfirmOptions', {
    title: ['string', "the heading (default 'Are you sure?')"],
    message: ['string', 'the question, read out as the description'],
    confirmLabel: ['string', "the confirm button (default 'Confirm')"],
    cancelLabel: ['string', "the cancel button (default 'Cancel')"],
    variant: ["'danger' | 'warning'", 'a destructive or cautionary confirm: an icon, a matching button, and focus on Cancel'],
    danger: ['boolean', "the older spelling of variant: 'danger'"],
    onConfirm: ['() => unknown', 'work to do before closing; a returned promise keeps the dialog busy, and a rejection shows errorMessage'],
    pendingMessage: ['string', "announced while onConfirm runs (default 'Working…')"],
    errorMessage: ['string', "shown when onConfirm fails (default: the error's message)"],
    requireText: ['string', 'text the person must type, such as a name, before the confirm button works'],
    requireLabel: ['string', "the prompt above that field (default 'Type <requireText> to confirm.')"],
    divided: ['boolean', 'lines between the header, body and footer (default false)'],
  }],
  paletteInit: ['PaletteOptions', {
    commands: ['any[]', 'commands filtered in the palette: { label, value, description, group, icon, hint, keywords, action }'],
    load: ['(query: string) => any[] | Promise<any[]>', 'more results for a query, in the same shape, shown below the commands'],
    debounceMs: ['number', 'milliseconds of quiet before load runs (default 200)'],
    minChars: ['number', 'characters before load runs (default 1)'],
    placeholder: ['string', "the input's placeholder (default 'Type a command…')"],
    label: ['string', "the accessible name of the dialog and its input (default 'Command palette')"],
    emptyText: ['string', "shown when nothing matches (default 'No matching commands')"],
    loadingText: ['string', "shown while load runs (default 'Loading…')"],
    hotkey: ['boolean', 'false leaves Ctrl/Cmd+K to the app (default true)'],
    footer: ['boolean', 'a row under the list naming the keys that work in the palette (default false)'],
  }],
  shortcutsInit: ['ShortcutsOptions', {
    title: ['string', "the dialog's heading (default 'Keyboard shortcuts')"],
    shortcuts: ['WebziconUI.Shortcut[]', 'shortcuts listed without a heading, before any groups'],
    groups: ['{ title: string; shortcuts: WebziconUI.Shortcut[] }[]', 'shortcuts listed under a heading per group, in two columns when the list is long (REQ-UI-19)'],
    hotkeys: ['string[]', "keys that toggle the reference, such as ['?', 'Ctrl+/']; one with Ctrl, Alt or Meta also works inside a field (default ['?'])"],
    hotkey: ['boolean', 'false binds no keys to open the reference, for an app that opens it itself (default true)'],
    filter: ['boolean', 'a box above the list that narrows it as someone types (default false)'],
    singleKeyToggle: ['boolean', 'false leaves out the switch that turns single-key shortcuts off (default true, shown when there are any; WCAG 2.1.4)'],
  }],
  chartDonut: ['ChartDonutOptions', {
    data: ['{ label: string; value: number; tint?: string }[]', 'the parts of the whole, each with an optional tint'],
    label: ['string', 'the spoken name of the chart, which also captions its table'],
    format: ['(value: number) => string', 'writes a value for the labels, tooltips, legend and table (default: the number with thousands separators)'],
    legend: ['boolean', 'show or hide the legend (shown for several series, and for a donut without a table)'],
    table: ["boolean | 'hidden'", "draw the same figures as a table beneath the chart, or 'hidden' for screen readers only"],
    headers: ['string[]', "the table's column headings, first the category column, then the values"],
    hole: ['number', 'the size of the hole, 0 for a pie to 0.9 (default 0.6)'],
    size: ['number', 'the largest the ring grows, in pixels (default 14rem)'],
    centerText: ['string', 'a figure in the hole, such as the total'],
    centerLabel: ['string', 'a smaller line beneath it, such as "orders"'],
  }, ['drawDonut', 'chartName', 'chartNum', 'chartTable']],
  chartBar: ['ChartBarOptions', {
    data: ['{ label: string; value: number; tint?: string }[] | number[]', 'one series: a label and value per category, each with an optional tint'],
    values: ['number[]', 'the older name for a list of plain numbers'],
    labels: ['string[]', 'the categories along the bottom (or down the side), for series or plain numbers'],
    series: ['{ label: string; data: number[]; tint?: string }[]', 'several series, each a value per label, with an optional tint'],
    seriesLabel: ['string', "the name of a single series in its tooltip and table"],
    tint: ['string', "the color of a single series: a hue such as 'teal', a status such as 'warning', or any CSS color (default --chart-1)"],
    label: ['string', 'the spoken name of the chart, which also captions its table'],
    format: ['(value: number) => string', 'writes a value for the labels, tooltips, legend and table (default: the number with thousands separators)'],
    legend: ['boolean', 'show or hide the legend (shown for several series, and for a donut without a table)'],
    table: ["boolean | 'hidden'", "draw the same figures as a table beneath the chart, or 'hidden' for screen readers only"],
    headers: ['string[]', "the table's column headings, first the category column, then the values"],
    max: ['number', 'the value a full-width bar stands for (default the largest)'],
  }, ['drawBar', 'chartSeries', 'chartName', 'chartNum', 'chartTable']],
  chartColumn: ['ChartOptions', {
    data: ['{ label: string; value: number; tint?: string }[] | number[]', 'one series: a label and value per category, each with an optional tint'],
    values: ['number[]', 'the older name for a list of plain numbers'],
    labels: ['string[]', 'the categories along the bottom (or down the side), for series or plain numbers'],
    series: ['{ label: string; data: number[]; tint?: string }[]', 'several series, each a value per label, with an optional tint'],
    seriesLabel: ['string', "the name of a single series in its tooltip and table"],
    tint: ['string', "the color of a single series: a hue such as 'teal', a status such as 'warning', or any CSS color (default --chart-1)"],
    label: ['string', 'the spoken name of the chart, which also captions its table'],
    format: ['(value: number) => string', 'writes a value for the labels, tooltips, legend and table (default: the number with thousands separators)'],
    legend: ['boolean', 'show or hide the legend (shown for several series, and for a donut without a table)'],
    table: ["boolean | 'hidden'", "draw the same figures as a table beneath the chart, or 'hidden' for screen readers only"],
    headers: ['string[]', "the table's column headings, first the category column, then the values"],
    stacked: ['boolean', 'columns: stack the series instead of setting them side by side'],
    min: ["number | 'auto'", "lines: the bottom of the scale, or 'auto' to fit the data (default 0, or below zero for negative values)"],
    max: ['number', 'the top of the scale (default: the largest value, rounded up to a step)'],
    height: ['number', 'the height of the plot in pixels (default grows with the width, about 10 to 22rem)'],
    axis: ['boolean', 'false hides the value labels, gridlines and category labels, for a compact chart'],
    endValue: ['boolean', 'lines: write the last value beside the last point'],
    area: ['boolean', 'lines: fill the space under each line (what chart.area does)'],
  }, ['drawXY', 'chartSeries', 'chartName', 'chartNum', 'chartTable']],
  chartLine: ['ChartOptions', {
    data: ['{ label: string; value: number; tint?: string }[] | number[]', 'one series: a label and value per category, each with an optional tint'],
    values: ['number[]', 'the older name for a list of plain numbers'],
    labels: ['string[]', 'the categories along the bottom (or down the side), for series or plain numbers'],
    series: ['{ label: string; data: number[]; tint?: string }[]', 'several series, each a value per label, with an optional tint'],
    seriesLabel: ['string', "the name of a single series in its tooltip and table"],
    tint: ['string', "the color of a single series: a hue such as 'teal', a status such as 'warning', or any CSS color (default --chart-1)"],
    label: ['string', 'the spoken name of the chart, which also captions its table'],
    format: ['(value: number) => string', 'writes a value for the labels, tooltips, legend and table (default: the number with thousands separators)'],
    legend: ['boolean', 'show or hide the legend (shown for several series, and for a donut without a table)'],
    table: ["boolean | 'hidden'", "draw the same figures as a table beneath the chart, or 'hidden' for screen readers only"],
    headers: ['string[]', "the table's column headings, first the category column, then the values"],
    stacked: ['boolean', 'columns: stack the series instead of setting them side by side'],
    min: ["number | 'auto'", "lines: the bottom of the scale, or 'auto' to fit the data (default 0, or below zero for negative values)"],
    max: ['number', 'the top of the scale (default: the largest value, rounded up to a step)'],
    height: ['number', 'the height of the plot in pixels (default grows with the width, about 10 to 22rem)'],
    axis: ['boolean', 'false hides the value labels, gridlines and category labels, for a compact chart'],
    endValue: ['boolean', 'lines: write the last value beside the last point'],
    area: ['boolean', 'lines: fill the space under each line (what chart.area does)'],
  }, ['drawXY', 'chartSeries', 'chartName', 'chartNum', 'chartTable']],
  chartArea: ['ChartOptions', {
    data: ['{ label: string; value: number; tint?: string }[] | number[]', 'one series: a label and value per category, each with an optional tint'],
    values: ['number[]', 'the older name for a list of plain numbers'],
    labels: ['string[]', 'the categories along the bottom (or down the side), for series or plain numbers'],
    series: ['{ label: string; data: number[]; tint?: string }[]', 'several series, each a value per label, with an optional tint'],
    seriesLabel: ['string', "the name of a single series in its tooltip and table"],
    tint: ['string', "the color of a single series: a hue such as 'teal', a status such as 'warning', or any CSS color (default --chart-1)"],
    label: ['string', 'the spoken name of the chart, which also captions its table'],
    format: ['(value: number) => string', 'writes a value for the labels, tooltips, legend and table (default: the number with thousands separators)'],
    legend: ['boolean', 'show or hide the legend (shown for several series, and for a donut without a table)'],
    table: ["boolean | 'hidden'", "draw the same figures as a table beneath the chart, or 'hidden' for screen readers only"],
    headers: ['string[]', "the table's column headings, first the category column, then the values"],
    stacked: ['boolean', 'columns: stack the series instead of setting them side by side'],
    min: ["number | 'auto'", "lines: the bottom of the scale, or 'auto' to fit the data (default 0, or below zero for negative values)"],
    max: ['number', 'the top of the scale (default: the largest value, rounded up to a step)'],
    height: ['number', 'the height of the plot in pixels (default grows with the width, about 10 to 22rem)'],
    axis: ['boolean', 'false hides the value labels, gridlines and category labels, for a compact chart'],
    endValue: ['boolean', 'lines: write the last value beside the last point'],
    area: ['boolean', 'lines: fill the space under each line (what chart.area does)'],
  }, ['drawXY', 'chartSeries', 'chartName', 'chartNum', 'chartTable']],
  chartTreemap: ['TreemapOptions', {
    data: ['{ label: string; value?: number; tint?: string; children?: { label: string; value: number }[] }[]', 'the parts, biggest drawn first; an item with children is a group tiled with them'],
    height: ['number', 'the height in pixels (default grows with the width, about 14 to 26rem)'],
    label: ['string', 'the spoken name of the chart, which also captions its table'],
    format: ['(value: number) => string', 'writes a value for the labels, tooltips, legend and table (default: the number with thousands separators)'],
    table: ["boolean | 'hidden'", "draw the same figures as a table beneath the chart, or 'hidden' for screen readers only"],
    headers: ['string[]', "the table's column headings"],
  }, ['drawTreemap', 'chartName', 'chartNum', 'chartTable']],
  chartScatter: ['ScatterOptions', {
    data: ['{ x: number; y: number; size?: number; label?: string }[]', 'one series of points; a size makes them bubbles'],
    series: ['{ label: string; data: { x: number; y: number; size?: number; label?: string }[]; tint?: string }[]', 'several series of points'],
    seriesLabel: ['string', 'the name of a single series'],
    tint: ['string', 'the color of a single series (default --chart-1)'],
    xLabel: ['string', 'the name of the across measure, on the axis, in tooltips and in the table'],
    yLabel: ['string', 'the name of the up measure'],
    sizeLabel: ['string', 'the name of the size measure'],
    xFormat: ['(value: number) => string', 'writes the across values'],
    sizeFormat: ['(value: number) => string', 'writes the size values'],
    xMin: ["number | 'auto'", "the start of the across scale (default 0, or 'auto' to fit the data)"],
    yMin: ["number | 'auto'", "the start of the up scale (default 0, or 'auto' to fit the data)"],
    height: ['number', 'the height of the plot in pixels'],
    pointLabels: ['boolean', 'false hides the names beside the points (shown for a dozen points or fewer)'],
    label: ['string', 'the spoken name of the chart, which also captions its table'],
    format: ['(value: number) => string', 'writes a value for the labels, tooltips, legend and table (default: the number with thousands separators)'],
    legend: ['boolean', 'show or hide the legend'],
    table: ["boolean | 'hidden'", "draw the same figures as a table beneath the chart, or 'hidden' for screen readers only"],
    headers: ['string[]', "the table's column headings"],
  }, ['drawScatter', 'chartName', 'chartNum', 'chartTable']],
  chartHeatmap: ['HeatmapOptions', {
    rows: ['string[]', 'the row names, down the side'],
    columns: ['string[]', 'the column names, along the bottom'],
    data: ['number[][]', 'one list of values per row, one value per column'],
    tint: ['string', 'the color the cells shade toward (default --chart-1)'],
    min: ['number', 'the value of the faintest cell (default 0, or lower for negative values)'],
    max: ['number', 'the value of the fullest cell (default the largest)'],
    label: ['string', 'the spoken name of the chart, which also captions its table'],
    format: ['(value: number) => string', 'writes a value for the labels, tooltips, legend and table (default: the number with thousands separators)'],
    legend: ['boolean', 'false hides the scale beneath the grid'],
    table: ["boolean | 'hidden'", "draw the same figures as a table beneath the chart, or 'hidden' for screen readers only"],
    headers: ['string[]', "the table's column headings"],
  }, ['drawHeatmap', 'chartName', 'chartNum', 'chartTable']],
  chartRadar: ['RadarOptions', {
    labels: ['string[]', 'the measures, one spoke each, clockwise from the top'],
    series: ['{ label: string; data: number[]; tint?: string }[]', 'the things compared, a value per measure'],
    data: ['{ label: string; value: number }[]', 'one series, as a label and value per measure'],
    values: ['number[]', 'the older name for a list of plain numbers'],
    seriesLabel: ['string', 'the name of a single series'],
    tint: ['string', 'the color of a single series'],
    max: ['number', 'the value of the outer ring (default the largest, rounded up to a step)'],
    label: ['string', 'the spoken name of the chart, which also captions its table'],
    format: ['(value: number) => string', 'writes a value for the labels, tooltips, legend and table (default: the number with thousands separators)'],
    legend: ['boolean', 'show or hide the legend'],
    table: ["boolean | 'hidden'", "draw the same figures as a table beneath the chart, or 'hidden' for screen readers only"],
    headers: ['string[]', "the table's column headings"],
  }, ['drawRadar', 'chartSeries', 'chartName', 'chartNum', 'chartTable']],
  chartGauge: ['GaugeOptions', {
    value: ['number', 'the reading'],
    min: ['number', 'the start of the dial (default 0)'],
    max: ['number', 'the end of the dial (default 100)'],
    label: ['string', 'what it measures, shown under the value and spoken with it'],
    unit: ['string', "text after the value, such as '%'"],
    tint: ['string', 'the arc color: a hue, a status or any CSS color (default --chart-1)'],
    color: ['string', 'the older name for tint'],
    thresholds: ['{ at: number; color?: string; tint?: string }[]', "colors from a share of the range up, such as { at: 0.9, color: 'danger' }"],
    size: ['number', 'the widest the dial grows, in pixels (default 12rem)'],
    needle: ['boolean', 'a pointer instead of a filled arc'],
  }],
  chartSpark: ['SparkOptions', {
    data: ['number[]', 'the values, oldest first'],
    tint: ['string', 'the line color: a hue, a status or any CSS color (default --chart-1)'],
    color: ['string', 'the older name for tint'],
    width: ['number', 'the width in pixels (default 96)'],
    height: ['number', 'the height in pixels (default 28)'],
    label: ['string', 'a spoken summary; without one the sparkline is decorative'],
  }],
  calendarInit: ['CalendarOptions', {
    events: ['{ date: string; label: string; tint?: string; variant?: string; [key: string]: any }[]', "what is on each day: date as 'mm/dd/yyyy', a label, and a tint such as 'teal'; other fields come back in webzicon:calendar-select"],
    month: ['number', 'the month shown first, 0-11 (default the month of today)'],
    year: ['number', 'the year shown first (default the year of today)'],
    firstDay: ['number', 'the weekday the week starts on, 0 for Sunday (the default) to 6; 1 starts on Monday'],
    today: ['string', "the date marked as today, 'mm/dd/yyyy' (default the real date); pins a demo or a test"],
    selected: ['string', "a day marked as chosen when the calendar opens, 'mm/dd/yyyy'"],
    onDayClick: ['(detail: { date: string; events: any[] }) => void', 'called with the same detail as webzicon:calendar-select'],
    onMonthChange: ['(detail: { year: number; month: number; first: string; last: string; from: string; to: string }) => void', 'called with the same detail as webzicon:calendar-month'],
  }],
};

/* What a function returns, by its name in the script, where the body says
   it for certain; the rest stay any or void as returns() decides. */
export const RETURN_TYPES = {
  confirmDialog: 'Promise<boolean>',
  paletteInit: '{ open(): void; close(): void; setCommands(commands: any[]): void; destroy(): void }',
  shortcutsInit: '{ open(): void; close(): void; singleKeys(on?: boolean): boolean; destroy(): void }',
  sessionTimeoutInit: '{ reset(): void; signOut(): void; destroy(): void }',
  checklistSummary: '{ total: number; pass: number; warn: number; fail: number; pending: number; skip: number; ready: boolean }',
  calendarInit: '{ setEvents(events: any[]): void; goTo(year: number, month: number): void } | null',
  chartDonut: 'WebziconUI.ChartApi',
  chartBar: 'WebziconUI.ChartApi',
  chartColumn: 'WebziconUI.ChartApi',
  chartLine: 'WebziconUI.ChartApi',
  chartArea: 'WebziconUI.ChartApi',
  chartGauge: 'WebziconUI.ChartApi',
  chartSpark: 'WebziconUI.ChartApi',
  chartTreemap: 'WebziconUI.ChartApi',
  chartScatter: 'WebziconUI.ChartApi',
  chartHeatmap: 'WebziconUI.ChartApi',
  chartRadar: 'WebziconUI.ChartApi',
  modalClose: 'Promise<void>',
  leave: 'Promise<void>',
  toastShow: '{ element: HTMLElement; dismiss(): void; update(message?: string | null, opts?: WebziconUI.ToastOptions): any; repeat(): any }',
  observe: 'Element',
  unobserve: 'Element',
  refresh: 'Element | Document',
  destroy: 'Element | Document',
  treeExpand: 'Element',
  treeCollapse: 'Element',
  treeReveal: 'Element',
};

/* the opts.<key> names a function's body reads, with the helpers a shape
   names when the function hands its options on (the charts draw through
   shared helpers) */
export function optionKeysRead(src, target, helpers = []) {
  const bodies = [target, ...helpers].map((name) => functionBody(src, name)).join('\n');
  return [...new Set([...bodies.matchAll(/\bopts\.([A-Za-z_$][\w$]*)/g)].map((m) => m[1]))].sort();
}
const detailType = (event, key) => EVENT_DETAIL_TYPES[event + '.' + key] || DETAIL_TYPES[key] || 'any';

const ident = (s) => /^[A-Za-z_$][\w$]*$/.test(s);
const pascal = (s) => s.replace(/^webzicon:/, '').replace(/(^|[-_:])(\w)/g, (_, __, c) => c.toUpperCase());

export function functionBody(src, name) {
  const m = src.match(new RegExp('function\\s+' + name + '\\s*\\(([^)]*)\\)\\s*\\{'));
  if (!m) return '';
  let depth = 0;
  for (let i = m.index + m[0].length - 1; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return src.slice(m.index + m[0].length, i);
  }
  return '';
}

function isOptional(body, p) {
  const e = p.replace(/\$/g, '\\$');
  return new RegExp(
    '!\\s*' + e + '\\b|\\b' + e + '\\s*(\\|\\||&&|\\?[^.]|===?\\s*(undefined|null|false|true)|!==?\\s*(undefined|null|false|true))'
    + '|typeof\\s+' + e + '\\b|if\\s*\\(\\s*' + e + '\\s*\\)').test(body);
}

/* A component method's first parameter is the element it works on, and a
   guard like `if (!root) return` is defense, not an invitation to leave it
   out; so only later parameters, and the root-level functions (observe,
   refresh and the rest default to the document), are judged by the body. */
function signature(params, body, firstRequired, target) {
  /* once one parameter is optional, every later one has to be too */
  let optional = false;
  return params.map((p, i) => {
    optional = optional || (!(firstRequired && i === 0) && isOptional(body, p));
    const type = p === 'opts' && OPTION_SHAPES[target] ? 'WebziconUI.' + OPTION_SHAPES[target][0] : PARAM_TYPES[p] || 'any';
    return `${p}${optional ? '?' : ''}: ${type}`;
  }).join(', ');
}

/* void when the function never returns a value; otherwise we cannot say */
function returns(body, target) {
  if (RETURN_TYPES[target]) return RETURN_TYPES[target];
  return /\breturn\s+[^;\s}]/.test(body) ? 'any' : 'void';
}

export function declarations(src, version) {
  const api = extractApi(src);
  const out = [];
  const w = (s = '') => out.push(s);

  w(`/*  Webzicon UI ${version} — TypeScript declarations for window.WebziconUI.`);
  w('    Generated by build/types.mjs from webzicon-ui.js; do not edit by hand.');
  w('    With the core plus packages, a namespace exists only once its package');
  w('    has loaded. */');
  w();
  w('declare namespace WebziconUI {');
  w('  /** Options objects are documented per component on the docs site. */');
  w('  type Options = { [key: string]: any };');
  w('  /** What every chart returns, also on its element as wzChart: update() redraws with changed options. */');
  w('  interface ChartApi { update(opts?: Options): ChartApi; }');
  w("  /** one keyboard shortcut: keys as ['Ctrl', 'K'] or 'Ctrl+K', or 'G then O' for a sequence; with run, the library binds it */");
  w('  interface Shortcut { keys: string[] | string; description: string; run?: (event: KeyboardEvent) => void; }');
  /* a shape shared by several functions (the charts) is declared once */
  const declared = new Set();
  for (const [name, fields] of Object.values(OPTION_SHAPES)) {
    if (declared.has(name)) continue;
    declared.add(name);
    w(`  interface ${name} {`);
    for (const [k, [type, doc]] of Object.entries(fields)) {
      w(`    /** ${doc} */`);
      w(`    ${k}?: ${type};`);
    }
    w('  }');
  }
  w();

  /* event detail interfaces */
  const eventTypes = [];
  for (const e of [...api.events.values()].sort((a, b) => a.name.localeCompare(b.name))) {
    const keys = e.detail || [];
    const optional = (e.optional || []).filter((k) => !keys.includes(k));
    const iface = pascal(e.name) + 'Detail';
    if (keys.length || optional.length) {
      w(`  /** detail of ${e.name} */`);
      w(`  interface ${iface} {`);
      for (const k of keys) w(`    ${k}: ${detailType(e.name, k)};`);
      for (const k of optional) w(`    ${k}?: ${detailType(e.name, k)};`);
      w('  }');
      eventTypes.push([e.name, `CustomEvent<WebziconUI.${iface}>`]);
    } else {
      eventTypes.push([e.name, 'CustomEvent<any>']);
    }
  }
  w();

  /* per-element instance APIs (el.wzCombo and the like) */
  const instances = new Map();
  for (const ns of api.namespaces.values()) for (const inst of ns.instances) instances.set(inst.property, inst);
  for (const inst of [...instances.values()].sort((a, b) => a.property.localeCompare(b.property))) {
    w(`  /** the API on an element's ${inst.property} property */`);
    w(`  interface ${pascal(inst.property)} {`);
    for (const m of inst.methods) {
      if (m.value) w(`    ${m.name}: ${m.name === 'element' ? 'HTMLElement' : 'any'};`);
      else w(`    ${m.name}(${(m.params || []).map((p) => `${p}?: any`).join(', ')}): any;`);
    }
    w('  }');
  }
  w();

  /* the namespaces themselves */
  for (const ns of [...api.namespaces.values()].sort((a, b) => a.name.localeCompare(b.name))) {
    if (ns.attributeOnly || !ident(ns.name)) continue;
    if (ns.callable) {
      const m = ns.methods[0];
      const body = functionBody(src, m.target);
      w(`  function ${ns.name}(${signature(m.params, body, false, m.target)}): ${returns(body, m.target)};`);
      continue;
    }
    w(`  const ${ns.name}: {`);
    for (const m of ns.methods) {
      const body = m.target ? functionBody(src, m.target) : '';
      w(`    ${m.name}(${signature(m.params, body, PARAM_TYPES[m.params[0]] === ELEMENT || m.params[0] === 'idOrEl', m.target)}): ${m.target ? returns(body, m.target) : 'any'};`);
    }
    w('  };');
  }
  /* init is left out of the namespace scan on purpose (it is not a
     component), but it is public */
  w('  function init(root?: Element | Document): Element | Document;');
  w('  /** The release this script came from, such as "1.0.0". */');
  w('  const version: string;');
  w('}');
  w();
  w('interface Window { WebziconUI: typeof WebziconUI; }');
  w();
  w('interface HTMLElement {');
  for (const inst of [...instances.values()].sort((a, b) => a.property.localeCompare(b.property))) {
    w(`  ${inst.property}?: WebziconUI.${pascal(inst.property)};`);
  }
  w('}');
  w();
  /* the events bubble, so they are typed on elements, the document and the window */
  w('interface WebziconUIEventMap {');
  for (const [name, type] of eventTypes) w(`  '${name}': ${type};`);
  w('}');
  w('interface HTMLElementEventMap extends WebziconUIEventMap {}');
  w('interface DocumentEventMap extends WebziconUIEventMap {}');
  w('interface WindowEventMap extends WebziconUIEventMap {}');
  return out.join('\n') + '\n';
}

if (process.argv[1] && (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/').replace(/^\/?/, '/')}` || process.argv[1].endsWith('types.mjs'))) {
  const src = readFileSync('webzicon-ui.js', 'utf8');
  const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
  const dts = declarations(src, version);
  writeFileSync('webzicon-ui.d.ts', dts);
  writeFileSync('packages/webzicon-ui.d.ts', dts);
  console.log(`types: webzicon-ui.d.ts written (${dts.split('\n').length} lines), and a copy in packages/.`);
}
