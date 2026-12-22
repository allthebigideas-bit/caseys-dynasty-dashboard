// Shareable PNG posters (Trade summary, Season table), drawn on a canvas with
// the league art: winners across the top, the crest, a gold title ribbon, award
// ribbons, the table, and the slumped players along the bottom.

const BASE_W = 1800;
const PAD = 56;
const FONT = '"Inter", system-ui, sans-serif';
const DISPLAY = '"Barlow Condensed", "Arial Narrow", "Inter", system-ui, sans-serif';

// ---- looks ------------------------------------------------------------------------------------------
// A poster is drawn in the look the dashboard is in: the league's purple and gold, or the
// stadium night game (theme/stadium). A look is its colours (as "r,g,b" so any opacity can be
// asked for), its artwork and a few shape choices.
const LOOKS = {
  crest: {
    deep: '20,7,42', panel: '29,13,61', gold: '242,182,50', gold2: '255,215,104', text: '251,246,255', muted: '196,179,230', accent: '157,77,255', sheen: '140,82,255',
    GOLD: '#f2b632', GOLD2: '#ffd768', GOLD3: '#cf8c17', INK: '#1b1030', TEXT: '#fbf6ff', MUTED: '#c4b3e6', FAINT: '#8f7bb6', GOOD: '#5fe39a', BAD: '#ff8a8a',
    trim: '#5a1fb8', blank: '#3a1a6e', soft: '#d9c2ff',
    art: { hero: '../splash/hero.jpg', bg: '../splash/background.jpg', foot: '../splash/background.jpg', banners: [1, 2, 3, 4, 5].map((i) => `../splash/banner-${i}.jpg`) },
    heroAt: [0.0, 0.12], bannerAt: [0.5, 0.2], footAt: [1, 0.9], bgAlpha: 0.28,
  },
  stadium: {
    deep: '5,19,13', panel: '11,33,24', gold: '255,192,46', gold2: '255,224,138', text: '244,248,242', muted: '165,192,176', accent: '79,195,255', sheen: '244,248,242',
    GOLD: '#ffc02e', GOLD2: '#ffe08a', GOLD3: '#d99414', INK: '#14120a', TEXT: '#f4f8f2', MUTED: '#a5c0b0', FAINT: '#7c9c8a', GOOD: '#86ecb0', BAD: '#ffa3a3',
    trim: '#0e5f8c', blank: '#1a4331', soft: '#a3e2ff',
    art: { hero: '../theme/stadium/hero.jpg', bg: '../theme/stadium/bg.jpg', foot: '../theme/stadium/duds.jpg', banners: [1, 2, 3, 4, 5].map((i) => `../theme/stadium/b${i}.jpg`) },
    heroAt: [0.0, 0.5], bannerAt: [0.0, 0.42], footAt: [1, 0.62], bgAlpha: 0.4,
    scoreboard: true, // titles are a scoreboard panel, headings use the condensed face, the field has yard lines
  },
};
let L = LOOKS.crest;
let GOLD = L.GOLD, GOLD2 = L.GOLD2, INK = L.INK, TEXT = L.TEXT, MUTED = L.MUTED, FAINT = L.FAINT, GOOD = L.GOOD, BAD = L.BAD;
// The look for the export being drawn: called at the top of every exported draw function.
function useLook() {
  L = LOOKS[typeof document !== 'undefined' && document.documentElement.dataset.theme === 'stadium' ? 'stadium' : 'crest'];
  ({ GOLD, GOLD2, INK, TEXT, MUTED, FAINT, GOOD, BAD } = L);
  return L;
}
export function posterLook() { return useLook() === LOOKS.stadium ? 'stadium' : 'crest'; }
const deep = (a) => `rgba(${L.deep},${a})`, panel = (a) => `rgba(${L.panel},${a})`, gold = (a) => `rgba(${L.gold},${a})`, gold2 = (a) => `rgba(${L.gold2},${a})`;
const textA = (a) => `rgba(${L.text},${a})`, mutedA = (a) => `rgba(${L.muted},${a})`, accent = (a) => `rgba(${L.accent},${a})`, sheenA = (a) => `rgba(${L.sheen},${a})`;

const loadImg = (src) => new Promise((res) => {
  const i = new Image();
  i.onload = () => res(i);
  i.onerror = () => res(null);
  i.src = src;
});

// Avatars come from Sleeper's CDN; fetch them as blobs so the canvas stays exportable.
async function loadRemote(url) {
  if (!url) return null;
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    return await createImageBitmap(await r.blob());
  } catch { return null; }
}

function font(px, weight = 600) { return L.scoreboard && weight >= 800 ? `${Math.min(weight, 800)} ${Math.round(px * 1.14)}px ${DISPLAY}` : `${weight} ${px}px ${FONT}`; }

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Draw `img` cropped like CSS background-size: cover + position (px, py in 0..1).
function cover(ctx, img, x, y, w, h, px = 0.5, py = 0.5, zoom = 1) {
  if (!img) return;
  const s = Math.max(w / img.width, h / img.height) * zoom;
  const sw = w / s, sh = h / s;
  const sx = (img.width - sw) * px, sy = (img.height - sh) * py;
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function goldGrad(ctx, y, h) {
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, GOLD2); g.addColorStop(0.55, GOLD); g.addColorStop(1, L.GOLD3);
  return g;
}

// Gold banner ribbon with swallowtail ends and folds, centred on cx.
function ribbon(ctx, cx, y, text, { size = 40, padX = 46 } = {}) {
  ctx.font = font(size, 900);
  const tw = ctx.measureText(text).width;
  const h = size * 1.7, w = tw + padX * 2, x = cx - w / 2;
  const tail = h * 0.75, drop = h * 0.32;
  if (L.scoreboard) {
    // a strip of the scoreboard: black panel, unlit bulbs, amber letters
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 22; ctx.shadowOffsetY = 8;
    ctx.fillStyle = '#060806'; rr(ctx, x, y + drop / 2, w, h, 8); ctx.fill();
    ctx.restore();
    ctx.save(); rr(ctx, x, y + drop / 2, w, h, 8); ctx.clip();
    ctx.fillStyle = gold(0.1);
    for (let by = y + drop / 2 + 5; by < y + drop / 2 + h; by += 7) for (let bx = x + 5; bx < x + w; bx += 7) ctx.fillRect(bx, by, 2, 2);
    ctx.restore();
    ctx.strokeStyle = gold(0.45); ctx.lineWidth = 2; rr(ctx, x, y + drop / 2, w, h, 8); ctx.stroke();
    ctx.save();
    ctx.shadowColor = gold(0.75); ctx.shadowBlur = 16;
    ctx.fillStyle = GOLD; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, cx, y + drop / 2 + h / 2 + 2);
    ctx.restore();
    return y + h + drop;
  }
  // tails
  ctx.fillStyle = '#b97a12';
  for (const side of [-1, 1]) {
    const ex = side < 0 ? x : x + w;
    ctx.beginPath();
    ctx.moveTo(ex - side * 18, y + drop);
    ctx.lineTo(ex + side * tail, y + drop);
    ctx.lineTo(ex + side * (tail - h * 0.32), y + drop + h / 2);
    ctx.lineTo(ex + side * tail, y + drop + h);
    ctx.lineTo(ex - side * 18, y + drop + h);
    ctx.closePath(); ctx.fill();
    // fold shadow
    ctx.fillStyle = '#6e4508';
    ctx.beginPath();
    ctx.moveTo(ex, y + h); ctx.lineTo(ex - side * 18, y + drop + h); ctx.lineTo(ex, y + drop + h); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#b97a12';
  }
  // band
  ctx.fillStyle = goldGrad(ctx, y, h);
  rr(ctx, x, y, w, h, 6); ctx.fill();
  ctx.strokeStyle = L.trim; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(x + 4, y + 4); ctx.lineTo(x + w - 4, y + 4); ctx.moveTo(x + 4, y + h - 4); ctx.lineTo(x + w - 4, y + h - 4); ctx.stroke();
  ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, y + h / 2 + 2);
  return y + h + drop;
}

function initials(s) { return String(s || '?').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase(); }

function avatar(ctx, img, name, x, y, d) {
  ctx.save();
  ctx.beginPath(); ctx.arc(x + d / 2, y + d / 2, d / 2, 0, Math.PI * 2); ctx.closePath();
  ctx.fillStyle = L.blank; ctx.fill(); ctx.clip();
  if (img) ctx.drawImage(img, x, y, d, d);
  else { ctx.fillStyle = TEXT; ctx.font = font(d * 0.38, 800); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(initials(name), x + d / 2, y + d / 2 + 1); }
  ctx.restore();
  ctx.strokeStyle = gold2(.55); ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x + d / 2, y + d / 2, d / 2, 0, Math.PI * 2); ctx.stroke();
}

function fitText(ctx, text, maxW) {
  let t = String(text);
  if (ctx.measureText(t).width <= maxW) return t;
  while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
  return t + '…';
}

// Award card: small ribbon label, avatar, name, stat.
function award(ctx, x, y, w, a, img) {
  const h = 128;
  ctx.fillStyle = a.gloom ? panel(.82) : panel(.82);
  rr(ctx, x, y, w, h, 16); ctx.fill();
  ctx.strokeStyle = a.gloom ? 'rgba(255,138,138,.45)' : gold2(.55); ctx.lineWidth = 2; rr(ctx, x, y, w, h, 16); ctx.stroke();
  // label tab
  ctx.font = font(15, 800);
  const lab = a.label.toUpperCase();
  const lw = ctx.measureText(lab).width + 34;
  ctx.fillStyle = a.gloom ? '#d65a5a' : goldGrad(ctx, y - 14, 30);
  ctx.beginPath(); ctx.moveTo(x + 22, y - 14); ctx.lineTo(x + 22 + lw, y - 14); ctx.lineTo(x + 22 + lw - 10, y + 1); ctx.lineTo(x + 22 + lw, y + 16); ctx.lineTo(x + 22, y + 16); ctx.closePath(); ctx.fill();
  ctx.fillStyle = a.gloom ? '#fff' : INK; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(lab, x + 36, y + 2);
  avatar(ctx, img, a.name, x + 22, y + 34, 70);
  ctx.fillStyle = TEXT; ctx.font = font(26, 800);
  ctx.fillText(fitText(ctx, a.name, w - 130), x + 108, y + 58);
  ctx.fillStyle = a.gloom ? BAD : GOLD2; ctx.font = font(21, 700);
  ctx.fillText(fitText(ctx, a.stat, w - 130), x + 108, y + 92);
}


// Shared frame: backdrop, header art with the crest and title ribbon, and the footer art.
function drawFrame(ctx, W, H, HEADER, FOOT, spec, art) {
  const { hero, bg, crest } = art;
  // backdrop: deep purple with the wide art faded in at the sides
  ctx.fillStyle = deep(1); ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = L.bgAlpha; cover(ctx, bg, 0, HEADER - 40, W, H - HEADER - FOOT + 80, 0.5, 0.35); ctx.globalAlpha = 1;
  const mid = ctx.createLinearGradient(0, 0, W, 0);
  mid.addColorStop(0, deep(.35)); mid.addColorStop(0.2, deep(.9)); mid.addColorStop(0.8, deep(.9)); mid.addColorStop(1, deep(.35));
  ctx.fillStyle = mid; ctx.fillRect(0, HEADER - 40, W, H - HEADER - FOOT + 80);
  if (L.scoreboard) { // chalk yard lines down the field, hash marks between them
    ctx.fillStyle = textA(0.1);
    for (let x = 180; x < W; x += 180) ctx.fillRect(x, HEADER - 40, 2, H - HEADER - FOOT + 80);
    ctx.fillStyle = textA(0.16);
    for (let x = 36; x < W; x += 36) if (x % 180) { ctx.fillRect(x, HEADER + 2, 2, 12); ctx.fillRect(x, H - FOOT - 14, 2, 12); }
  }

  // header art: the celebrating players
  const banner = spec.banner && art.banners ? art.banners[spec.banner] : null;
  if (banner) cover(ctx, banner, 0, 0, Math.round(W * 0.7), HEADER, L.bannerAt[0], L.bannerAt[1], 1.0);
  else if (L.scoreboard && hero) { // the whole picture at the left, faded into the field
    const hw = Math.round(HEADER * hero.width / hero.height);
    cover(ctx, hero, 0, 0, hw, HEADER, L.heroAt[0], L.heroAt[1], 1.0);
    const fade = ctx.createLinearGradient(hw - 300, 0, hw, 0);
    fade.addColorStop(0, deep(0)); fade.addColorStop(1, deep(1));
    ctx.fillStyle = fade; ctx.fillRect(hw - 300, 0, 302, HEADER);
  }
  else cover(ctx, hero, 0, 0, W, HEADER, L.heroAt[0], L.heroAt[1], 1.0);
  const hg = ctx.createLinearGradient(0, 0, W, 0);
  if (banner) { hg.addColorStop(0, deep(0)); hg.addColorStop(0.5, deep(.1)); hg.addColorStop(0.69, deep(.96)); hg.addColorStop(1, deep(1)); }
  else { hg.addColorStop(0, deep(.05)); hg.addColorStop(0.42, deep(.45)); hg.addColorStop(0.62, deep(.92)); hg.addColorStop(1, deep(.98)); }
  ctx.fillStyle = hg; ctx.fillRect(0, 0, W, HEADER);
  const hb = ctx.createLinearGradient(0, HEADER - 140, 0, HEADER);
  hb.addColorStop(0, deep(0)); hb.addColorStop(1, deep(1));
  ctx.fillStyle = hb; ctx.fillRect(0, HEADER - 140, W, 140);

  // crest + title block on the right
  const cx = W - 470;
  if (crest) { const cw = 230, ch = cw * crest.height / crest.width; ctx.drawImage(crest, cx - cw / 2, 26, cw, ch); }
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = GOLD2; ctx.font = font(18, 800);
  ctx.fillText(spec.eyebrow.toUpperCase().split('').join(' '), cx, 262);
  ribbon(ctx, cx, 278, spec.title.toUpperCase(), { size: spec.titleSize || 40 });
  ctx.fillStyle = MUTED; ctx.font = font(19, 500); ctx.textAlign = 'center';
  ctx.fillText(spec.subtitle, cx, 404);

}

function drawFooter(ctx, W, H, FOOT, spec, art) {
  const bg = art.foot || art.bg;
  // footer: the slumped players, faded up into the page
  const fy = H - FOOT;
  cover(ctx, bg, 0, fy, W, FOOT, L.footAt[0], L.footAt[1], 1);
  const fg = ctx.createLinearGradient(0, fy, 0, H);
  fg.addColorStop(0, deep(1)); fg.addColorStop(0.3, deep(.35)); fg.addColorStop(1, deep(.05));
  ctx.fillStyle = fg; ctx.fillRect(0, fy, W, FOOT);
  const fl = ctx.createLinearGradient(0, 0, W, 0);
  fl.addColorStop(0, deep(.9)); fl.addColorStop(0.42, deep(.35)); fl.addColorStop(1, deep(0));
  ctx.fillStyle = fl; ctx.fillRect(0, fy, W, FOOT);
  if (spec.footLabel) {
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = BAD; ctx.font = font(15, 800); ctx.fillText(spec.footLabel.title.toUpperCase().split('').join(' '), PAD, H - 120);
    ctx.fillStyle = TEXT; ctx.font = font(30, 800); ctx.fillText(spec.footLabel.text, PAD, H - 82);
  }
  ctx.fillStyle = FAINT; ctx.font = font(15, 600); ctx.textAlign = 'left';
  ctx.fillText(`Casey's Dynasty Dashboard · ${new Date().toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}`, PAD, H - 34);

}

const artCache = {};
async function loadArt() {
  const look = useLook();
  try { await Promise.all([document.fonts.load(`600 20px ${FONT}`), document.fonts.load(`800 20px ${FONT}`), document.fonts.load(`900 20px ${FONT}`), ...(look.scoreboard ? [document.fonts.load(`800 20px ${DISPLAY}`)] : [])]); } catch { /* system font */ }
  const key = look === LOOKS.stadium ? 'stadium' : 'crest';
  if (!artCache[key]) {
    artCache[key] = (async () => {
      const [hero, bg, foot] = await Promise.all([loadImg(look.art.hero), loadImg(look.art.bg), loadImg(look.art.foot)]);
      const banners = Object.fromEntries(await Promise.all(look.art.banners.map(async (src, i) => [i + 1, await loadImg(src)])));
      return { hero, bg, foot, banners };
    })();
  }
  const crest = await loadImg(globalThis.CDD_CREST || '../splash/crest.png');
  return { ...(await artCache[key]), crest };
}

const kfmt = (v) => (Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(Math.abs(v) >= 100000 ? 0 : 1)}k` : String(Math.round(v)));

// Line chart panel: one line per series, with each team's logo and name at the end.
// chart = { title, series: [{ name, color, avatar, strong, points: [{ at, v }] }], marks: [{ at, label }] }
function lineChart(ctx, x, y, w, h, chart, imgs) {
  ctx.fillStyle = panel(.92); rr(ctx, x, y, w, h, 18); ctx.fill();
  ctx.strokeStyle = gold(.45); ctx.lineWidth = 2; rr(ctx, x, y, w, h, 18); ctx.stroke();
  ctx.fillStyle = GOLD2; ctx.font = font(16, 800); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillText((chart.title || '').toUpperCase().split('').join(' '), x + 28, y + 40);
  const L = x + 96, R = x + w - 300, T = y + 70, B = y + h - 56;
  const all = chart.series.flatMap((sr) => sr.points);
  if (!all.length) return;
  const t0 = Math.min(...all.map((p) => p.at)), t1 = Math.max(...all.map((p) => p.at));
  let lo = Math.min(...all.map((p) => p.v)), hi = Math.max(...all.map((p) => p.v));
  const pad = (hi - lo) * 0.08 || hi * 0.05 || 1; lo = Math.max(0, lo - pad); hi += pad;
  const X = (t) => L + ((t - t0) / Math.max(1, t1 - t0)) * (R - L);
  const Y = (v) => T + (1 - (v - lo) / Math.max(1, hi - lo)) * (B - T);
  // grid
  ctx.font = font(17, 600); ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (let i = 0; i <= 4; i++) {
    const v = lo + (i / 4) * (hi - lo), yy = Y(v);
    ctx.strokeStyle = mutedA(.16); ctx.lineWidth = 1; ctx.setLineDash([4, 6]);
    ctx.beginPath(); ctx.moveTo(L, yy); ctx.lineTo(R, yy); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = MUTED; ctx.fillText(kfmt(v), L - 14, yy);
  }
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  const d = new Date(t0); d.setDate(1); d.setMonth(d.getMonth() + 1);
  const months = [];
  for (; d.getTime() <= t1; d.setMonth(d.getMonth() + 1)) months.push(new Date(d));
  const every = Math.max(1, Math.ceil(months.length / 14));
  months.forEach((m, i) => { if (i % every) return; ctx.fillStyle = MUTED; ctx.fillText(m.getMonth() === 0 ? String(m.getFullYear()) : m.toLocaleDateString(undefined, { month: 'short' }), X(m.getTime()), B + 34); });
  for (const mk of chart.marks || []) {
    if (mk.at < t0 || mk.at > t1) continue;
    ctx.strokeStyle = gold(.55); ctx.setLineDash([6, 6]); ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(X(mk.at), T); ctx.lineTo(X(mk.at), B); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = GOLD2; ctx.font = font(15, 700); ctx.textAlign = 'left'; ctx.fillText(mk.label, X(mk.at) + 8, T + 14);
  }
  // lines: faint ones first
  const order = chart.series.map((sr, i) => i).sort((a, b) => (chart.series[a].strong ? 1 : 0) - (chart.series[b].strong ? 1 : 0));
  for (const i of order) {
    const sr = chart.series[i];
    ctx.strokeStyle = sr.color; ctx.lineWidth = sr.strong ? 5 : 2.6; ctx.globalAlpha = sr.faint ? 0.3 : 1; ctx.lineJoin = 'round';
    ctx.beginPath(); sr.points.forEach((p, j) => (j ? ctx.lineTo(X(p.at), Y(p.v)) : ctx.moveTo(X(p.at), Y(p.v)))); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  // end labels, spaced apart
  const n = chart.series.length, GAP = Math.min(44, (B - T) / Math.max(1, n - 1));
  const ends = chart.series.map((sr, i) => { const p = sr.points[sr.points.length - 1]; return { i, y: Y(p.v), ly: Y(p.v), x: X(p.at), v: p.v }; }).sort((a, b) => a.y - b.y);
  for (let j = 0; j < ends.length; j++) ends[j].ly = Math.max(ends[j].ly, j ? ends[j - 1].ly + GAP : T);
  for (let j = ends.length - 1; j >= 0; j--) ends[j].ly = Math.min(ends[j].ly, j < ends.length - 1 ? ends[j + 1].ly - GAP : B);
  const lx = R + 30;
  for (const e of ends) {
    const sr = chart.series[e.i];
    ctx.globalAlpha = sr.faint ? 0.45 : 1;
    ctx.strokeStyle = sr.color; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(e.x + 4, e.y); ctx.lineTo(lx - 4, e.ly); ctx.stroke();
    ctx.beginPath(); ctx.arc(lx + 17, e.ly, 19, 0, Math.PI * 2); ctx.strokeStyle = sr.color; ctx.lineWidth = 3; ctx.stroke();
    avatar(ctx, imgs[e.i], sr.name, lx, e.ly - 17, 34);
    ctx.fillStyle = sr.strong ? GOLD2 : TEXT; ctx.font = font(sr.strong ? 21 : 19, sr.strong ? 800 : 700); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(fitText(ctx, sr.name, 170), lx + 46, e.ly - 9);
    ctx.fillStyle = MUTED; ctx.font = font(16, 600);
    ctx.fillText(kfmt(e.v), lx + 46, e.ly + 12);
    ctx.globalAlpha = 1;
  }
}

/**
 * spec = {
 *   file, title, eyebrow, subtitle,
 *   awards: [{ label, name, stat, avatar, gloom }],
 *   groups: [{ label, cols: [{ label, sub, w, align, key, hero }] }],   // first group should hold rank + name
 *   rows: [{ name, sub, avatar, isMe, cutAfter, cells: { key: { text, color, bold, bar } } }],
 *   notes: [string], footLabel
 * }
 */
export async function drawPoster(spec) {
  const W = spec.width || BASE_W;
  const art = await loadArt();
  const avs = await Promise.all(spec.rows.map((r) => loadRemote(r.avatar)));
  const awardAvs = await Promise.all((spec.awards || []).map((a) => loadRemote(a.avatar)));
  const chartAvs = spec.chart ? await Promise.all(spec.chart.series.map((x) => loadRemote(x.avatar))) : [];

  const ROW = 70, HEAD1 = 40, HEAD2 = 62;
  const HEADER = 430, AWARDS = (spec.awards || []).length ? 190 : 0;
  const CHART = spec.chart ? 700 : 0;
  const tableH = HEAD1 + HEAD2 + spec.rows.length * ROW + 24;
  const notesH = 40 + (spec.notes || []).length * 30;
  const FOOT = 250;
  const H = HEADER + AWARDS + CHART + tableH + notesH + FOOT;

  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');

  drawFrame(ctx, W, H, HEADER, FOOT, spec, art);

  // awards row
  let y = HEADER + 10;
  if (AWARDS) {
    const n = spec.awards.length, gap = 24, aw = (W - PAD * 2 - gap * (n - 1)) / n;
    spec.awards.forEach((a, i) => award(ctx, PAD + i * (aw + gap), y + 26, aw, a, awardAvs[i]));
    y += AWARDS;
  }

  if (CHART) { lineChart(ctx, PAD, y + 10, W - PAD * 2, CHART - 40, spec.chart, chartAvs); y += CHART; }

  // table panel
  const tx = PAD, tw = W - PAD * 2;
  ctx.fillStyle = panel(.92); rr(ctx, tx, y, tw, tableH, 18); ctx.fill();
  ctx.strokeStyle = gold(.45); ctx.lineWidth = 2; rr(ctx, tx, y, tw, tableH, 18); ctx.stroke();

  // column geometry: widths are weights; name column takes what's left
  const cols = spec.groups.flatMap((g) => g.cols.map((col) => ({ ...col, group: g })));
  const fixed = cols.reduce((s, col) => s + (col.w || 0), 0);
  const flexW = tw - 36 - fixed;
  let cxp = tx + 18;
  for (const col of cols) { col.x = cxp; col.width = col.w || flexW; cxp += col.width; }

  // group header row
  let gy = y + 12;
  for (const g of spec.groups) {
    const gc = cols.filter((col) => col.group === g);
    if (!g.label) continue;
    const gx = gc[0].x + 6, gw = gc.reduce((s, col) => s + col.width, 0) - 12;
    ctx.fillStyle = g.hero ? gold(.18) : accent(.18);
    rr(ctx, gx, gy, gw, 30, 8); ctx.fill();
    ctx.fillStyle = g.hero ? GOLD2 : L.soft; ctx.font = font(14, 800); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(g.label.toUpperCase().split('').join(' '), gx + gw / 2, gy + 15);
  }
  // column header row (label + small sub-label)
  const hy = y + HEAD1 + 8;
  for (const col of cols) {
    const al = col.align || 'right';
    const x = al === 'right' ? col.x + col.width - 10 : al === 'center' ? col.x + col.width / 2 : col.x + 10;
    ctx.textAlign = al; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = col.hero ? GOLD2 : TEXT; ctx.font = font(col.hero ? 17 : 16, 800);
    ctx.fillText(col.label, x, hy + 22);
    if (col.sub) { ctx.fillStyle = FAINT; ctx.font = font(13, 600); ctx.fillText(col.sub, x, hy + 42); }
  }
  ctx.strokeStyle = gold(.5); ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(tx + 18, y + HEAD1 + HEAD2 + 4); ctx.lineTo(tx + tw - 18, y + HEAD1 + HEAD2 + 4); ctx.stroke();

  // highlight the hero columns
  for (const col of cols.filter((x) => x.hero)) {
    ctx.fillStyle = gold(.07);
    ctx.fillRect(col.x + 4, y + HEAD1 + 6, col.width - 8, HEAD2 + spec.rows.length * ROW);
  }

  // rows
  let ry = y + HEAD1 + HEAD2 + 8;
  spec.rows.forEach((r, i) => {
    if (r.total) {
      ctx.fillStyle = gold(.08); ctx.fillRect(tx + 18, ry, tw - 36, ROW);
      ctx.strokeStyle = gold(.7); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(tx + 18, ry); ctx.lineTo(tx + tw - 18, ry); ctx.stroke();
    } else if (i % 2 === 1) { ctx.fillStyle = 'rgba(255,255,255,.035)'; ctx.fillRect(tx + 18, ry, tw - 36, ROW); }
    if (r.isMe) {
      ctx.fillStyle = gold(.10); ctx.fillRect(tx + 18, ry, tw - 36, ROW);
      ctx.fillStyle = GOLD; ctx.fillRect(tx + 18, ry + 6, 5, ROW - 12);
    }
    for (const col of cols) {
      const al = col.align || 'right';
      const mid = ry + ROW / 2;
      if (col.key === '#' && r.total) continue;
      if (col.key === 'name' && r.total) {
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = GOLD2; ctx.font = font(21, 900);
        ctx.fillText(fitText(ctx, r.name, col.width - 20), col.x + 10, mid + 1);
        continue;
      }
      if (col.key === '#') {
        const rank = r.rank ?? i + 1, d = 40, bx = col.x + col.width / 2 - d / 2;
        ctx.beginPath(); ctx.arc(bx + d / 2, mid, d / 2, 0, Math.PI * 2);
        ctx.fillStyle = rank <= 3 ? goldGrad(ctx, mid - d / 2, d) : accent(.25); ctx.fill();
        ctx.fillStyle = rank <= 3 ? INK : TEXT; ctx.font = font(18, 900); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(rank), bx + d / 2, mid + 1);
        continue;
      }
      if (col.key === 'name') {
        avatar(ctx, avs[i], r.name, col.x + 8, mid - 24, 48);
        ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = TEXT; ctx.font = font(21, 800);
        ctx.fillText(fitText(ctx, r.name, col.width - 80), col.x + 70, r.sub ? mid - 2 : mid + 8);
        if (r.sub) { ctx.fillStyle = FAINT; ctx.font = font(14, 600); ctx.fillText(fitText(ctx, r.sub, col.width - 80), col.x + 70, mid + 20); }
        continue;
      }
      const cell = r.cells[col.key];
      if (!cell) continue;
      if (cell.wl !== undefined) {
        // one week's result: solid for played, faded with the win chance for projected
        const bw = col.width - 6, bh = ROW - 12, bx = col.x + 3, by = ry + 6;
        const win = cell.wl === 'W', loss = cell.wl === 'L';
        if (win || loss || cell.wl === 'T') {
          ctx.fillStyle = win ? (cell.proj ? 'rgba(47,198,107,.16)' : 'rgba(47,198,107,.55)') : loss ? (cell.proj ? 'rgba(240,90,90,.14)' : 'rgba(240,90,90,.5)') : 'rgba(200,200,200,.25)';
          rr(ctx, bx, by, bw, bh, 5); ctx.fill();
        }
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = cell.proj ? textA(.55) : '#fff'; ctx.font = font(cell.proj ? 15 : 18, 800);
        ctx.fillText(cell.wl || '·', bx + bw / 2, cell.proj && cell.p != null ? mid - 8 : mid + 1);
        if (cell.proj && cell.p != null) { ctx.fillStyle = textA(.6); ctx.font = font(12, 700); ctx.fillText(String(cell.p), bx + bw / 2, mid + 12); }
        continue;
      }
      if (cell.bar != null) {
        const bw = col.width - 92, bx = col.x + 10, by = mid + 4;
        ctx.fillStyle = 'rgba(255,255,255,.1)'; rr(ctx, bx, by, bw, 8, 4); ctx.fill();
        if (cell.bar > 0.005) { ctx.fillStyle = cell.color || GOLD; rr(ctx, bx, by, Math.max(8, bw * Math.min(1, cell.bar)), 8, 4); ctx.fill(); }
        ctx.fillStyle = TEXT; ctx.font = font(18, 800); ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
        ctx.fillText(cell.text, col.x + col.width - 10, mid + 12);
        continue;
      }
      const x = al === 'right' ? col.x + col.width - 10 : al === 'center' ? col.x + col.width / 2 : col.x + 10;
      ctx.textAlign = al; ctx.textBaseline = 'middle';
      ctx.fillStyle = cell.color || TEXT; ctx.font = font(col.hero ? 22 : 19, cell.bold || col.hero ? 800 : 600);
      ctx.fillText(cell.text, x, cell.sub ? mid - 9 : mid + 1);
      if (cell.sub) { ctx.fillStyle = cell.subColor || FAINT; ctx.font = font(14, 700); ctx.fillText(cell.sub, x, mid + 14); }
    }
    ry += ROW;
    if (r.cutAfter) {
      ctx.setLineDash([10, 8]); ctx.strokeStyle = GOLD; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(tx + 18, ry); ctx.lineTo(tx + tw - 18, ry); ctx.stroke(); ctx.setLineDash([]);
      ctx.font = font(12, 900); const lab = 'PLAYOFF LINE'; const lw = ctx.measureText(lab).width + 20;
      ctx.fillStyle = GOLD; rr(ctx, tx + tw - 40 - lw, ry - 11, lw, 22, 11); ctx.fill();
      ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(lab, tx + tw - 40 - lw / 2, ry + 1);
    }
  });

  // notes
  let ny = y + tableH + 34;
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.font = font(16, 500); ctx.fillStyle = MUTED;
  for (const n of spec.notes || []) { ctx.fillText(n, PAD + 6, ny); ny += 30; }

  drawFooter(ctx, W, H, FOOT, spec, art);

  return c;
}

export async function downloadPoster(spec) {
  const c = await drawPoster(spec);
  const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = spec.file || 'caseys-dynasty.png';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return c;
}

// ---- mock draft board ------------------------------------------------------------------------

const POS_COLOR = { QB: '#ff6f93', RB: '#43d885', WR: '#5fb0ff', TE: '#ffb44f' };

/**
 * spec = {
 *   file, title, eyebrow, subtitle, notes, footLabel,
 *   highlight: whose picks carry the gold border ("your", "danvh's"), or false for no one,
 *   rounds: [{ label, picks: [{ pick, owner, avatar, via, isMe, player: { name, pos, school } | null }] }]
 * }
 * Rounds sit side by side (up to four per band), each pick a card: pick number,
 * projected prospect, then the team that owns the pick.
 */
export async function drawMockDraft(spec) {
  const art = await loadArt();
  const perBand = Math.min(4, spec.rounds.length);
  const W = perBand >= 4 ? 2400 : perBand === 3 ? 2000 : 1600;
  const bands = [];
  for (let i = 0; i < spec.rounds.length; i += perBand) bands.push(spec.rounds.slice(i, i + perBand));
  const owners = [...new Set(spec.rounds.flatMap((r) => r.picks.map((p) => p.avatar || '')))];
  const imgs = Object.fromEntries(await Promise.all(owners.map(async (u) => [u, await loadRemote(u)])));

  const CARD = 112, GAP_Y = 12, RHEAD = 74, GAP_X = 28;
  const bandH = (b) => RHEAD + Math.max(...b.map((r) => r.picks.length)) * (CARD + GAP_Y) + 30;
  const HEADER = 430, FOOT = 250;
  const LEGEND = 70;
  const notesH = 30 + (spec.notes || []).length * 30;
  const H = HEADER + LEGEND + bands.reduce((s2, b) => s2 + bandH(b) + 24, 0) + notesH + FOOT;

  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  drawFrame(ctx, W, H, HEADER, FOOT, spec, art);

  // position legend
  let y = HEADER + 8;
  ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.font = font(20, 800);
  let lx = PAD;
  for (const [pos, col] of Object.entries(POS_COLOR)) {
    ctx.fillStyle = col; rr(ctx, lx, y + 14, 58, 32, 8); ctx.fill();
    ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.fillText(pos, lx + 29, y + 31);
    lx += 74;
  }
  ctx.textAlign = 'left'; ctx.fillStyle = MUTED; ctx.font = font(19, 600);
  ctx.fillText(`${spec.highlight === false ? '' : `Gold border = ${spec.highlight || 'your'} picks   ·   `}"via" = original owner of a traded pick   ·   "Need RB · 11th" = picked for a weak room (11th-best RBs in the league)`, lx + 18, y + 31);
  y += LEGEND;

  for (const band of bands) {
    const colW = (W - PAD * 2 - GAP_X * (band.length - 1)) / band.length;
    const bh = bandH(band);
    band.forEach((round, ri) => {
      const x = PAD + ri * (colW + GAP_X);
      // column panel
      ctx.fillStyle = panel(.9); rr(ctx, x, y, colW, bh, 18); ctx.fill();
      ctx.strokeStyle = gold(.4); ctx.lineWidth = 2; rr(ctx, x, y, colW, bh, 18); ctx.stroke();
      // round header
      ctx.fillStyle = goldGrad(ctx, y, RHEAD - 14); rr(ctx, x + 14, y + 14, colW - 28, RHEAD - 24, 12); ctx.fill();
      ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = font(28, 900);
      ctx.fillText(round.label.toUpperCase().split('').join(' '), x + colW / 2, y + 14 + (RHEAD - 24) / 2 + 1);
      round.picks.forEach((pk, i) => {
        const cy = y + RHEAD + 4 + i * (CARD + GAP_Y), cx2 = x + 14, cw = colW - 28;
        ctx.fillStyle = pk.isMe ? gold(.16) : 'rgba(255,255,255,.045)';
        rr(ctx, cx2, cy, cw, CARD, 14); ctx.fill();
        ctx.strokeStyle = pk.isMe ? GOLD : mutedA(.18); ctx.lineWidth = pk.isMe ? 3 : 1.5;
        rr(ctx, cx2, cy, cw, CARD, 14); ctx.stroke();
        // pick number
        ctx.fillStyle = pk.isMe ? GOLD2 : TEXT; ctx.font = font(34, 900); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillText(pk.pick, cx2 + 20, cy + CARD / 2);
        const tx = cx2 + 128, tw = cw - 128 - 18;
        // prospect line
        const pl = pk.player;
        if (pl) {
          const chipW = 50;
          ctx.fillStyle = POS_COLOR[pl.pos] || FAINT; rr(ctx, tx, cy + 16, chipW, 30, 7); ctx.fill();
          ctx.fillStyle = INK; ctx.font = font(17, 900); ctx.textAlign = 'center';
          ctx.fillText(pl.pos || '?', tx + chipW / 2, cy + 32);
          ctx.textAlign = 'left'; ctx.fillStyle = TEXT; ctx.font = font(27, 800);
          const nameW = tw - chipW - 14;
          const nm = fitText(ctx, pl.name, nameW);
          ctx.fillText(nm, tx + chipW + 12, cy + 32);
          if (pl.school) {
            const used = ctx.measureText(nm).width;
            ctx.font = font(17, 500); ctx.fillStyle = FAINT;
            const room = nameW - used - 14;
            if (room > 60) ctx.fillText(fitText(ctx, pl.school, room), tx + chipW + 12 + used + 12, cy + 34);
          }
        } else {
          ctx.fillStyle = FAINT; ctx.font = font(24, 700); ctx.textAlign = 'left';
          ctx.fillText('Best available', tx, cy + 32);
        }
        // why: need / fit tag, right-aligned on the owner line
        let whyW = 0;
        if (pk.why) {
          ctx.font = font(16, 800);
          whyW = ctx.measureText(pk.why).width + 20;
          const wx = cx2 + cw - 16 - whyW, wy = cy + CARD - 44;
          ctx.fillStyle = gold(.16); rr(ctx, wx, wy, whyW, 28, 14); ctx.fill();
          ctx.strokeStyle = gold(.55); ctx.lineWidth = 1.5; rr(ctx, wx, wy, whyW, 28, 14); ctx.stroke();
          ctx.fillStyle = GOLD2; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(pk.why, wx + whyW / 2, wy + 15);
          whyW += 12;
        }
        // owner line
        const ad = 36, oy = cy + CARD - 18 - ad / 2 - 8;
        avatar(ctx, imgs[pk.avatar || ''], pk.owner, tx, oy, ad);
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillStyle = pk.isMe ? GOLD2 : MUTED; ctx.font = font(21, 700);
        const on = fitText(ctx, pk.owner, tw - ad - 12 - whyW);
        ctx.fillText(on, tx + ad + 12, oy + ad / 2 + 1);
        if (pk.via) {
          const ow = ctx.measureText(on).width;
          ctx.font = font(17, 600); ctx.fillStyle = FAINT;
          const room = tw - ad - 12 - ow - 12 - whyW;
          if (room > 50) ctx.fillText(fitText(ctx, `via ${pk.via}`, room), tx + ad + 12 + ow + 12, oy + ad / 2 + 2);
        }
      });
    });
    y += bh + 24;
  }

  let ny = y + 16;
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.font = font(18, 500); ctx.fillStyle = MUTED;
  for (const n of spec.notes || []) { ctx.fillText(n, PAD + 6, ny); ny += 30; }

  drawFooter(ctx, W, H, FOOT, spec, art);
  return c;
}

export async function downloadCanvas(c, file) {
  const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = file || 'caseys-dynasty.png';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return c;
}

// ---- team ledger -----------------------------------------------------------------------------

/**
 * One team's master ledger: the bridge from the starting value to today, then
 * every trade, rookie pick, waiver move and asset change behind it.
 *
 * spec = {
 *   file, title, eyebrow, subtitle, banner,
 *   team: { name, avatar },
 *   bridge: [{ label, text, color, sub }],             // Start, Trades, …, Today
 *   sections: [{ title, total: { text, color }, cols: [{ label, w, align }],
 *                rows: [{ cells: [{ text, color, bold }], faint }], foot: [{ label, text, color }] }],
 *   notes: [string]
 * }
 */
export async function drawLedger(spec) {
  const art = await loadArt();
  const teamImg = await loadRemote(spec.team && spec.team.avatar);
  const chartAvs = spec.chart ? await Promise.all(spec.chart.series.map((x) => loadRemote(x.avatar))) : [];
  const W = 2000;
  const CHART = spec.chart ? 620 : 0;
  const ROWH = 36, SHEAD = 64, CHEAD = 40, FOOTH = 34, GAPS = 30;
  const layout = spec.sections.map((s) => {
    const split = s.rows.length > 16 && s.split !== false ? 2 : 1;
    const per = Math.ceil(s.rows.length / split) || 1;
    const h = SHEAD + CHEAD + per * ROWH + (s.foot || []).length * FOOTH + 24;
    return { s, split, per, h };
  });
  const HEADER = 430, BRIDGE = 190, FOOT = 250;
  const notesH = 30 + (spec.notes || []).length * 30;
  const H = HEADER + BRIDGE + CHART + layout.reduce((a, l) => a + l.h + GAPS, 0) + notesH + FOOT;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  drawFrame(ctx, W, H, HEADER, FOOT, spec, art);

  // team badge on the header art
  if (spec.team) {
    const bx = PAD, by = HEADER - 120;
    ctx.fillStyle = deep(.82); rr(ctx, bx, by, 520, 92, 46); ctx.fill();
    ctx.strokeStyle = gold(.7); ctx.lineWidth = 2; rr(ctx, bx, by, 520, 92, 46); ctx.stroke();
    avatar(ctx, teamImg, spec.team.name, bx + 14, by + 12, 68);
    ctx.fillStyle = TEXT; ctx.font = font(34, 900); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(fitText(ctx, spec.team.name, 400), bx + 98, by + 46);
  }

  // bridge: Start → each step → Today
  let y = HEADER + 20;
  const n = spec.bridge.length, gap = 34, bw = (W - PAD * 2 - gap * (n - 1)) / n, bh = 130;
  spec.bridge.forEach((b, i) => {
    const x = PAD + i * (bw + gap);
    const edge = i === 0 || i === n - 1;
    ctx.fillStyle = edge ? gold(.14) : panel(.92); rr(ctx, x, y, bw, bh, 16); ctx.fill();
    ctx.strokeStyle = edge ? gold(.8) : mutedA(.3); ctx.lineWidth = 2; rr(ctx, x, y, bw, bh, 16); ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = edge ? GOLD2 : MUTED; ctx.font = font(16, 800);
    ctx.fillText(b.label.toUpperCase(), x + bw / 2, y + 36);
    ctx.fillStyle = b.color || TEXT; ctx.font = font(edge ? 40 : 36, 900);
    ctx.fillText(b.text, x + bw / 2, y + 86);
    if (b.sub) { ctx.fillStyle = FAINT; ctx.font = font(15, 600); ctx.fillText(fitText(ctx, b.sub, bw - 16), x + bw / 2, y + 114); }
    if (i < n - 1) {
      ctx.fillStyle = GOLD2; ctx.font = font(28, 900); ctx.textBaseline = 'middle';
      ctx.fillText(i === n - 2 ? '=' : '›', x + bw + gap / 2, y + bh / 2);
    }
  });
  y += BRIDGE;
  if (CHART) { lineChart(ctx, PAD, y, W - PAD * 2, CHART - 30, spec.chart, chartAvs); y += CHART; }

  // sections
  for (const { s, split, per, h } of layout) {
    ctx.fillStyle = panel(.92); rr(ctx, PAD, y, W - PAD * 2, h, 18); ctx.fill();
    ctx.strokeStyle = gold(.45); ctx.lineWidth = 2; rr(ctx, PAD, y, W - PAD * 2, h, 18); ctx.stroke();
    // title tab
    ctx.font = font(22, 900);
    const tw = ctx.measureText(s.title.toUpperCase()).width + 60;
    ctx.fillStyle = goldGrad(ctx, y + 12, 40); rr(ctx, PAD + 20, y + 14, tw, 40, 10); ctx.fill();
    ctx.fillStyle = INK; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(s.title.toUpperCase(), PAD + 50, y + 35);
    if (s.sub) { ctx.fillStyle = MUTED; ctx.font = font(17, 600); ctx.fillText(s.sub, PAD + 40 + tw, y + 35); }
    if (s.total) { ctx.fillStyle = s.total.color || TEXT; ctx.font = font(28, 900); ctx.textAlign = 'right'; ctx.fillText(s.total.text, W - PAD - 28, y + 35); }
    const innerX = PAD + 20, innerW = W - PAD * 2 - 40, cg = 40;
    const colW = (innerW - cg * (split - 1)) / split;
    for (let part = 0; part < split; part++) {
      const cx0 = innerX + part * (colW + cg);
      const weights = s.cols.reduce((a, col) => a + (col.w || 1), 0);
      let xx = cx0;
      const geo = s.cols.map((col) => { const w = (colW * (col.w || 1)) / weights; const g = { x: xx, w, align: col.align || 'right' }; xx += w; return g; });
      const ty = y + SHEAD;
      ctx.font = font(15, 800); ctx.fillStyle = FAINT; ctx.textBaseline = 'middle';
      s.cols.forEach((col, j) => { const g = geo[j]; ctx.textAlign = g.align; ctx.fillText(col.label.toUpperCase(), g.align === 'right' ? g.x + g.w - 8 : g.x + 8, ty + CHEAD / 2); });
      ctx.strokeStyle = mutedA(.25); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(cx0, ty + CHEAD); ctx.lineTo(cx0 + colW, ty + CHEAD); ctx.stroke();
      const rows = s.rows.slice(part * per, (part + 1) * per);
      rows.forEach((r, i) => {
        const ry = ty + CHEAD + i * ROWH;
        if (i % 2 === 1) { ctx.fillStyle = 'rgba(255,255,255,.035)'; ctx.fillRect(cx0, ry, colW, ROWH); }
        ctx.globalAlpha = r.faint ? 0.5 : 1;
        r.cells.forEach((cell, j) => {
          if (!cell) return;
          const g = geo[j];
          ctx.textAlign = g.align; ctx.textBaseline = 'middle';
          ctx.fillStyle = cell.color || TEXT; ctx.font = font(17, cell.bold ? 800 : 600);
          ctx.fillText(fitText(ctx, cell.text, g.w - 16), g.align === 'right' ? g.x + g.w - 8 : g.x + 8, ry + ROWH / 2 + 1);
        });
        ctx.globalAlpha = 1;
      });
      if (!s.rows.length && part === 0) { ctx.fillStyle = FAINT; ctx.font = font(17, 600); ctx.textAlign = 'left'; ctx.fillText(s.empty || 'Nothing in this window.', cx0 + 8, ty + CHEAD + ROWH / 2); }
    }
    let fy = y + SHEAD + CHEAD + per * ROWH + 8;
    for (const f of s.foot || []) {
      ctx.strokeStyle = gold(.35); ctx.beginPath(); ctx.moveTo(innerX, fy); ctx.lineTo(innerX + innerW, fy); ctx.stroke();
      ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillStyle = f.bold ? GOLD2 : MUTED; ctx.font = font(17, f.bold ? 800 : 600);
      ctx.fillText(f.label, innerX + 8, fy + FOOTH / 2);
      ctx.textAlign = 'right'; ctx.fillStyle = f.color || TEXT; ctx.font = font(19, 800);
      ctx.fillText(f.text, innerX + innerW - 8, fy + FOOTH / 2);
      fy += FOOTH;
    }
    y += h + GAPS;
  }

  let ny = y + 10;
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.font = font(17, 500); ctx.fillStyle = MUTED;
  for (const t of spec.notes || []) { ctx.fillText(t, PAD + 6, ny); ny += 30; }
  drawFooter(ctx, W, H, FOOT, spec, art);
  return c;
}

// ---- one card from the page, as a poster -------------------------------------------------------

/**
 * A card rendered from the page (lib/pageshot.js elementToImage) set in the shared poster frame:
 * header art, the league crest, the title on the gold ribbon, the card on a panel, footer art.
 *
 * spec = { title, eyebrow, subtitle, banner (1–5, or none for the trophy art), body: Image, bodyW }
 */
export const CARD_POSTER_W = BASE_W, CARD_BODY_W = BASE_W - 2 * PAD - 2 * 44;

export async function drawCardPoster(spec) {
  const W = BASE_W, HEADER = 430, FOOT = 230, IN = 44;
  const art = await loadArt();
  const bw = CARD_BODY_W, bh = Math.round(spec.body.height * bw / spec.body.width);
  const panelY = HEADER + 6, panelH = bh + 2 * IN;
  const H = panelY + panelH + FOOT;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  // Long titles shrink so the ribbon and its tails stay on the poster.
  let size = 40;
  for (; size > 24; size -= 2) { ctx.font = font(size, 900); if (ctx.measureText(spec.title.toUpperCase()).width + 92 + size * 2.6 <= 900) break; }
  drawFrame(ctx, W, H, HEADER, FOOT, { ...spec, titleSize: size }, art);
  // the card: a glass panel with a gold hairline and a gold cap
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 14;
  ctx.fillStyle = panel(.93); rr(ctx, PAD, panelY, W - 2 * PAD, panelH, 26); ctx.fill();
  ctx.restore();
  const sheen = ctx.createLinearGradient(0, panelY, 0, panelY + 260);
  sheen.addColorStop(0, sheenA(.20)); sheen.addColorStop(1, sheenA(0));
  ctx.fillStyle = sheen; rr(ctx, PAD, panelY, W - 2 * PAD, panelH, 26); ctx.fill();
  ctx.strokeStyle = gold2(.55); ctx.lineWidth = 2; rr(ctx, PAD, panelY, W - 2 * PAD, panelH, 26); ctx.stroke();
  ctx.fillStyle = goldGrad(ctx, panelY - 3, 6); rr(ctx, PAD + 60, panelY - 3, 220, 6, 3); ctx.fill();
  ctx.drawImage(spec.body, PAD + IN, panelY + IN, bw, bh);
  drawFooter(ctx, W, H, FOOT, spec, art);
  return c;
}
