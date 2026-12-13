/*  American spelling check.
 *
 *  The docs, the hand-written sources and the public Markdown use American
 *  spelling, which matches the names in CSS and JavaScript (color, center,
 *  behavior), so the prose and the code read alike. build/docs.mjs runs this
 *  over those files and fails on any British form it finds.
 *
 *  A match preceded by . $ _ or followed by ( _ is skipped, because it is
 *  part of an identifier, not prose. A hyphen does not make one, or
 *  "colour-coded", "forced-colours" and "non-colour" would go through in
 *  prose. A line carrying the marker spelling-allow is
 *  skipped, for the rare British form that must stay (an old anchor kept so
 *  links to it still land). The list holds the forms that have turned up in
 *  this project or easily could; it is not a dictionary. */

const forms = [
  'colour', 'colours', 'coloured', 'colouring', 'behaviour', 'behaviours', 'behavioural',
  'centre', 'centres', 'centred', 'centring', 'artefact', 'artefacts', 'favour', 'favourite',
  'favoured', 'honour', 'honoured', 'neighbour', 'neighbours', 'neighbouring', 'grey', 'greyed',
  'licence', 'licences', 'catalogue', 'modelled', 'modelling', 'labelled', 'labelling',
  'travelled', 'focussed', 'cancelled', 'cancelling', 'whilst', 'analyse', 'analysed',
  'analysing', 'defence', 'judgement', 'metre', 'metres', 'dialogue', 'fulfil', 'ageing',
  'colour-blind', 'counselling', 'counsellor', 'counsellors', 'travelling', 'programme',
];
const iseStems = [
  'initial', 'organ', 'recogn', 'optim', 'custom', 'summar', 'minim', 'maxim', 'priorit',
  'normal', 'util', 'emphas', 'apolog', 'real', 'visual', 'synchron', 'serial', 'standard',
  'categor', 'author', 'memor', 'local', 'capital', 'special', 'final', 'stabil', 'sanit',
  'personal', 'general', 'critic', 'neutral',
];
for (const stem of iseStems) {
  for (const suffix of ['ise', 'ised', 'ises', 'ising', 'isation', 'isations', 'iser']) forms.push(stem + suffix);
}

const pattern = new RegExp(
  '(^|[^A-Za-z0-9.$_])(' + forms.sort((a, b) => b.length - a.length).join('|') + ')(?![A-Za-z0-9_(])',
  'gi',
);

/** Returns each British form found in `text`, with its 1-based line. */
export function britishForms(text) {
  const found = [];
  text.split('\n').forEach((line, i) => {
    if (line.includes('spelling-allow')) return;
    for (const m of line.matchAll(pattern)) found.push({ line: i + 1, word: m[2] });
  });
  return found;
}
