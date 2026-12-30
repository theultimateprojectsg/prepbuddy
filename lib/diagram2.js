// 28 Dec 2026 (Philip: "just do it for all"): server side of the drawings in js/diagram2.js. clean() keeps only what the
// app can draw (the same checks as the app), text() says in words what the picture shows, for the checker, the marker and
// Buddy, who can't see it. Keep FIGURE_PARTS in step with FIGS in js/diagram2.js.
const num = (x) => typeof x === 'number' && Number.isFinite(x);
const arr = (a) => (Array.isArray(a) ? a : []);
const FIGURE_PARTS = {"heart":["right_atrium","right_ventricle","left_atrium","left_ventricle","aorta","pulmonary_artery","vena_cava","pulmonary_vein","septum","valve","bicuspid_valve"],"lungs":["trachea","bronchus","bronchiole","alveoli","lung","diaphragm","rib","intercostal_muscle"],"digestive":["mouth","oesophagus","stomach","liver","gall_bladder","pancreas","small_intestine","large_intestine","rectum","anus"],"eye":["cornea","iris","pupil","lens","ciliary_muscle","suspensory_ligament","retina","fovea","blind_spot","optic_nerve","sclera","choroid"],"ear":["pinna","ear_canal","eardrum","ossicles","semicircular_canals","cochlea","auditory_nerve","eustachian_tube"],"urinary":["kidney","ureter","bladder","urethra","renal_artery","renal_vein","aorta","vena_cava"],"flower":["petal","sepal","anther","filament","stigma","style","ovary","ovule","receptacle"],"leaf":["cuticle","upper_epidermis","palisade_mesophyll","spongy_mesophyll","air_space","xylem","phloem","lower_epidermis","guard_cell","stoma"],"plant":["flower","leaf","stem","root","root_hair"],"microscope":["eyepiece","body_tube","revolving_nosepiece","objective_lens","stage","clip","diaphragm","mirror","coarse_focus","fine_focus","arm","base"],"heating":["test_tube","substance","holder","flame","bunsen_burner"],"gas_collection":["flask","reactants","delivery_tube","gas_jar","gas","water","trough"],"filtration":["filter_funnel","filter_paper","residue","filtrate","beaker"],"distillation":["thermometer","flask","mixture","heat","condenser","water_in","water_out","distillate"],"titration":["burette","tap","clamp","conical_flask","white_tile","stand"],"chromatography":["paper","solvent_front","spot","baseline","solvent","beaker"],"electrolysis":["anode","cathode","electrolyte","battery"],"shadow":["light_source","object","shadow","screen"]};
const CIRCUIT_PARTS = ['cell', 'battery', 'bulb', 'switch', 'switch_open', 'resistor', 'variable_resistor', 'ammeter', 'voltmeter', 'motor', 'buzzer', 'diode', 'led', 'fuse', 'ldr', 'thermistor', 'heater'];
const MOLECULES = ['H2', 'Cl2', 'O2', 'N2', 'HCl', 'H2O', 'NH3', 'CH4', 'CO2'];
const okPart = (c) => c && CIRCUIT_PARTS.includes(c.type);
const OK = {
  coord: (d) => [d.xmin, d.xmax, d.ymin, d.ymax].every(num) && d.xmax > d.xmin && d.ymax > d.ymin && (arr(d.lines).length || arr(d.points).length)
    && arr(d.lines).every((l) => l && arr(l.points).length >= 2 && arr(l.points).every((p) => Array.isArray(p) && num(p[0]) && num(p[1]))),
  flow: (d) => { const N = arr(d.nodes); return ['chain', 'web', 'cycle'].includes(d.layout) && N.length >= 2 && N.length <= 9 && N.every((n) => n && n.id != null && n.label) && new Set(N.map((n) => String(n.id))).size === N.length; },
  venn: (d) => { const S = arr(d.sets); return S.length >= 2 && S.length <= 3 && S.every((s) => s != null && String(s).length); },
  tree: (d) => { const B = arr(d.branches); return B.length >= 2 && B.length <= 4 && B.every((b) => b && b.label != null && (!b.branches || (arr(b.branches).length >= 2 && arr(b.branches).length <= 4))); },
  circuit: (d) => { const S = arr(d.series); return S.length >= 1 && S.length <= 5 && S.every(okPart) && arr(d.parallel).length <= 4 && arr(d.parallel).every((b) => Array.isArray(b) && b.length <= 3 && b.every(okPart)); },
  forces: (d) => arr(d.forces).length >= 1 && arr(d.forces).length <= 6 && arr(d.forces).every((f) => f && (num(f.dir) || ['up', 'down', 'left', 'right', 'up_slope', 'down_slope', 'normal'].includes(f.dir))),
  ray: (d) => (d.setup === 'block' ? num(d.angle) && d.angle > 0 && d.angle < 85 : ['convex', 'concave', 'mirror'].includes(d.setup) && num(d.u) && d.u > 0 && (d.setup === 'mirror' || (num(d.f) && d.f > 0))),
  wave: (d) => ['transverse', 'longitudinal'].includes(d.type),
  energy: (d) => ['exo', 'endo'].includes(d.type),
  boxplot: (d) => num(d.axis_min) && num(d.axis_max) && d.axis_max > d.axis_min && arr(d.plots).length >= 1 && arr(d.plots).length <= 3
    && arr(d.plots).every((p) => p && ['min', 'q1', 'median', 'q3', 'max'].every((k) => num(p[k])) && p.min <= p.q1 && p.q1 <= p.median && p.median <= p.q3 && p.q3 <= p.max),
  magnet: (d) => ['bar', 'attract', 'repel', 'solenoid', 'wire'].includes(d.setup),
  bonding: (d) => (d.type === 'covalent' ? MOLECULES.includes(d.molecule) : d.type === 'ionic' && arr(d.ions).length >= 2 && arr(d.ions).length <= 3
    && arr(d.ions).every((i) => i && i.symbol && arr(i.shells).length >= 1 && arr(i.shells).length <= 4 && arr(i.shells).every((n) => num(n) && n >= 0 && n <= 18))),
  periodic: () => true,
  // 30 Dec 2026 (Philip: "you can draw anything"): a drawing Buddy makes itself, as SVG (made safe here and again in the app)
  svg: (d) => typeof d.svg === 'string' && /^\s*<svg[\s>]/i.test(d.svg) && d.svg.length <= 16000 && /<\/svg>\s*$/i.test(d.svg),
  figure: (d) => !!FIGURE_PARTS[d.figure] && arr(d.parts).some((p) => p && FIGURE_PARTS[d.figure].includes(p.part) && p.label),
  moments: (d) => num(d.length) && d.length > 0 && num(d.pivot) && d.pivot >= 0 && d.pivot <= d.length && arr(d.loads).length >= 1 && arr(d.loads).length <= 4 && arr(d.loads).every((l) => l && num(l.at) && l.at >= 0 && l.at <= d.length),
};
const KINDS = Object.keys(OK);
// a plain copy with short strings and short lists
const tidy = (v, depth = 0) => { if (depth > 6) return undefined; if (typeof v === 'string') return v.slice(0, 60); if (typeof v === 'number' || typeof v === 'boolean') return v;
  if (Array.isArray(v)) return v.slice(0, 24).map((x) => tidy(x, depth + 1)); if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).slice(0, 30).map(([k, x]) => [k.slice(0, 30), tidy(x, depth + 1)])); return undefined; };
const safeSvg = (s) => String(s).replace(/<(script|foreignObject|image|iframe|a|style|use)\b[\s\S]*?(<\/\1>|\/>)/gi, '').replace(/\s(on\w+|href|xlink:href|style)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '').replace(/javascript:/gi, '');
function clean(d) {
  if (!d || !OK[d.kind]) return null;
  try { if (!OK[d.kind](d)) return null; } catch (e) { return null; }
  if (d.kind === 'svg') return { kind: 'svg', svg: safeSvg(d.svg), alt: String(d.alt || '').slice(0, 600) };
  const c = tidy(d);
  if (c.kind === 'figure') c.parts = arr(c.parts).filter((p) => p && FIGURE_PARTS[c.figure].includes(p.part) && p.label).slice(0, 8).map((p) => ({ part: p.part, label: String(p.label).slice(0, 22) }));
  return c;
}
const NAMES = { coord: 'Graph on axes', flow: 'Flow diagram', venn: 'Venn diagram', tree: 'Probability tree', circuit: 'Circuit diagram', forces: 'Forces diagram', ray: 'Ray diagram', wave: 'Wave diagram', energy: 'Energy profile',
  boxplot: 'Box plot', magnet: 'Magnetic field diagram', bonding: 'Bonding diagram', periodic: 'Part of the periodic table', figure: 'Labelled drawing', moments: 'Beam on a pivot', svg: 'Drawing' };
function text(d) {
  if (d.kind === 'svg') { const lab = [...String(d.svg).matchAll(/<text[^>]*>([^<]{1,80})</g)].map((m) => m[1].trim()).filter(Boolean);
    return `[Drawing made for this question: ${String(d.alt || 'no description').slice(0, 600)}${lab.length ? `. Words, letters and numbers on it: ${lab.slice(0, 50).join(', ')}` : ''}]`; }
  if (d.kind === 'figure') return `[Drawing of ${String(d.figure).replace(/_/g, ' ')} drawn by the app. Labelled parts: ${arr(d.parts).map((p) => `"${p.label}" points to the ${String(p.part).replace(/_/g, ' ')}`).join('; ')}]`;
  const { kind, ...rest } = d;
  return `[${NAMES[kind] || 'Diagram'} drawn by the app, from this description: ${JSON.stringify(rest)}]`;
}
module.exports = { KINDS, clean, text, FIGURE_PARTS, CIRCUIT_PARTS, MOLECULES };
