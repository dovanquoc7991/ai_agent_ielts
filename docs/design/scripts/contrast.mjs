// WCAG 2.2 contrast checker for docs/design/tokens.md. Run: node docs/design/scripts/contrast.mjs
// Exit code 1 if any pair is below its minimum. FE can port this to a vitest.
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const L = (h) => { const [r, g, b] = hex(h).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [L(a), L(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const mix = (fg, bg, a) => '#' + hex(fg).map((c, i) => Math.round(c * a + hex(bg)[i] * (1 - a)).toString(16).padStart(2, '0')).join('');

export const light = {
  bg: '#FFFFFF', bgSubtle: '#F5F6FB', surface: '#FFFFFF', border: '#E2E4F0', borderStrong: '#7F85A8',
  text: '#0B1030', textMuted: '#4A5072', textFaint: '#5F6585',
  primary: '#2B2F8F', primaryHover: '#22267A', onPrimary: '#FFFFFF',
  accent: '#6D3DF2', accentHover: '#5B2FD9', onAccent: '#FFFFFF', accentSoft: '#EFEAFE', accentText: '#5B2FD9',
  success: '#0B7A4B', successSoft: '#E3F6EC', warning: '#8A5A00', warningSoft: '#FFF3D6',
  error: '#C0262D', errorSoft: '#FDE8E9', info: '#1F5FD6', infoSoft: '#E4EEFF', focus: '#6D3DF2',
  neutralSoft: '#EEF0F7',
};
export const dark = {
  bg: '#0A0E24', bgSubtle: '#0F1430', surface: '#131841', surfaceRaised: '#1A2050', border: '#2A3163', borderStrong: '#6C74A8',
  text: '#E8EAF8', textMuted: '#A3A9CC', textFaint: '#8D94BD',
  primary: '#8FA0FF', primaryHover: '#A9B6FF', onPrimary: '#0A0E24',
  accent: '#A58BFF', accentHover: '#B9A5FF', onAccent: '#0A0E24', accentSoft: '#251D5C', accentText: '#C4B5FF',
  success: '#3DDC97', warning: '#F5B83D', error: '#FF7A80', info: '#6EA2FF', focus: '#B9A5FF',
};
for (const k of ['success', 'warning', 'error', 'info']) dark[k + 'Soft'] = mix(dark[k], dark.surface, 0.16);
dark.neutralSoft = mix('#A3A9CC', dark.surface, 0.16);

const pairs = (t, dk) => [
  ['text/bg', t.text, t.bg, 4.5], ['text/bgSubtle', t.text, t.bgSubtle, 4.5], ['text/surface', t.text, t.surface, 4.5],
  ['textMuted/bg', t.textMuted, t.bg, 4.5], ['textMuted/bgSubtle', t.textMuted, t.bgSubtle, 4.5], ['textMuted/surface', t.textMuted, t.surface, 4.5],
  ['textFaint/bg', t.textFaint, t.bg, 4.5], ['textFaint/bgSubtle', t.textFaint, t.bgSubtle, 4.5], ['textFaint/surface', t.textFaint, t.surface, 4.5],
  ['primary/bg (link)', t.primary, t.bg, 4.5], ['primary/surface', t.primary, t.surface, 4.5],
  ['onPrimary/primary', t.onPrimary, t.primary, 4.5], ['onPrimary/primaryHover', t.onPrimary, t.primaryHover, 4.5],
  ['onAccent/accent', t.onAccent, t.accent, 4.5], ['onAccent/accentHover', t.onAccent, t.accentHover, 4.5],
  ['accentText/accentSoft', t.accentText, t.accentSoft, 4.5], ['primary/accentSoft', t.primary, t.accentSoft, 4.5],
  ['accent/bg (text)', t.accent, t.bg, 4.5],
  ['borderStrong/bg (input UI)', t.borderStrong, t.bg, 3], ['borderStrong/surface', t.borderStrong, t.surface, 3],
  ['borderStrong/bgSubtle', t.borderStrong, t.bgSubtle, 3],
  ['focus/bg', t.focus, t.bg, 3], ['focus/surface', t.focus, t.surface, 3],
  ...['success', 'warning', 'error', 'info'].flatMap((k) => [
    [`${k}/bg`, t[k], t.bg, 4.5], [`${k}/surface`, t[k], t.surface, 4.5], [`${k}/${k}Soft`, t[k], t[k + 'Soft'], 4.5],
    [`text/${k}Soft`, t.text, t[k + 'Soft'], 4.5],
  ]),
  ['textMuted/neutralSoft', t.textMuted, t.neutralSoft, 4.5],
  ...(dk ? [['textMuted/surfaceRaised', t.textMuted, t.surfaceRaised, 4.5], ['text/surfaceRaised', t.text, t.surfaceRaised, 4.5], ['borderStrong/surfaceRaised', t.borderStrong, t.surfaceRaised, 3]] : []),
];
let fail = 0;
for (const [name, t, dk] of [['LIGHT', light, false], ['DARK', dark, true]]) {
  console.log(`\n${name}`);
  for (const [n, a, b, min] of pairs(t, dk)) {
    const r = ratio(a, b); const ok = r >= min; if (!ok) fail++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${r.toFixed(2).padStart(5)} (min ${min})  ${n}  ${a} on ${b}`);
  }
}
// aurora gradient stops vs white text
for (const s of ['#1B1F6B', '#3A32C8', '#7C4DFF']) console.log(`aurora stop ${s} vs #FFFFFF: ${ratio('#FFFFFF', s).toFixed(2)}`);
console.log(`\nfailures: ${fail}`);
process.exit(fail ? 1 : 0);
