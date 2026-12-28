// Shared pieces of the Draft lab pages: formats, outcome labels and the two chart shapes.
// Used by the tabs (draftlab-view.js) and the printable report (draftlab-report.js).

export const POS = ['QB', 'RB', 'WR', 'TE'];
export const COLOR = { QB: 'var(--pink-t)', RB: 'var(--green)', WR: 'var(--blue)', TE: 'var(--orange)' };
export const pct = (x) => (x == null || Number.isNaN(x) ? '–' : `${Math.round(x * 100)}%`);
export const slot = (rk) => `${Math.ceil(rk / 12)}.${String(((rk - 1) % 12) + 1).padStart(2, '0')}`;
export const nflSlot = (n) => (n == null ? 'Undrafted' : `NFL ${Math.ceil(n / 32) > 7 ? 7 : Math.ceil(n / 32)}.${String(((n - 1) % 32) + 1).padStart(2, '0')}`);
export const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
export const svgEsc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Star and comet, worked out from each player's season finishes so every page agrees whatever
// the study file says. Both have a star-level season in their first three years (top 5 at QB or
// TE, top 12 at RB or WR). A star backs it with a second starter-level season (the hit line: top
// 12 at QB or TE, top 24 at RB, top 36 at WR); a comet does not. Both are hits.
export function tierPlayers(d) {
  if (d.tiered) return d;
  const near = d.near || d.start;
  for (const p of d.players) {
    if (!Array.isArray(p.ranks)) { p.comet = p.comet || 0; continue; }
    const two = p.ranks.filter((r) => r != null).sort((a, b) => a - b).slice(0, 2);
    const peaked = two.length > 0 && two[0] <= d.star[p.p];
    p.star = peaked && two.length > 1 && two[1] <= near[p.p] ? 1 : 0;
    p.comet = peaked && !p.star ? 1 : 0;
  }
  d.tiered = true;
  return d;
}

// What became of a pick: a star, a comet, a hit, a miss, or too early to say (no hit yet and his
// class has not played three seasons). Returns [label, pill tone].
export const OUTCOMES = ['Star', 'Comet', 'Hit', 'Miss', 'Too early'];
export const OUTCOME_COLOR = { Star: 'var(--gold)', Comet: '#a06bff', Hit: 'var(--green)', Miss: 'var(--red)', 'Too early': 'var(--faint)' };
export function outcome(p, settled) {
  if (p.star) return ['Star', 'star'];
  if (p.comet) return ['Comet', 'comet'];
  if (p.hit) return ['Hit', 'good'];
  if (p.c > settled) return ['Too early', 'mid'];
  return ['Miss', 'sell'];
}
export function tally(ps, settled) { const c = Object.fromEntries(OUTCOMES.map((o) => [o, 0])); for (const p of ps) c[outcome(p, settled)[0]]++; return c; }
export const hitsIn = (c) => c.Star + c.Comet + c.Hit;
export const starLine = (d) => `Star: a top-${d.star.RB} season at RB or WR (top ${d.star.QB} at QB or TE) in his first three years, backed by a second starter-level season. Comet: the one big season without a second.`;

// Shares as stacked rows. rows: [{ label, counts: { key: n } }]; keys and colors default to the
// positions (share of each round's picks by position).
export function stackRows(rows, keys = POS, colors = COLOR, { ink = 'var(--gold-ink)', short = (k) => k, aria = 'Share of picks by position in each round', rowH = 34, W = 560, L = 74 } = {}) {
  const R = 8, T = 6;
  const H = T + rows.length * rowH;
  const body = rows.map((r, i) => {
    const tot = keys.reduce((s, p) => s + (r.counts[p] || 0), 0) || 1;
    let x = L;
    const segs = keys.map((p) => {
      const w = ((r.counts[p] || 0) / tot) * (W - L - R);
      const seg = w > 0 ? `<g><title>${svgEsc(`${r.label} · ${p}: ${pct((r.counts[p] || 0) / tot)} of picks`)}</title><rect x="${x + 1}" y="${T + i * rowH + 5}" width="${Math.max(0, w - 2)}" height="${rowH - 12}" rx="4" fill="${colors[p]}"/>${w > 44 ? `<text x="${x + w / 2}" y="${T + i * rowH + rowH / 2 + 4}" text-anchor="middle" font-size="12" font-weight="700" fill="${ink}">${w > 70 ? `${short(p)} ` : ''}${pct((r.counts[p] || 0) / tot)}</text>` : ''}</g>` : '';
      x += w;
      return seg;
    }).join('');
    return `<text x="${L - 10}" y="${T + i * rowH + rowH / 2 + 4}" text-anchor="end" font-size="12" fill="var(--text-2)">${svgEsc(r.label)}</text>${segs}`;
  }).join('');
  return `<div class="wchart lab-chart">${legend(keys, colors)}<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${svgEsc(aria)}">${body}</svg></div>`;
}

export const legend = (names = POS, colors = COLOR) => `<div class="wchart-legend">${names.map((n) => `<span><i style="background:${colors[n]}"></i>${n}</span>`).join('')}</div>`;

// Grouped columns on one axis. groups: [{ label, vals: { name: value } }]; fmt formats a value.
export function groupCols(groups, names, colors, { fmt = pct, max = null, aria = '', W = 560, H = 230 } = {}) {
  const L = 40, R = 8, T = 14, B = 34;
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

// ---- report charts ---------------------------------------------------------------------------------
// One series of horizontal bars, each labelled at the left and valued at its end.
// rows: [{ label, v, note }]; note is a quiet second label (sample size, say).
export function hbars(rows, { max = null, fmt = pct, color = 'var(--gold)', aria = '', labelW = 96, rowH = 24, W = 420 } = {}) {
  const vals = rows.map((r) => r.v).filter((v) => v != null);
  if (!vals.length) return '';
  const top = max || Math.max(...vals) || 1, R = 46, T = 2, H = T + rows.length * rowH;
  const body = rows.map((r, i) => {
    const y = T + i * rowH, w = r.v == null ? 0 : Math.max(2, (Math.max(0, r.v) / top) * (W - labelW - R));
    return `<g><title>${svgEsc(`${r.label}: ${r.v == null ? 'no figure' : fmt(r.v)}${r.note ? ` · ${r.note}` : ''}`)}</title><text x="${labelW - 8}" y="${y + rowH / 2 + 4}" text-anchor="end" font-size="11.5" fill="var(--text-2)">${svgEsc(r.label)}</text><rect x="${labelW}" y="${y + 4}" width="${W - labelW - R}" height="${rowH - 9}" rx="3" fill="var(--surf-2)"/>${r.v == null ? '' : `<rect x="${labelW}" y="${y + 4}" width="${w}" height="${rowH - 9}" rx="3" fill="${r.color || color}"/>`}<text x="${labelW + w + 6}" y="${y + rowH / 2 + 4}" font-size="11.5" font-weight="700" fill="var(--text)">${r.v == null ? '–' : fmt(r.v)}</text></g>`;
  }).join('');
  return `<div class="wchart lab-chart rp-chart"><svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${svgEsc(aria)}">${body}</svg></div>`;
}

// Two bars a row, for a low group against a high group. rows: [{ label, a: { label, v }, b: { label, v } }].
export function pairBars(rows, { names = ['Low group', 'High group'], colors = ['var(--violet-2)', 'var(--gold)'], fmt = pct, aria = '', labelW = 210, W = 640 } = {}) {
  const rowH = 40, R = 150, T = 2, H = T + rows.length * rowH, span = W - labelW - R;
  const body = rows.map((r, i) => {
    const y = T + i * rowH;
    const bar = (g, k) => { const w = Math.max(2, Math.min(1, g.v || 0) * span), yy = y + 5 + k * 15;
      return `<g><title>${svgEsc(`${r.label} · ${g.label}: ${fmt(g.v)}`)}</title><rect x="${labelW}" y="${yy}" width="${w}" height="12" rx="3" fill="${colors[k]}"/><text x="${labelW + w + 6}" y="${yy + 10}" font-size="11" fill="var(--text)"><tspan font-weight="700">${fmt(g.v)}</tspan><tspan fill="var(--muted)" dx="6">${svgEsc(g.label)}</tspan></text></g>`; };
    return `${i ? `<line x1="0" x2="${W}" y1="${y}" y2="${y}" stroke="var(--line)"/>` : ''}<text x="${labelW - 10}" y="${y + rowH / 2 + 4}" text-anchor="end" font-size="11.5" font-weight="600" fill="var(--text)">${svgEsc(r.label)}</text>${bar(r.a, 0)}${bar(r.b, 1)}`;
  }).join('');
  return `<div class="wchart lab-chart rp-chart">${legend(names, Object.fromEntries(names.map((n, i) => [n, colors[i]])))}<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${svgEsc(aria)}">${body}</svg></div>`;
}

// Where things fall along the picks of a draft: one labelled dot each on a pick axis.
// marks: [{ label, at (pick number), color }].
export function pickLine(marks, { picks = 24, aria = '', W = 420 } = {}) {
  const L = 38, R = 38, H = 86, y = 50, x = (p) => L + ((Math.min(picks, Math.max(1, p)) - 1) / (picks - 1)) * (W - L - R);
  const ticks = Array.from({ length: picks / 12 + 1 }, (_, i) => Math.max(1, i * 12)).map((p) => `<line x1="${x(p)}" x2="${x(p)}" y1="${y - 5}" y2="${y + 5}" stroke="var(--line-2)"/><text x="${x(p)}" y="${y + 20}" text-anchor="middle" font-size="10.5" fill="var(--faint)">${slot(p)}</text>`).join('');
  const sorted = [...marks].filter((m) => m.at != null).sort((a, b) => a.at - b.at);
  const dots = sorted.map((m, i) => { const up = i % 2 === 0; return `<g><title>${svgEsc(`${m.label}: around ${slot(Math.round(m.at))}`)}</title><line x1="${x(m.at)}" x2="${x(m.at)}" y1="${y}" y2="${up ? y - 16 : y - 30}" stroke="var(--line-2)"/><circle cx="${x(m.at)}" cy="${y}" r="6" fill="${m.color}" stroke="var(--card)" stroke-width="2"/><text x="${x(m.at)}" y="${up ? y - 20 : y - 34}" text-anchor="middle" font-size="11" font-weight="700" fill="var(--text)">${svgEsc(m.label)} ${slot(Math.round(m.at))}</text></g>`; }).join('');
  return `<div class="wchart lab-chart rp-chart"><svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${svgEsc(aria)}"><line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="var(--line-2)" stroke-width="2"/>${ticks}${dots}</svg></div>`;
}

// A small bar that grows left (cut) or right (lift) from a centre line. v is the change, cap its limit.
export const nudgeBar = (v, cap = 0.2) => { const w = Math.round(Math.min(1, Math.abs(v) / cap) * 50); return `<span class="rp-nudge" title="${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(Math.round(v * 100))}%"><i class="${v >= 0 ? 'up' : 'down'}" style="width:${w}%;${v >= 0 ? 'left:50%' : `right:50%`}"></i></span>`; };
