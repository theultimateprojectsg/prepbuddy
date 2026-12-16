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
  const c = subjectColour(subject, fallbackName);
  return `<span class="stile" style="width:${size}px;height:${size}px;background:${c}1F" aria-hidden="true">${subjectIcon(subject, Math.round(size * 0.6), null, fallbackName)}</span>`;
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
export const actionIcon = (kind, size = 22) => wrap((ACT[kind] || ACT.practise)[1], size);
export const actionTile = (kind, size = 44) => `<span class="atile" style="width:${size}px;height:${size}px;background:${(ACT[kind] || ACT.practise)[0]}" aria-hidden="true">${actionIcon(kind, Math.round(size * 0.58))}</span>`;

/* ---------- 16 Dec 2026 (Alicia: "icons look ugly and not imaginative"): illustrated subject tiles, full colour on a soft tint ---------- */
const T = (s) => `font-family:var(--ui,sans-serif);font-weight:800;${s || ''}`;
const ART = {
  maths: ['#FCE9CF', `<g transform="rotate(-18 28 37)"><rect x="9" y="31" width="38" height="12" rx="3" fill="#F2B544" stroke="#B9821E" stroke-width="1.4"/><path d="M15 31v4.5M21 31v3M27 31v4.5M33 31v3M39 31v4.5" stroke="#8A5A10" stroke-width="1.6" stroke-linecap="round"/></g><circle cx="17" cy="16" r="8" fill="#E8574A"/><path d="M13.3 16h7.4M17 12.3v7.4" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/><circle cx="39" cy="15" r="8" fill="#3E8EDE"/><path d="M36 12l6 6M42 12l-6 6" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>`],
  science: ['#DDEEFB', `<path d="M23 11h10v11l9.5 17.5a4 4 0 0 1-3.5 6H17a4 4 0 0 1-3.5-6L23 22z" fill="#fff" stroke="#2E6FB0" stroke-width="2.2" stroke-linejoin="round"/><path d="M18.2 33h19.6l3.3 6.3a3 3 0 0 1-2.7 4.4H17.6a3 3 0 0 1-2.7-4.4z" fill="#5FCB8A"/><circle cx="24" cy="38.5" r="2.2" fill="#fff"/><circle cx="31.5" cy="36.5" r="1.5" fill="#fff"/><path d="M20.5 11h15" stroke="#2E6FB0" stroke-width="2.6" stroke-linecap="round"/><circle cx="36" cy="15" r="2.6" fill="#5FCB8A"/><circle cx="41" cy="8.5" r="1.9" fill="#5FCB8A"/>`],
  english: ['#FBE0EA', `<path d="M7 16c7-3.2 14-3 21 1v25c-7-4-14-4.2-21-1z" fill="#fff" stroke="#B5335F" stroke-width="2.2" stroke-linejoin="round"/><path d="M49 16c-7-3.2-14-3-21 1v25c7-4 14-4.2 21-1z" fill="#FFF6D6" stroke="#B5335F" stroke-width="2.2" stroke-linejoin="round"/><text x="17.5" y="34" text-anchor="middle" font-size="12" fill="#B5335F" style="${T()}">Aa</text><path d="M33 24h10M33 29.5h8M33 35h9.5" stroke="#E7A13B" stroke-width="2.2" stroke-linecap="round"/>`],
  chinese: ['#FDE3DC', `<g transform="rotate(-7 24 25)"><rect x="9" y="10" width="29" height="29" rx="6" fill="#D9442F"/><rect x="12" y="13" width="23" height="23" rx="4" fill="none" stroke="#fff" stroke-width="1.3" stroke-opacity=".55"/><text x="23.5" y="31.5" text-anchor="middle" font-size="18" fill="#fff" style="${T()}">中</text></g><path d="M48 22L36.5 41" stroke="#7A4A1E" stroke-width="3.4" stroke-linecap="round"/><path d="M36.5 41l-3 6 5.5-3.8z" fill="#2E2A5A"/>`],
  biology: ['#DDF3E8', `<path d="M12 44C12 25 24 12 45 11c0 21-13 33-33 33z" fill="#4FBF7E" stroke="#1F7A4C" stroke-width="2.2" stroke-linejoin="round"/><path d="M12 44L37 19M21 35h8M27 29h7M26 30v-7M20 36v-6" stroke="#E9FFF1" stroke-width="2" stroke-linecap="round"/><circle cx="42" cy="40" r="6" fill="#E8574A"/><path d="M42 34v12" stroke="#2E2A5A" stroke-width="1.5"/><circle cx="39.5" cy="38.5" r="1.2" fill="#2E2A5A"/><circle cx="44.5" cy="41.5" r="1.2" fill="#2E2A5A"/>`],
  chemistry: ['#D9F1F3', `<path d="M21 9h10M23 9v10a14 14 0 1 0 6 0V9" fill="#fff" stroke="#0E7C8C" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/><path d="M14.3 33a12 12 0 0 0 23.4 0z" fill="#9B7BE0"/><circle cx="22" cy="37" r="2" fill="#fff"/><circle cx="29" cy="35" r="1.4" fill="#fff"/><rect x="40" y="15" width="7" height="27" rx="3.5" fill="#fff" stroke="#0E7C8C" stroke-width="2"/><rect x="41.5" y="29" width="4" height="11.5" rx="2" fill="#F2B544"/>`],
  physics: ['#E3E7F7', `<ellipse cx="28" cy="28" rx="19" ry="7.5" fill="none" stroke="#3E5BC9" stroke-width="2.2"/><ellipse cx="28" cy="28" rx="19" ry="7.5" fill="none" stroke="#3E5BC9" stroke-width="2.2" transform="rotate(60 28 28)"/><ellipse cx="28" cy="28" rx="19" ry="7.5" fill="none" stroke="#3E5BC9" stroke-width="2.2" transform="rotate(120 28 28)"/><circle cx="28" cy="28" r="5" fill="#F2B544"/><circle cx="45.5" cy="25" r="2.6" fill="#E8574A"/><circle cx="17" cy="13" r="2.6" fill="#E8574A"/>`],
  economics: ['#F6E8D2', `<path d="M9 45h38" stroke="#8A5A12" stroke-width="2.2" stroke-linecap="round"/><rect x="12" y="32" width="7" height="13" rx="1.5" fill="#F2B544"/><rect x="23" y="25" width="7" height="20" rx="1.5" fill="#E8963A"/><rect x="34" y="17" width="7" height="28" rx="1.5" fill="#5FCB8A"/><path d="M11 25l10-8 7 5 13-11" fill="none" stroke="#E8574A" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M35 11h6v6" fill="none" stroke="#E8574A" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`],
  history: ['#ECE6F8', `<path d="M8 21L28 9l20 12z" fill="#9B7BE0" stroke="#5A3FA8" stroke-width="2" stroke-linejoin="round"/><rect x="10" y="21" width="36" height="4" rx="1" fill="#fff" stroke="#5A3FA8" stroke-width="1.6"/><path d="M14 27v12M22 27v12M34 27v12M42 27v12" stroke="#5A3FA8" stroke-width="3.4" stroke-linecap="round"/><rect x="8" y="40" width="40" height="5" rx="1.5" fill="#F2B544" stroke="#B9821E" stroke-width="1.4"/>`],
  geography: ['#E2F0DC', `<circle cx="26" cy="29" r="16" fill="#3E8EDE"/><path d="M15 20c4-2 7 0 7 3s-4 3-3 6 4 2 3 6-5 3-7 0c-2-3-3-11 0-15zM31 15c4 0 9 4 10 9-3 1-6-1-7 2s2 5-1 7-4-3-5-6 0-6 3-12z" fill="#5FCB8A"/><path d="M41 6a6.5 6.5 0 0 1 6.5 6.5c0 5-6.5 11-6.5 11s-6.5-6-6.5-11A6.5 6.5 0 0 1 41 6z" fill="#E8574A" stroke="#fff" stroke-width="1.6"/><circle cx="41" cy="12.5" r="2.3" fill="#fff"/>`],
  finance: ['#DCF0E6', `<rect x="25" y="13" width="24" height="15" rx="3" fill="#5FCB8A" stroke="#1F7A4C" stroke-width="1.8" transform="rotate(-10 37 20)"/><circle cx="37" cy="20" r="3.6" fill="none" stroke="#E9FFF1" stroke-width="1.6" transform="rotate(-10 37 20)"/><ellipse cx="19" cy="42" rx="10" ry="3.6" fill="#E3A21F"/><rect x="9" y="35" width="20" height="7" fill="#E3A21F"/><ellipse cx="19" cy="35" rx="10" ry="3.6" fill="#F7C548" stroke="#B9821E" stroke-width="1.4"/><ellipse cx="19" cy="29" rx="10" ry="3.6" fill="#E3A21F"/><rect x="9" y="25" width="20" height="4" fill="#E3A21F"/><ellipse cx="19" cy="25" rx="10" ry="3.6" fill="#F7C548" stroke="#B9821E" stroke-width="1.4"/><text x="19" y="27.6" text-anchor="middle" font-size="7" fill="#8A5A10" style="${T()}">$</text>`],
};
const ART_OTHER = ['#E8EAF4', `<rect x="11" y="13" width="9" height="32" rx="2" fill="#E8574A"/><rect x="22" y="9" width="9" height="36" rx="2" fill="#3E8EDE"/><rect x="34" y="14" width="9" height="31" rx="2" fill="#F2B544" transform="rotate(10 38.5 29.5)"/><path d="M8 45h40" stroke="#26357A" stroke-width="2.4" stroke-linecap="round"/><path d="M24 15h5M13 18h5" stroke="#fff" stroke-width="2" stroke-linecap="round"/>`];
export function subjectArt(subject, size = 48) {
  const k = subjectKey(subject), [bg, inner] = (k && ART[k]) || ART_OTHER;
  return `<svg width="${size}" height="${size}" viewBox="0 0 56 56" aria-hidden="true" focusable="false"><rect width="56" height="56" rx="15" fill="${bg}"/>${inner}</svg>`;
}
