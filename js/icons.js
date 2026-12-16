// PrepBuddy's icon set: two-tone menu icons, one icon and colour per subject, and action icons
// (navy outline with a yellow part, on a soft tile). Inline SVG, drawn on a 24-unit grid.

const NAVY = '#26357A', Y = '#FFE066', GREY = '#7A829C';
const wrap = (inner, size, label) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'} focusable="false" fill="none" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;

/* ---------- menu (two-tone when selected, grey outline when not) ---------- */
const MENU = {
  home: (s, f) => `<path d="M3 9.5V8a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v1.5z" fill="${f}" stroke="none"/><rect x="3" y="5" width="18" height="16" rx="3" stroke="${s}" stroke-width="2"/><path d="M3 10h18M8 3v4M16 3v4" stroke="${s}" stroke-width="2"/><path d="M8.5 15.5l2.3 2.3 4.7-4.6" stroke="${s}" stroke-width="2"/>`,
  books: (s, f) => `<rect x="4" y="4" width="4.5" height="16" rx="1.2" fill="${f}" stroke="${s}" stroke-width="2"/><rect x="10.5" y="4" width="4.5" height="16" rx="1.2" stroke="${s}" stroke-width="2"/><path d="M17 5.6l2.6-.7 2.4 14.3-2.6.7z" stroke="${s}" stroke-width="2"/>`,
  mistakes: (s, f) => `<path d="M14.5 5.5l4 4L8.5 19.5 4 20l.5-4.5z" fill="${f}" stroke="${s}" stroke-width="2"/><path d="M12.5 7.5l4 4" stroke="${s}" stroke-width="2"/><path d="M15.5 4.5l1-1a1.4 1.4 0 0 1 2 0l2 2a1.4 1.4 0 0 1 0 2l-1 1" stroke="${s}" stroke-width="2"/>`,
  settings: (s, f) => `<circle cx="12" cy="12" r="3.2" fill="${f}" stroke="${s}" stroke-width="2"/><path d="M12 2.8l1.6 2.3 2.7-.7.7 2.7 2.7.7-.7 2.7 2.3 1.5-2.3 1.6.7 2.7-2.7.7-.7 2.7-2.7-.7L12 21.2l-1.6-2.3-2.7.7-.7-2.7-2.7-.7.7-2.7L2.8 12l2.3-1.6-.7-2.7 2.7-.7.7-2.7 2.7.7z" stroke="${s}" stroke-width="1.9"/>`,
  practice: (s, f) => `<circle cx="12" cy="12" r="8.5" fill="${f}" stroke="${s}" stroke-width="2"/><circle cx="12" cy="12" r="4.5" stroke="${s}" stroke-width="2"/><circle cx="12" cy="12" r="1.3" fill="${s}" stroke="none"/>`,
  progress: (s, f) => `<rect x="10.5" y="6" width="3" height="13" rx="1" fill="${f}" stroke="${s}" stroke-width="2"/><rect x="4.5" y="12" width="3" height="7" rx="1" stroke="${s}" stroke-width="2"/><rect x="16.5" y="9" width="3" height="10" rx="1" stroke="${s}" stroke-width="2"/><path d="M3 21h18" stroke="${s}" stroke-width="2"/>`,
};
export const menuIcon = (key, on, size = 22) => wrap((MENU[key] || MENU.home)(on ? NAVY : GREY, on ? Y : 'none'), size);

/* ---------- subjects ---------- */
const SUBJ = {
  biology: ['#18966A', /biolog|生物/, (c) => `<path d="M5 19c0-8.3 5.7-14 14-14 0 8.3-5.7 14-14 14z" fill="${c}" fill-opacity=".2" stroke="${c}" stroke-width="2"/><path d="M5 19l8.5-8.5M10 14h3.5M13.5 10.5v3" stroke="${c}" stroke-width="2"/>`],
  chemistry: ['#0E7C8C', /chemi|化學/, (c) => `<path d="M7.6 14.5h8.8l2.6 4.6A1.6 1.6 0 0 1 17.6 21H6.4A1.6 1.6 0 0 1 5 19.1z" fill="${c}" fill-opacity=".22" stroke="none"/><path d="M9 3h6M10 3v6.5L5 19.1A1.6 1.6 0 0 0 6.4 21h11.2a1.6 1.6 0 0 0 1.4-1.9L14 9.5V3" stroke="${c}" stroke-width="2"/><circle cx="11" cy="17.5" r="1" fill="${c}"/><circle cx="14" cy="16" r=".8" fill="${c}"/>`],
  physics: ['#26357A', /physic|物理/, (c) => `<ellipse cx="12" cy="12" rx="9.5" ry="3.8" stroke="${c}" stroke-width="1.8"/><ellipse cx="12" cy="12" rx="9.5" ry="3.8" transform="rotate(60 12 12)" stroke="${c}" stroke-width="1.8"/><ellipse cx="12" cy="12" rx="9.5" ry="3.8" transform="rotate(120 12 12)" stroke="${c}" stroke-width="1.8"/><circle cx="12" cy="12" r="2.4" fill="${Y}" stroke="${c}" stroke-width="1.5"/>`],
  maths: ['#A3661A', /math|algebra|geometr|calcul|statist|數學/, (c) => `<rect x="3.5" y="3.5" width="17" height="17" rx="4" fill="${c}" fill-opacity=".14" stroke="${c}" stroke-width="2"/><path d="M8 6.5v4M6 8.5h4M14 8.5h4M6.5 14l3 3M9.5 14l-3 3M14 14.5h4M14 17h4" stroke="${c}" stroke-width="1.8"/>`],
  science: ['#2F7FB8', /^science|primary science|general science|general studies|科學|常識/, (c) => `<path d="M9 3.5h6M10 3.5v6.2L4.8 18.3A1.8 1.8 0 0 0 6.4 21h11.2a1.8 1.8 0 0 0 1.6-2.7L14 9.7V3.5" fill="${c}" fill-opacity=".12" stroke="${c}" stroke-width="2" stroke-linejoin="round"/><path d="M7.2 15h9.6" stroke="${c}" stroke-width="2" stroke-linecap="round"/><circle cx="10.5" cy="17.6" r="1" fill="${c}"/><circle cx="13.8" cy="18.2" r=".8" fill="${c}"/>`],
  economics: ['#8A5A12', /econom|經濟/, (c) => `<path d="M3.5 20.5h17" stroke="${c}" stroke-width="2"/><path d="M4 16l5-5 3.5 3L19 7.5" stroke="${c}" stroke-width="2"/><path d="M14.5 7.5H19V12" stroke="${c}" stroke-width="2"/><circle cx="6.5" cy="6.5" r="3" fill="${Y}" stroke="${c}" stroke-width="1.6"/>`],
  english: ['#B0346A', /english|literat|英文|英語/, (c) => `<path d="M3 5.5c3-1 6-.8 9 1v14c-3-1.8-6-2-9-1z" fill="${c}" fill-opacity=".16" stroke="${c}" stroke-width="2"/><path d="M21 5.5c-3-1-6-.8-9 1v14c3-1.8 6-2 9-1z" stroke="${c}" stroke-width="2"/><path d="M15 10h3M15 13h3" stroke="${c}" stroke-width="1.6"/>`],
  chinese: ['#C2452D', /chinese|中文|中國語文/, (c) => `<rect x="3.5" y="3.5" width="17" height="17" rx="4" fill="${c}" fill-opacity=".14" stroke="${c}" stroke-width="2"/><text x="12" y="17" text-anchor="middle" font-size="12" font-weight="700" fill="${c}" stroke="none" font-family="PingFang HK, Microsoft JhengHei, Noto Sans TC, sans-serif">文</text>`],
  history: ['#6B4FB0', /histor|歷史/, (c) => `<path d="M3 9.5L12 4l9 5.5z" fill="${c}" fill-opacity=".2" stroke="${c}" stroke-width="2"/><path d="M6 12v6M10 12v6M14 12v6M18 12v6M3.5 20.5h17" stroke="${c}" stroke-width="2"/>`],
  geography: ['#3E6B2F', /geograph|地理/, (c) => `<circle cx="12" cy="12" r="9" fill="${c}" fill-opacity=".14" stroke="${c}" stroke-width="2"/><path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3z" stroke="${c}" stroke-width="1.8"/>`],
  finance: ['#0E6E4D', /financ|bafs|account|business|理財|會計|企業/, (c) => `<ellipse cx="10" cy="7" rx="6" ry="2.6" fill="${Y}" stroke="${c}" stroke-width="1.8"/><path d="M4 7v4c0 1.4 2.7 2.6 6 2.6s6-1.2 6-2.6V7M4 11v4c0 1.4 2.7 2.6 6 2.6" stroke="${c}" stroke-width="1.8"/><circle cx="17" cy="16.5" r="4" fill="${c}" fill-opacity=".18" stroke="${c}" stroke-width="1.8"/><path d="M17 14.8v3.4" stroke="${c}" stroke-width="1.6"/>`],
};
const OTHER_COLOURS = ['#26357A', '#18966A', '#C2452D', '#6B4FB0', '#0E7C8C', '#A3661A', '#B0346A', '#3E6B2F'];
const OTHER = (c) => `<rect x="4" y="4" width="4.5" height="16" rx="1.2" fill="${c}" fill-opacity=".2" stroke="${c}" stroke-width="2"/><rect x="10.5" y="4" width="4.5" height="16" rx="1.2" stroke="${c}" stroke-width="2"/><path d="M17 5.6l2.6-.7 2.4 14.3-2.6.7z" stroke="${c}" stroke-width="2"/>`;
const SUBJ_ZH = { science: '科學', biology: '生物', chemistry: '化學', physics: '物理', maths: '數學', economics: '經濟', english: '英文', chinese: '中文', history: '歷史', geography: '地理', finance: '理財' };
// The subject's name to show: in Chinese when the app is in Chinese and the subject is one we know.
export function subjectName(subject, lang) {
  if (lang !== 'zh' || !subject) return /^\s*english\s*$/i.test(subject || '') ? 'English Language' : subject || ''; // one name for one subject
  const k = subjectKey(subject);
  return (k && SUBJ_ZH[k]) || subject;
}
export function subjectKey(subject) {
  const s = String(subject || '').toLowerCase();
  if (!s) return null;
  for (const [k, [, re]] of Object.entries(SUBJ)) if (re.test(s)) return k;
  return null;
}
// The subject's colour; books with an unknown subject get a steady colour from their name.
export function subjectColour(subject, fallbackName = '') {
  const k = subjectKey(subject);
  if (k) return SUBJ[k][0];
  let h = 0; for (const ch of String(subject || fallbackName).toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return OTHER_COLOURS[h % OTHER_COLOURS.length];
}
// colour: draw the icon in this colour (e.g. white on a book cover) instead of the subject's own.
export function subjectIcon(subject, size = 22, colour = null, fallbackName = '') {
  const k = subjectKey(subject), c = colour || subjectColour(subject, fallbackName);
  return wrap(k ? SUBJ[k][2](c) : OTHER(c), size);
}
// The icon on a soft tile of its colour.
export function subjectTile(subject, size = 40, fallbackName = '') {
  // 16 Dec 2026 (Alicia: "make them all consistent"): every subject tile is the illustrated one
  return `<span class="stile stile2" style="width:${size}px;height:${size}px" aria-hidden="true">${subjectArt(subject, size)}</span>`;
}

/* ---------- actions ---------- */
const ACT = {
  review: ['#EEF1FB', `<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" stroke="${NAVY}" stroke-width="2"/><path d="M19.5 4.5v4.5H15" stroke="${NAVY}" stroke-width="2"/><circle cx="12" cy="12" r="3" fill="${Y}" stroke="${NAVY}" stroke-width="1.6"/>`],
  mistakes: ['#FDEEEC', `<path d="M14.5 5.5l4 4L8.5 19.5 4 20l.5-4.5z" fill="${Y}" stroke="${NAVY}" stroke-width="2"/><path d="M12.5 7.5l4 4" stroke="${NAVY}" stroke-width="2"/><path d="M15 19.5l1.6 1.6 3.4-3.6" stroke="#B22A1E" stroke-width="2"/>`],
  practise: ['#E5F5EE', `<circle cx="12" cy="12" r="9" stroke="${NAVY}" stroke-width="2"/><path d="M10 8.3l5.6 3.7-5.6 3.7z" fill="${Y}" stroke="${NAVY}" stroke-width="1.8"/>`],
  weak: ['#FFF6CC', `<circle cx="11" cy="13" r="8" stroke="${NAVY}" stroke-width="2"/><circle cx="11" cy="13" r="4.5" fill="${Y}" stroke="${NAVY}" stroke-width="1.8"/><circle cx="11" cy="13" r="1.2" fill="${NAVY}"/><path d="M11 13l9-9M16.5 4H20v3.5" stroke="${NAVY}" stroke-width="2"/>`],
  mock: ['#EEF1FB', `<circle cx="12" cy="13.5" r="7.5" fill="${Y}" stroke="${NAVY}" stroke-width="2"/><path d="M12 13.5V9.5M12 13.5l2.6 1.8M10 2.5h4M12 2.5V6M18.5 6l1.4-1.4" stroke="${NAVY}" stroke-width="2"/>`],
  notes: ['#FFF6CC', `<path d="M6 3h8.5L19 7.5V19a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" stroke="${NAVY}" stroke-width="2"/><path d="M14 3v5h5" stroke="${NAVY}" stroke-width="2"/><path d="M7 11.2h9" stroke="${Y}" stroke-width="3.4"/><path d="M7.5 11.5h7M7.5 15h8M7.5 18h5" stroke="${NAVY}" stroke-width="1.6"/>`],
  // one icon per feature, used everywhere that feature appears
  learn: ['#E5F5EE', `<path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5z" stroke="${NAVY}" stroke-width="2" stroke-linejoin="round"/><path d="M12 6.5v13" stroke="${NAVY}" stroke-width="2"/><path d="M6 9h3.5M14.5 9H18" stroke="${Y}" stroke-width="2.6"/>`],
  test: ['#EEF1FB', `<rect x="5" y="4" width="14" height="17" rx="2" stroke="${NAVY}" stroke-width="2"/><path d="M9 4V2.8h6V4" stroke="${NAVY}" stroke-width="2"/><path d="M8.5 13l2.5 2.5 4.8-5" stroke="${NAVY}" stroke-width="2.2"/><circle cx="17.5" cy="18" r="3" fill="${Y}" stroke="${NAVY}" stroke-width="1.6"/>`],
  homework: ['#FFF0E0', `<rect x="3" y="7" width="18" height="13" rx="2.5" stroke="${NAVY}" stroke-width="2"/><path d="M8.5 7l1.5-2.5h4L15.5 7" stroke="${NAVY}" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="13.5" r="3.6" fill="${Y}" stroke="${NAVY}" stroke-width="2"/>`],
  dictation: ['#E5F5EE', `<path d="M4 9.5h3.5L12 5.5v13L7.5 14.5H4z" fill="${Y}" stroke="${NAVY}" stroke-width="2" stroke-linejoin="round"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" stroke="${NAVY}" stroke-width="2"/>`],
  writing: ['#FDEEEC', `<path d="M5 3.5h9.5L19 8v12.5H5z" stroke="${NAVY}" stroke-width="2" stroke-linejoin="round"/><path d="M8 11h8M8 14.5h5" stroke="${NAVY}" stroke-width="1.6"/><path d="M20.5 11.5l-6.8 6.8-2.7.7.7-2.7 6.8-6.8z" fill="${Y}" stroke="${NAVY}" stroke-width="1.8" stroke-linejoin="round"/>`],
  speaking: ['#F1E9FB', `<rect x="9" y="3" width="6" height="11" rx="3" fill="${Y}" stroke="${NAVY}" stroke-width="2"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7" stroke="${NAVY}" stroke-width="2"/>`],
  listening: ['#E8F2FD', `<path d="M4 15v-3a8 8 0 0 1 16 0v3" stroke="${NAVY}" stroke-width="2"/><rect x="3" y="14" width="5" height="7" rx="2" fill="${Y}" stroke="${NAVY}" stroke-width="2"/><rect x="16" y="14" width="5" height="7" rx="2" fill="${Y}" stroke="${NAVY}" stroke-width="2"/>`],
  sprint: ['#FFF0E0', `<path d="M13 2.5 5 13.5h6l-1 8 8-11h-6z" fill="${Y}" stroke="${NAVY}" stroke-width="2" stroke-linejoin="round"/>`],
  level: ['#FFF6CC', `<path d="M4 20h16" stroke="${NAVY}" stroke-width="2"/><rect x="5" y="13" width="3.5" height="7" rx="1" fill="${Y}" stroke="${NAVY}" stroke-width="1.8"/><rect x="10.25" y="9" width="3.5" height="11" rx="1" stroke="${NAVY}" stroke-width="1.8"/><rect x="15.5" y="5" width="3.5" height="15" rx="1" stroke="${NAVY}" stroke-width="1.8"/>`],
  // Settings blocks
  child: ['#FFF0E0', `<circle cx="12" cy="8" r="4" fill="${Y}" stroke="${NAVY}" stroke-width="2"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" stroke="${NAVY}" stroke-width="2"/>`],
  parent: ['#EEF1FB', `<circle cx="9" cy="7.5" r="3.2" stroke="${NAVY}" stroke-width="2"/><circle cx="17" cy="10" r="2.4" fill="${Y}" stroke="${NAVY}" stroke-width="1.8"/><path d="M3 20a6 6 0 0 1 12 0M14.5 20a4 4 0 0 1 6.5-3" stroke="${NAVY}" stroke-width="2"/>`],
  language: ['#E8F2FD', `<circle cx="12" cy="12" r="9" stroke="${NAVY}" stroke-width="2"/><path d="M3.5 9h17M3.5 15h17" stroke="${NAVY}" stroke-width="1.6"/><path d="M12 3c-2.6 2.5-3.8 5.5-3.8 9s1.2 6.5 3.8 9c2.6-2.5 3.8-5.5 3.8-9S14.6 5.5 12 3z" fill="${Y}" fill-opacity=".6" stroke="${NAVY}" stroke-width="1.8"/>`],
  backup: ['#E5F5EE', `<path d="M7 18.5a4.5 4.5 0 0 1-.6-9 6 6 0 0 1 11.5 1.5 3.8 3.8 0 0 1-.4 7.5z" fill="${Y}" stroke="${NAVY}" stroke-width="2"/><path d="M12 16v-5.5M9.5 12.5L12 10l2.5 2.5" stroke="${NAVY}" stroke-width="2"/>`],
  help: ['#F1E9FB', `<circle cx="12" cy="12" r="9" fill="${Y}" stroke="${NAVY}" stroke-width="2"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.6" stroke="${NAVY}" stroke-width="2"/><circle cx="12" cy="17" r="1.1" fill="${NAVY}"/>`],
  privacy: ['#FDEEEC', `<path d="M12 3l7.5 3v5.5c0 4.5-3.2 8.3-7.5 9.5-4.3-1.2-7.5-5-7.5-9.5V6z" fill="${Y}" stroke="${NAVY}" stroke-width="2"/><path d="M9 12l2.2 2.2L15.5 10" stroke="${NAVY}" stroke-width="2"/>`],
  usage: ['#FFF6CC', `<path d="M4 20V10M10 20V5M16 20v-7M21 20H3" stroke="${NAVY}" stroke-width="2"/><rect x="8.6" y="5" width="2.8" height="15" fill="${Y}" stroke="none" opacity=".8"/>`],
  flashcards: ['#E5F5EE', `<rect x="3" y="6" width="13" height="15" rx="2.5" stroke="${NAVY}" stroke-width="2" transform="rotate(-8 9.5 13.5)"/><rect x="8" y="3.5" width="13" height="15" rx="2.5" fill="${Y}" stroke="${NAVY}" stroke-width="2"/><path d="M12 9.5h5M12 12.5h3.5" stroke="${NAVY}" stroke-width="1.6"/>`],
};
export const actionIcon = (kind, size = 22) => (ACT2[kind] ? `<svg width="${size}" height="${size}" viewBox="0 0 56 56" aria-hidden="true" focusable="false">${ACT2[kind][1]}</svg>` : wrap((ACT[kind] || ACT.practise)[1], size));
export const actionTile = (kind, size = 44) => (ACT2[kind] ? `<span class="atile atile2" style="width:${size}px;height:${size}px" aria-hidden="true"><svg width="${size}" height="${size}" viewBox="0 0 56 56" focusable="false"><rect width="56" height="56" rx="15" fill="${ACT2[kind][0]}"/>${ACT2[kind][1]}</svg></span>` : `<span class="atile" style="width:${size}px;height:${size}px;background:${(ACT[kind] || ACT.practise)[0]}" aria-hidden="true">${actionIcon(kind, Math.round(size * 0.58))}</span>`);

/* ---------- 16 Dec 2026 (Alicia: "icons look ugly and not imaginative"): illustrated subject tiles, full colour on a soft tint ---------- */
const T = (s) => `font-family:var(--ui,sans-serif);font-weight:800;${s || ''}`;
// One rule for every tile: navy outline (2) on every shape, fills from one shared palette, drawing kept inside 8–48.
const N = '#26357A', O = `stroke="${N}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"`;
const RED = '#EF6B5B', BLUE = '#4A9AE8', YEL = '#F7C548', GRN = '#5FCB8A', PUR = '#9B7BE0', ORA = '#F09A4A', PINK = '#F28AB0', W = '#FFFFFF';
const ART = {
  maths: ['#FCE9CF', `<g transform="rotate(-18 28 37)"><rect x="10" y="32" width="36" height="11" rx="2.5" fill="${YEL}" ${O}/><path d="M16 32v4M22 32v2.6M28 32v4M34 32v2.6M40 32v4" ${O}/></g><circle cx="18" cy="17" r="8" fill="${RED}" ${O}/><path d="M14.5 17h7M18 13.5v7" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/><circle cx="38" cy="16" r="8" fill="${BLUE}" ${O}/><path d="M35.2 13.2l5.6 5.6M40.8 13.2l-5.6 5.6" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>`],
  science: ['#DDEEFB', `<path d="M18 34h20l3.6 6.8a2.5 2.5 0 0 1-2.2 3.7H16.6a2.5 2.5 0 0 1-2.2-3.7z" fill="${GRN}"/><path d="M23 11h10v11l9.6 18a3.5 3.5 0 0 1-3.1 5.2h-23a3.5 3.5 0 0 1-3.1-5.2L23 22z" fill="none" ${O}/><path d="M21 11h14" ${O}/><circle cx="24.5" cy="39" r="2" fill="#fff"/><circle cx="31" cy="37.5" r="1.4" fill="#fff"/><circle cx="37" cy="17" r="2.6" fill="${GRN}" ${O}/><circle cx="42" cy="10.5" r="1.9" fill="${GRN}" ${O}/>`],
  english: ['#FBE0EA', `<path d="M8 16c6.6-3 13.3-2.8 20 1v25c-6.7-3.8-13.4-4-20-1z" fill="#fff" ${O}/><path d="M48 16c-6.6-3-13.3-2.8-20 1v25c6.7-3.8 13.4-4 20-1z" fill="#FFF3C9" ${O}/><text x="18" y="33.5" text-anchor="middle" font-size="12" fill="${RED}" style="${T()}">Aa</text><path d="M33 24h9.5M33 29.5h7.5M33 35h9" stroke="${ORA}" stroke-width="2.2" stroke-linecap="round"/>`],
  chinese: ['#FDE3DC', `<g transform="rotate(-7 24 25)"><rect x="10" y="11" width="27" height="27" rx="6" fill="${RED}" ${O}/><text x="23.5" y="31" text-anchor="middle" font-size="17" fill="#fff" style="${T()}">中</text></g><path d="M46 24L37.5 39" stroke="${N}" stroke-width="5.6" stroke-linecap="round"/><path d="M46 24L37.5 39" stroke="${ORA}" stroke-width="2.4" stroke-linecap="round"/><path d="M36.2 40.5l-2.6 5.5 5-3.4z" fill="${N}" ${O}/>`],
  biology: ['#DDF3E8', `<path d="M11 43C11 26 22 13 43 11c0 20-12 32-32 32z" fill="${GRN}" ${O}/><path d="M11 43L34 20M20 34h7M26 28h6M25 29v-6M19 35v-6" stroke="#fff" stroke-width="2" stroke-linecap="round"/><circle cx="41" cy="40" r="6" fill="${RED}" ${O}/><path d="M41 34v12" ${O}/><circle cx="38.6" cy="38.5" r="1.1" fill="${N}"/><circle cx="43.4" cy="41.5" r="1.1" fill="${N}"/>`],
  chemistry: ['#D9F1F3', `<path d="M14.5 33a11.6 11.6 0 0 0 22.6 0z" fill="${PUR}"/><path d="M22.5 10v9.6a12.2 12.2 0 1 0 7 0V10" fill="none" ${O}/><path d="M20.5 10h11" ${O}/><circle cx="22" cy="37" r="1.9" fill="#fff"/><circle cx="29" cy="35" r="1.3" fill="#fff"/><rect x="40.5" y="28" width="5" height="13.5" rx="2.5" fill="${YEL}"/><rect x="39.5" y="14" width="7" height="28" rx="3.5" fill="none" ${O}/>`],
  physics: ['#E3E7F7', `<ellipse cx="28" cy="28" rx="18" ry="7" fill="none" stroke="${BLUE}" stroke-width="2.4"/><ellipse cx="28" cy="28" rx="18" ry="7" fill="none" stroke="${BLUE}" stroke-width="2.4" transform="rotate(60 28 28)"/><ellipse cx="28" cy="28" rx="18" ry="7" fill="none" stroke="${BLUE}" stroke-width="2.4" transform="rotate(120 28 28)"/><circle cx="28" cy="28" r="5" fill="${YEL}" ${O}/><circle cx="44.5" cy="25.5" r="2.8" fill="${RED}" ${O}/><circle cx="18" cy="13" r="2.8" fill="${RED}" ${O}/>`],
  economics: ['#F6E8D2', `<rect x="12" y="32" width="7" height="13" rx="1.5" fill="${YEL}" ${O}/><rect x="24" y="25" width="7" height="20" rx="1.5" fill="${ORA}" ${O}/><rect x="36" y="18" width="7" height="27" rx="1.5" fill="${GRN}" ${O}/><path d="M9 45h38" ${O}/><path d="M11 25l9.5-7.5 7 5L40 11" fill="none" stroke="${RED}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M34.5 11H40v5.5" fill="none" stroke="${RED}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`],
  history: ['#ECE6F8', `<path d="M9 21L28 10l19 11z" fill="${PUR}" ${O}/><rect x="11" y="21" width="34" height="4" rx="1" fill="#fff" ${O}/><rect x="13" y="25" width="5" height="14" fill="#fff" ${O}/><rect x="21" y="25" width="5" height="14" fill="#fff" ${O}/><rect x="30" y="25" width="5" height="14" fill="#fff" ${O}/><rect x="38" y="25" width="5" height="14" fill="#fff" ${O}/><rect x="9" y="39" width="38" height="6" rx="1.5" fill="${YEL}" ${O}/>`],
  geography: ['#E2F0DC', `<circle cx="26" cy="30" r="15" fill="${BLUE}"/><path d="M16 21c3.6-1.6 6.4.2 6.4 3s-3.6 2.8-2.7 5.5 3.6 1.8 2.7 5.4-4.5 2.7-6.3 0C14.3 32.3 13.4 24.6 16 21zM31 17c3.6.2 7.6 3.4 8.6 7.6-2.7.9-5.4-.9-6.3 1.8s1.8 4.5-.9 6.3-3.6-2.7-4.5-5.4.2-5.4 3.1-10.3z" fill="${GRN}"/><circle cx="26" cy="30" r="15" fill="none" ${O}/><path d="M40 8a6.5 6.5 0 0 1 6.5 6.5c0 5-6.5 11-6.5 11s-6.5-6-6.5-11A6.5 6.5 0 0 1 40 8z" fill="${RED}" ${O}/><circle cx="40" cy="14.5" r="2.2" fill="#fff"/>`],
  finance: ['#DCF0E6', `<g transform="rotate(-10 36 21)"><rect x="25" y="14" width="22" height="14" rx="2.5" fill="${GRN}" ${O}/><circle cx="36" cy="21" r="3.4" fill="none" stroke="#fff" stroke-width="1.8"/></g><path d="M10 36v6c0 2 4 3.6 9 3.6s9-1.6 9-3.6v-6" fill="${YEL}" ${O}/><ellipse cx="19" cy="36" rx="9" ry="3.4" fill="${YEL}" ${O}/><path d="M10 27v6c0 2 4 3.6 9 3.6s9-1.6 9-3.6v-6" fill="${YEL}" ${O}/><ellipse cx="19" cy="27" rx="9" ry="3.4" fill="${YEL}" ${O}/><text x="19" y="29.6" text-anchor="middle" font-size="7" fill="${N}" style="${T()}">$</text>`],
};
const ART_OTHER = ['#E8EAF4', `<rect x="12" y="14" width="8" height="30" rx="2" fill="${RED}" ${O}/><rect x="22" y="10" width="8" height="34" rx="2" fill="${BLUE}" ${O}/><rect x="33" y="15" width="8" height="29" rx="2" fill="${YEL}" ${O} transform="rotate(10 37 29.5)"/><path d="M9 45h38" ${O}/><path d="M24.5 15h3M14.5 19h3" stroke="#fff" stroke-width="2" stroke-linecap="round"/>`];
export function subjectArt(subject, size = 48, bare = false) {
  const k = subjectKey(subject), [bg, inner] = (k && ART[k]) || ART_OTHER;
  return `<svg width="${size}" height="${size}" viewBox="0 0 56 56" aria-hidden="true" focusable="false">${bare ? '' : `<rect width="56" height="56" rx="15" fill="${bg}"/>`}${inner}</svg>`;
}
// The soft tint behind a subject's illustration (for a subject-coloured calendar tile)
export const subjectTint = (subject) => { const k = subjectKey(subject); return ((k && ART[k]) || ART_OTHER)[0]; };

/* ---------- 16 Dec 2026 (Alicia: "I like the latest set of icons, that style"): tools and steps in the subject-icon style ---------- */
const ACT2 = {
  notes: ['#FFF3C9', `<path d="M16 10h17l8 8v26a3 3 0 0 1-3 3H16a3 3 0 0 1-3-3V13a3 3 0 0 1 3-3z" fill="#fff" ${O}/><path d="M33 10v8h8" fill="${YEL}" ${O}/><path d="M19 26h16M19 32h16M19 38h10" stroke="${BLUE}" stroke-width="2.4" stroke-linecap="round"/>`],
  flashcards: ['#DDF3E8', `<rect x="18" y="10" width="26" height="32" rx="4" fill="${GRN}" ${O} transform="rotate(8 31 26)"/><rect x="11" y="15" width="26" height="32" rx="4" fill="#fff" ${O}/><text x="24" y="36" text-anchor="middle" font-size="14" fill="${RED}" style="${T()}">A</text>`],
  mock: ['#E3E7F7', `<path d="M24 9h8M28 9v5" ${O} stroke-width="2.4"/><circle cx="28" cy="31" r="16" fill="${YEL}" ${O}/><circle cx="28" cy="31" r="11" fill="#fff" ${O}/><path d="M28 31v-7M28 31l5 3" stroke="${RED}" stroke-width="2.6" stroke-linecap="round"/>`],
  practise: ['#FDE3DC', `<rect x="11" y="14" width="26" height="32" rx="3" fill="#fff" ${O}/><path d="M16 23h12M16 29h14M16 35h9" stroke="#C9CDE0" stroke-width="2.2" stroke-linecap="round"/><path d="M42 12l5 5-15 15-6.5 1.5L27 27z" fill="${YEL}" ${O}/><path d="M38 16l5 5" ${O}/>`],
  weak: ['#FFF3C9', `<circle cx="26" cy="30" r="16" fill="#fff" ${O}/><circle cx="26" cy="30" r="10.5" fill="${RED}" ${O}/><circle cx="26" cy="30" r="5" fill="#fff" ${O}/><path d="M26 30L43 13" ${O} stroke-width="2.4"/><path d="M37.5 11.5l6 .5.5 6" fill="${BLUE}" ${O}/>`],
  learn: ['#DDF3E8', `<path d="M10 15c6-3 12-3 18 1v28c-6-4-12-4-18-1z" fill="#fff" ${O}/><path d="M46 15c-6-3-12-3-18 1v28c6-4 12-4 18-1z" fill="${GRN}" ${O}/><path d="M14 23h9M14 29h9M33 23h9" stroke="${BLUE}" stroke-width="2.2" stroke-linecap="round"/>`],
  mistakes: ['#FDE3DC', `<path d="M37 11l8 8-20 20-10 2 2-10z" fill="${PUR}" ${O}/><path d="M33 15l8 8" ${O}/><path d="M12 45h14" stroke="${RED}" stroke-width="2.6" stroke-linecap="round"/>`],
  test: ['#E3E7F7', `<rect x="12" y="12" width="32" height="35" rx="4" fill="#fff" ${O}/><rect x="21" y="8" width="14" height="8" rx="2.5" fill="${YEL}" ${O}/><path d="M18 26l3 3 5-5M18 37l3 3 5-5" fill="none" stroke="${GRN}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M30 27h8M30 38h8" stroke="#C9CDE0" stroke-width="2.4" stroke-linecap="round"/>`],
  review: ['#DDEEFB', `<circle cx="28" cy="28" r="17" fill="#fff" ${O}/><path d="M19 25a10 10 0 0 1 17-5" fill="none" stroke="${BLUE}" stroke-width="3" stroke-linecap="round"/><path d="M37 15v6h-6" fill="none" stroke="${BLUE}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><path d="M37 31a10 10 0 0 1-17 5" fill="none" stroke="${GRN}" stroke-width="3" stroke-linecap="round"/><path d="M19 41v-6h6" fill="none" stroke="${GRN}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`],
  homework: ['#DDEEFB', `<rect x="9" y="19" width="38" height="25" rx="5" fill="${BLUE}" ${O}/><path d="M20 19l3.5-6h9l3.5 6" fill="#fff" ${O}/><circle cx="28" cy="31.5" r="7.5" fill="#fff" ${O}/><circle cx="28" cy="31.5" r="3" fill="${YEL}"/><circle cx="40.5" cy="25" r="1.8" fill="${YEL}"/>`],
  dictation: ['#DDF3E8', `<path d="M10 23h7l10-8v26l-10-8h-7z" fill="${YEL}" ${O}/><path d="M33 22a8 8 0 0 1 0 12M38 17a15 15 0 0 1 0 22" fill="none" stroke="${BLUE}" stroke-width="2.6" stroke-linecap="round"/>`],
  writing: ['#FBE0EA', `<rect x="11" y="10" width="26" height="36" rx="3" fill="#fff" ${O}/><path d="M11 17h-3M11 25h-3M11 33h-3M11 41h-3" ${O}/><path d="M17 20h14M17 27h14M17 34h8" stroke="${PINK}" stroke-width="2.2" stroke-linecap="round"/><path d="M45 18l3 3-12 18-4.5 1.5.5-4.5z" fill="${PUR}" ${O}/>`],
  speaking: ['#ECE6F8', `<rect x="21" y="8" width="14" height="24" rx="7" fill="${RED}" ${O}/><path d="M15 27a13 13 0 0 0 26 0" fill="none" ${O} stroke-width="2.4"/><path d="M28 40v7M21 47h14" ${O} stroke-width="2.4"/><path d="M25 15h6M25 21h6" stroke="#fff" stroke-width="2" stroke-linecap="round"/>`],
  listening: ['#DDEEFB', `<path d="M12 33v-5a16 16 0 0 1 32 0v5" fill="none" ${O} stroke-width="2.6"/><rect x="9" y="30" width="10" height="15" rx="4" fill="${BLUE}" ${O}/><rect x="37" y="30" width="10" height="15" rx="4" fill="${BLUE}" ${O}/><path d="M13 34v7M43 34v7" stroke="${YEL}" stroke-width="2.4" stroke-linecap="round"/>`],
  sprint: ['#FFF3C9', `<path d="M31 8L14 31h12l-3 17 19-25H30z" fill="${YEL}" ${O}/>`],
  ask: ['#ECE6F8', `<path d="M12 12h32a4 4 0 0 1 4 4v18a4 4 0 0 1-4 4H26l-9 7v-7h-5a4 4 0 0 1-4-4V16a4 4 0 0 1 4-4z" fill="${YEL}" ${O}/><path d="M23.5 21.5a4.5 4.5 0 1 1 6.5 4c-1.4.7-2 1.6-2 3" fill="none" ${O} stroke-width="2.6"/><circle cx="28" cy="33.5" r="1.7" fill="${N}"/>`],
  level: ['#ECE6F8', `<path d="M28 9l4.5 11.5L45 22l-9.5 7.5L39 42l-11-7-11 7 3.5-12.5L11 22l12.5-1.5z" fill="${YEL}" ${O}/>`],
};
// Section headers on Today: tests (paper + clock), subjects (books + apple), homework (idea bulb)
const HEAD = {
  coming: `<rect x="12" y="10" width="26" height="34" rx="3" fill="#fff" ${O} transform="rotate(-6 25 27)"/><text x="24" y="33" text-anchor="middle" font-size="15" fill="${RED}" style="${T()}" transform="rotate(-6 25 27)">A+</text><circle cx="39" cy="38" r="9" fill="${YEL}" ${O}/><path d="M39 38v-4.5M39 38l3 2" ${O}/>`,
  mastery: `<rect x="11" y="36" width="34" height="7" rx="2" fill="${BLUE}" ${O}/><rect x="14" y="29" width="30" height="7" rx="2" fill="${GRN}" ${O}/><rect x="12" y="22" width="31" height="7" rx="2" fill="${PUR}" ${O}/><circle cx="29" cy="15" r="6" fill="${RED}" ${O}/><path d="M29 9c0-2 1-3 3-3" fill="none" ${O}/>`,
  week: `<rect x="11" y="14" width="34" height="31" rx="5" fill="#fff" ${O}/><path d="M11 19a5 5 0 0 1 5-5h24a5 5 0 0 1 5 5v5H11z" fill="${RED}" ${O}/><path d="M19 10v7M37 10v7" ${O} stroke-width="2.6"/><rect x="17" y="29" width="6" height="5" rx="1.2" fill="${YEL}"/><rect x="25" y="29" width="6" height="5" rx="1.2" fill="${GRN}"/><rect x="33" y="29" width="6" height="5" rx="1.2" fill="${BLUE}"/><rect x="17" y="37" width="6" height="4" rx="1.2" fill="#E3E6F0"/>`,
  results: `<rect x="11" y="12" width="34" height="32" rx="4" fill="#fff" ${O}/><path d="M16 36l7-8 6 4 10-12" fill="none" stroke="${GRN}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="39" cy="20" r="3" fill="${YEL}" ${O}/>`,
  mistakes: `<path d="M37 11l8 8-20 20-10 2 2-10z" fill="${PUR}" ${O}/><path d="M33 15l8 8" ${O}/><path d="M11 45h14" stroke="${RED}" stroke-width="2.6" stroke-linecap="round"/>`,
  trophy: `<path d="M19 11h18v9a9 9 0 0 1-18 0z" fill="${YEL}" ${O}/><path d="M19 14h-5a5 5 0 0 0 5 8M37 14h5a5 5 0 0 1-5 8" fill="none" ${O}/><path d="M28 29v6" ${O} stroke-width="2.6"/><rect x="19" y="35" width="18" height="8" rx="2" fill="${PUR}" ${O}/>`,
  badge: `<path d="M20 9l5 12M36 9l-5 12" stroke="${BLUE}" stroke-width="4" stroke-linecap="round"/><circle cx="28" cy="32" r="12" fill="${YEL}" ${O}/><path d="M28 25l2.2 4.6 5 .6-3.7 3.4 1 5-4.5-2.5-4.5 2.5 1-5-3.7-3.4 5-.6z" fill="#fff" stroke="${N}" stroke-width="1.4" stroke-linejoin="round"/>`,
  gift: `<rect x="12" y="23" width="32" height="21" rx="3" fill="${RED}" ${O}/><rect x="10" y="17" width="36" height="8" rx="2" fill="${PINK}" ${O}/><path d="M28 17v27" stroke="${YEL}" stroke-width="4"/><path d="M28 17c-3-6-10-7-10-3s6 3 10 3zM28 17c3-6 10-7 10-3s-6 3-10 3z" fill="${YEL}" ${O}/>`,
  hw: `<path d="M28 9a12 12 0 0 1 7 21.7V36H21v-5.3A12 12 0 0 1 28 9z" fill="${YEL}" ${O}/><rect x="21" y="36" width="14" height="7" rx="2" fill="#fff" ${O}/><path d="M24 46h8" ${O} stroke-width="2.4"/><path d="M8 18l4 2M48 18l-4 2M28 3v3" stroke="${RED}" stroke-width="2.4" stroke-linecap="round"/>`,
};
export const headIcon = (k, size = 30) => (HEAD[k] ? `<svg width="${size}" height="${size}" viewBox="0 0 56 56" aria-hidden="true" focusable="false"><circle cx="28" cy="28" r="28" fill="#FFE9A8"/>${HEAD[k]}</svg>` : '');
export const hasArt = (k) => !!ACT2[k];

/* ---------- 16 Dec 2026 (Alicia: "so the style is the same across the app"): small inline icons that replace emoji in chips, buttons and tiles ---------- */
const MINI = {
  star: `<path d="M28 6l6.2 14.2 15.3 1.4-11.6 10.1 3.5 15L28 39l-13.4 7.7 3.5-15L6.5 21.6l15.3-1.4z" fill="${YEL}" ${O} stroke-width="3"/>`,
  fire: `<path d="M28 5c3 9 15 14 15 28a15 15 0 0 1-30 0c0-7 4-11 7-14 0 5 2 8 5 9-1-9 1-16 3-23z" fill="#F09A4A" ${O} stroke-width="3"/><path d="M28 30c3 4 7 6 7 11a7 7 0 0 1-14 0c0-4 4-6 7-11z" fill="${YEL}" ${O} stroke-width="2.4"/>`,
  check: `<circle cx="28" cy="28" r="22" fill="${GRN}" ${O} stroke-width="3"/><path d="M17 29l7.5 7.5L40 21" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`,
  paper: `<path d="M14 6h20l10 10v32a3 3 0 0 1-3 3H14a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3z" fill="#fff" ${O} stroke-width="3"/><path d="M34 6v10h10" fill="${YEL}" ${O} stroke-width="3"/><path d="M18 28h18M18 36h18M18 44h10" stroke="${BLUE}" stroke-width="3.4" stroke-linecap="round"/>`,
  target: `<circle cx="26" cy="30" r="21" fill="#fff" ${O} stroke-width="3"/><circle cx="26" cy="30" r="13" fill="${RED}" ${O} stroke-width="3"/><circle cx="26" cy="30" r="5.5" fill="#fff" ${O} stroke-width="2.6"/><path d="M26 30L47 9" ${O} stroke-width="3.4"/><path d="M40 7l8 1 1 8" fill="${BLUE}" ${O} stroke-width="2.6"/>`,
  clock: `<circle cx="28" cy="30" r="21" fill="#fff" ${O} stroke-width="3"/><path d="M28 30V18M28 30l9 5" stroke="${RED}" stroke-width="4" stroke-linecap="round"/><path d="M22 5h12" ${O} stroke-width="4"/>`,
  camera: `<rect x="5" y="17" width="46" height="32" rx="7" fill="${BLUE}" ${O} stroke-width="3"/><path d="M18 17l4-8h12l4 8" fill="#fff" ${O} stroke-width="3"/><circle cx="28" cy="33" r="9.5" fill="#fff" ${O} stroke-width="3"/><circle cx="28" cy="33" r="3.8" fill="${YEL}"/>`,
  image: `<rect x="6" y="9" width="44" height="38" rx="6" fill="#fff" ${O} stroke-width="3"/><path d="M8 43l13-14 9 9 6-6 12 11" fill="${GRN}" ${O} stroke-width="3"/><circle cx="37" cy="21" r="5" fill="${YEL}" ${O} stroke-width="2.6"/>`,
  books: `<rect x="7" y="38" width="42" height="10" rx="3" fill="${BLUE}" ${O} stroke-width="3"/><rect x="11" y="27" width="37" height="11" rx="3" fill="${GRN}" ${O} stroke-width="3"/><rect x="8" y="16" width="38" height="11" rx="3" fill="${PUR}" ${O} stroke-width="3"/>`,
  family: `<circle cx="19" cy="16" r="8" fill="${YEL}" ${O} stroke-width="3"/><path d="M5 47c0-10 6-17 14-17s14 7 14 17z" fill="${BLUE}" ${O} stroke-width="3"/><circle cx="39" cy="25" r="6.5" fill="${YEL}" ${O} stroke-width="3"/><path d="M28 48c0-8 5-13 11-13s11 5 11 13z" fill="${RED}" ${O} stroke-width="3"/>`,
  lock: `<rect x="11" y="25" width="34" height="25" rx="5" fill="${YEL}" ${O} stroke-width="3"/><path d="M18 25v-6a10 10 0 0 1 20 0v6" fill="none" ${O} stroke-width="3.4"/><circle cx="28" cy="36" r="3.4" fill="${N}"/><path d="M28 38v5" ${O} stroke-width="3"/>`,
  info: `<circle cx="28" cy="28" r="22" fill="${BLUE}" ${O} stroke-width="3"/><circle cx="28" cy="17" r="3.6" fill="#fff"/><path d="M28 25v16" stroke="#fff" stroke-width="5" stroke-linecap="round"/>`,
  wrench: `<path d="M38 7a12 12 0 0 0-11 16L8 42a4.2 4.2 0 0 0 6 6l19-19a12 12 0 0 0 16-11l-7 4-6-6 4-7a12 12 0 0 0-2 0z" fill="${PUR}" ${O} stroke-width="3"/>`,
  flag: `<path d="M12 6v44" ${O} stroke-width="4"/><path d="M14 8h28l-6 9 6 9H14z" fill="${RED}" ${O} stroke-width="3"/>`,
  gift: `<rect x="9" y="24" width="38" height="24" rx="3" fill="${RED}" ${O} stroke-width="3"/><rect x="7" y="16" width="42" height="10" rx="2" fill="${PINK}" ${O} stroke-width="3"/><path d="M28 16v32" stroke="${YEL}" stroke-width="5"/>`,
  calendar: `<rect x="7" y="11" width="42" height="38" rx="6" fill="#fff" ${O} stroke-width="3"/><path d="M7 17a6 6 0 0 1 6-6h30a6 6 0 0 1 6 6v6H7z" fill="${RED}" ${O} stroke-width="3"/><path d="M18 6v9M38 6v9" ${O} stroke-width="4"/><rect x="15" y="30" width="7" height="6" rx="1.5" fill="${YEL}"/><rect x="25" y="30" width="7" height="6" rx="1.5" fill="${GRN}"/><rect x="35" y="30" width="7" height="6" rx="1.5" fill="${BLUE}"/>`,
  brain: `<path d="M20 9c-6 0-10 5-9 10-5 2-6 9-2 12-2 5 2 11 8 11 2 4 8 5 11 1V12c-2-3-5-3-8-3zM36 9c6 0 10 5 9 10 5 2 6 9 2 12 2 5-2 11-8 11-2 4-8 5-11 1V12c2-3 5-3 8-3z" fill="${PINK}" ${O} stroke-width="3"/>`,
  report: `<rect x="10" y="6" width="36" height="44" rx="4" fill="#fff" ${O} stroke-width="3"/><path d="M17 38l7-8 6 4 9-12" fill="none" stroke="${GRN}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M17 15h16" stroke="${BLUE}" stroke-width="3.4" stroke-linecap="round"/>`,
  trophy: `<path d="M16 6h24v14a12 12 0 0 1-24 0z" fill="${YEL}" ${O} stroke-width="3"/><path d="M16 10H9a7 7 0 0 0 7 11M40 10h7a7 7 0 0 1-7 11" fill="none" ${O} stroke-width="3"/><path d="M28 32v7" ${O} stroke-width="4"/><rect x="16" y="39" width="24" height="10" rx="3" fill="${PUR}" ${O} stroke-width="3"/>`,
};
export const mi = (k, size = 16) => (MINI[k] ? `<svg class="mi" width="${size}" height="${size}" viewBox="0 0 56 56" aria-hidden="true" focusable="false">${MINI[k]}</svg>` : '');
