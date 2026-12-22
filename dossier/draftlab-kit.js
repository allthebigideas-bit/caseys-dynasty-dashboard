// Shared pieces of the Draft lab pages: formats, outcome labels and the two chart shapes.
// Used by the tabs (draftlab-view.js) and the printable report (draftlab-report.js).

export const POS = ['QB', 'RB', 'WR', 'TE'];
export const COLOR = { QB: 'var(--pink-t)', RB: 'var(--green)', WR: 'var(--blue)', TE: 'var(--orange)' };
export const pct = (x) => (x == null || Number.isNaN(x) ? '–' : `${Math.round(x * 100)}%`);
export const slot = (rk) => `${Math.ceil(rk / 12)}.${String(((rk - 1) % 12) + 1).padStart(2, '0')}`;
export const nflSlot = (n) => (n == null ? 'Undrafted' : `NFL ${Math.ceil(n / 32) > 7 ? 7 : Math.ceil(n / 32)}.${String(((n - 1) % 32) + 1).padStart(2, '0')}`);
export const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
export const svgEsc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// What became of a pick: a star, a hit, a miss, or too early to say (no hit yet and his class
// hasn't finished three seasons; `settled` is the newest class that has).
export function outcome(p, settled) {
  if (p.star) return ['Star', 'star'];
  if (p.hit) return ['Hit', 'good'];
  if (p.c > settled) return ['Too early', 'mid'];
  return ['Miss', 'sell'];
}

// Shares as stacked rows. rows: [{ label, counts: { key: n } }]; keys and colors default to the
// positions (share of each round's picks by position).
export function stackRows(rows, keys = POS, colors = COLOR, { ink = 'var(--gold-ink)', short = (k) => k, aria = 'Share of picks by position in each round' } = {}) {
  const W = 560, rowH = 34, L = 74, R = 8, T = 6;
  const H = T + rows.length * rowH;
  const body = rows.map((r, i) => {
    const tot = keys.reduce((s, p) => s + (r.counts[p] || 0), 0) || 1;
    let x = L;
    const segs = keys.map((p) => {
      const w = ((r.counts[p] || 0) / tot) * (W - L - R);
      const seg = w > 0 ? `<g><title>${svgEsc(`${r.label} · ${p}: ${pct((r.counts[p] || 0) / tot)} of picks`)}</title><rect x="${x + 1}" y="${T + i * rowH + 5}" width="${Math.max(0, w - 2)}" height="${rowH - 12}" rx="4" fill="${colors[p]}"/>${w > 44 ? `<text x="${x + w / 2}" y="${T + i * rowH + 21}" text-anchor="middle" font-size="12" font-weight="700" fill="${ink}">${w > 70 ? `${short(p)} ` : ''}${pct((r.counts[p] || 0) / tot)}</text>` : ''}</g>` : '';
      x += w;
      return seg;
    }).join('');
    return `<text x="${L - 10}" y="${T + i * rowH + 21}" text-anchor="end" font-size="12" fill="var(--text-2)">${svgEsc(r.label)}</text>${segs}`;
  }).join('');
  return `<div class="wchart lab-chart">${legend(keys, colors)}<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${svgEsc(aria)}">${body}</svg></div>`;
}

export const legend = (names = POS, colors = COLOR) => `<div class="wchart-legend">${names.map((n) => `<span><i style="background:${colors[n]}"></i>${n}</span>`).join('')}</div>`;

// Grouped columns on one axis. groups: [{ label, vals: { name: value } }]; fmt formats a value.
export function groupCols(groups, names, colors, { fmt = pct, max = null, aria = '' } = {}) {
  const W = 560, H = 230, L = 40, R = 8, T = 14, B = 34;
  const all = groups.flatMap((g) => names.map((n) => g.vals[n])).filter((v) => v != null);
  if (!all.length) return '';
  const raw = Math.max(...all) * 1.08 || 1, step = raw > 200 ? 100 : raw > 50 ? 50 : 10;
  const top = max || Math.ceil(raw / step) * step;
  const y = (v) => T + (H - T - B) * (1 - v / top);
  const gw = (W - L - R) / groups.length, bw = Math.min(26, (gw - 14) / names.length - 2);
  const ticks = [0, top / 2, top].map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="var(--faint)">${fmt(v)}</text>`).join('');
  const bars = groups.map((g, gi) => {
    const x0 = L + gi * gw + (gw - (bw + 2) * names.length + 2) / 2;
    return names.map((n, si) => {
      const v = g.vals[n];
      if (v == null) return '';
      const x = x0 + si * (bw + 2), yy = y(v), h = Math.max(1, y(0) - yy), r = Math.min(4, bw / 2, h);
      return `<g><title>${svgEsc(`${g.label} · ${n}: ${fmt(v)}${g.tips && g.tips[n] ? ` · ${g.tips[n]}` : ''}`)}</title><path d="M${x},${y(0)} V${yy + r} Q${x},${yy} ${x + r},${yy} H${x + bw - r} Q${x + bw},${yy} ${x + bw},${yy + r} V${y(0)} Z" fill="${colors[n]}"/></g>`;
    }).join('') + `<text x="${L + gi * gw + gw / 2}" y="${H - B + 16}" text-anchor="middle" font-size="11" fill="var(--muted)">${svgEsc(g.label)}</text>`;
  }).join('');
  return `<div class="wchart lab-chart">${legend(names, colors)}<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${svgEsc(aria)}">${ticks}${bars}</svg></div>`;
}

export const rateBar = (v, cls) => `<div class="oddcell"><span>${pct(v)}</span><div class="bar ${cls}"><i style="width:${Math.round(Math.min(1, v || 0) * 100)}%"></i></div></div>`;


// What the model's traits say about one player, as [label, tone] pairs (tone: good | warn).
export function traitTags(p) {
  const out = [];
  if (p.p === 'QB' && p.qbr != null) out.push(p.qbr >= 25 ? ['Runner', 'good'] : p.qbr < 10 ? ['Pocket passer', 'warn'] : null);
  if (p.p === 'RB' && p.recg != null) out.push(p.recg >= 2.5 ? ['Pass-catcher', 'good'] : p.recg < 1.5 ? ['Few catches', 'warn'] : null);
  if (p.p === 'RB' && p.ypc != null && p.ypc >= 6.3) out.push(['Efficient', 'good']);
  if (p.p === 'WR' && p.cs != null) out.push(p.cs <= 2 ? ['Left early', 'good'] : p.cs >= 4 ? ['Four-year player', 'warn'] : null);
  if (p.p === 'WR' && p.age != null && p.age < 21.5) out.push(['Young', 'good']);
  if (p.p === 'TE' && p.dom != null) out.push(p.dom >= 0.25 ? ['Carried his offence', 'good'] : p.dom < 0.15 ? ['Light production', 'warn'] : null);
  if (p.nfl == null || p.nfl > 105) out.push(['Day-three pick', 'warn']);
  return out.filter(Boolean);
}

// The model's traits in plain words, keyed "position:trait".
export const NUDGE_LABEL = { 'QB:f_qb_rush_g': 'Quarterback: rushing yards a game in his last college season', 'RB:b_rec_g': 'Running back: catches a game in his best college season', 'RB:car_ypc': 'Running back: career yards per carry', 'WR:c_seasons': 'Receiver: left college early (fewer seasons played)', 'WR:age': 'Receiver: young for a rookie', 'TE:b_dom': "Tight end: share of his college team's receiving", 'ALL:lp': 'Any position: NFL draft slot, where the market strays from it' };
