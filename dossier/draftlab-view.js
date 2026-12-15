// Draft lab pages: ten years of rookie drafts (12 teams, 4 rounds), what became of the picks,
// the patterns that held up, and the draft model with its back-test. Gets the study the
// rookie-drafts job publishes (scripts/draft-lab/build.py → draft-lab.json) and returns HTML;
// dossier.js loads it and wires the class picker (data-action labClass); the tabs are #draftlab/<tab> links.

const POS = ['QB', 'RB', 'WR', 'TE'];
const COLOR = { QB: 'var(--pink-t)', RB: 'var(--green)', WR: 'var(--blue)', TE: 'var(--orange)' };
const TABS = [['average', 'Average draft'], ['rounds', 'Positions by round'], ['hits', 'Hits and misses'], ['patterns', 'Patterns'], ['model', 'The model'], ['board', 'Draft board']];
const pct = (x) => (x == null || Number.isNaN(x) ? '–' : `${Math.round(x * 100)}%`);
const slot = (rk) => `${Math.ceil(rk / 12)}.${String(((rk - 1) % 12) + 1).padStart(2, '0')}`;
const nflSlot = (n) => (n == null ? 'Undrafted' : `NFL ${Math.ceil(n / 32) > 7 ? 7 : Math.ceil(n / 32)}.${String(((n - 1) % 32) + 1).padStart(2, '0')}`);
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const svgEsc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// What became of a pick: a star, a hit, a miss, or too early to say (no hit yet and his class
// hasn't finished three seasons; `settled` is the newest class that has).
function outcome(p, settled) {
  if (p.star) return ['Star', 'star'];
  if (p.hit) return ['Hit', 'good'];
  if (p.c > settled) return ['Too early', 'mid'];
  return ['Miss', 'sell'];
}

// Share of each round's picks by position, as stacked rows. rows: [{ label, counts: { QB, RB, WR, TE } }].
function stackRows(rows) {
  const W = 560, rowH = 34, L = 74, R = 8, T = 6;
  const H = T + rows.length * rowH;
  const body = rows.map((r, i) => {
    const tot = POS.reduce((s, p) => s + (r.counts[p] || 0), 0) || 1;
    let x = L;
    const segs = POS.map((p) => {
      const w = ((r.counts[p] || 0) / tot) * (W - L - R);
      const seg = w > 0 ? `<g><title>${svgEsc(`${r.label} · ${p}: ${pct((r.counts[p] || 0) / tot)} of picks`)}</title><rect x="${x + 1}" y="${T + i * rowH + 5}" width="${Math.max(0, w - 2)}" height="${rowH - 12}" rx="4" fill="${COLOR[p]}"/>${w > 44 ? `<text x="${x + w / 2}" y="${T + i * rowH + 21}" text-anchor="middle" font-size="12" font-weight="700" fill="var(--gold-ink)">${p} ${pct((r.counts[p] || 0) / tot)}</text>` : ''}</g>` : '';
      x += w;
      return seg;
    }).join('');
    return `<text x="${L - 10}" y="${T + i * rowH + 21}" text-anchor="end" font-size="12" fill="var(--text-2)">${svgEsc(r.label)}</text>${segs}`;
  }).join('');
  return `<div class="wchart lab-chart">${legend()}<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Share of picks by position in each round">${body}</svg></div>`;
}

const legend = (names = POS, colors = COLOR) => `<div class="wchart-legend">${names.map((n) => `<span><i style="background:${colors[n]}"></i>${n}</span>`).join('')}</div>`;

// Grouped columns on one axis. groups: [{ label, vals: { name: value } }]; fmt formats a value.
function groupCols(groups, names, colors, { fmt = pct, max = null, aria = '' } = {}) {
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

const rateBar = (v, cls) => `<div class="oddcell"><span>${pct(v)}</span><div class="bar ${cls}"><i style="width:${Math.round(Math.min(1, v || 0) * 100)}%"></i></div></div>`;

export function draftLabHtml(d, ui, h) {
  const { esc, posTag, pngBtn } = h;
  const tab = TABS.some(([k]) => k === ui.tab) ? ui.tab : 'average';
  const latest = d.classes[d.classes.length - 1];
  const real = new Set(d.realAdp);
  const settled = d.players.filter((p) => p.c <= d.trainMax);       // classes with three finished seasons
  const drafted = (ps) => ps.filter((p) => p.rk <= 48);
  const tabs = `<nav class="subtabs">${TABS.map(([k, l]) => `<a href="#draftlab/${k}" class="${tab === k ? 'on' : ''}">${l}</a>`).join('')}</nav>`;
  const tag = { eyebrow: `Rookie drafts · ${d.format}` };
  const head = `<div class="sec-h"><h2>Draft lab</h2><span class="muted small">${esc(d.format)} · ${esc(d.scoring)} · rookie classes ${d.classes[0]}–${latest}</span></div>${tabs}`;
  const estNote = `Sleeper has rookie drafts from ${d.realAdp[0]} on. For earlier classes the draft order is estimated from each player's position and NFL draft slot, and is marked "est."`;

  // ---- average draft: one class, pick by pick ---------------------------------------------------
  if (tab === 'average') {
    const cls = d.classes.includes(ui.cls) ? ui.cls : latest;
    const ps = drafted(d.players.filter((p) => p.c === cls)).sort((a, b) => a.rk - b.rk);
    const pick = `<span class="tseg2 lab-years">${d.classes.map((c) => `<button class="${c === cls ? 'on' : ''}" data-action="labClass" data-cls="${c}">${c}</button>`).join('')}</span>`;
    const col = (r) => `<div class="lab-round"><h4>Round ${r}</h4>${ps.filter((p) => Math.ceil(p.rk / 12) === r).map((p) => {
      const [o, tone] = outcome(p, d.trainMax);
      return `<div class="lab-pick"><span class="lab-slot">${slot(p.rk)}</span>${posTag(p.p)}<span class="lab-name"><b>${esc(p.n)}</b><span class="faint small">${p.adp != null ? `ADP ${p.adp}${p.lo != null ? ` · ${p.lo}–${p.hi}` : ''}` : 'est.'} · ${nflSlot(p.nfl)}</span></span><span class="pill ${tone}" title="${p.br ? `Best finish at his position: ${p.br}` : 'No NFL season yet'}">${o}</span></div>`;
    }).join('')}</div>`;
    const counts = [1, 2, 3, 4].map((r) => ({ label: `Round ${r}`, counts: Object.fromEntries(POS.map((x) => [x, ps.filter((p) => Math.ceil(p.rk / 12) === r && p.p === x).length])) }));
    const hits = ps.filter((p) => p.hit).length, stars = ps.filter((p) => p.star).length;
    return `${head}
      <div class="sec-h"><h3 style="margin:0">The average ${cls} rookie draft</h3>${pick}</div>
      <div class="card" id="lab-average"><div class="sec-h"><h3 style="margin:0">${cls} rookie draft</h3>${pngBtn('lab-average', `The average ${cls} rookie draft`, `rookie-draft-${cls}`, 1, tag)}</div>
        <p class="lede">${real.has(cls) ? `Where each rookie went on average across ${d.drafts[cls]} one-quarterback drafts on Sleeper, with the range he went in and where the NFL took him.` : 'Estimated from position and NFL draft slot: Sleeper has no rookie drafts this far back.'} ${cls > d.trainMax ? 'This class has not played three seasons yet, so its outcomes are still moving.' : `So far: ${hits} hits, ${stars} of them stars.`}</p>
        <div class="lab-rounds">${[1, 2, 3, 4].map(col).join('')}</div>
        <h3 style="margin-top:18px">Positions by round, ${cls}</h3>${stackRows(counts)}
        <p class="faint small" style="margin:8px 0 0">A hit is a starter-level season in a player's first three (top ${d.start.QB} QB, top ${d.start.RB} RB, top ${d.start.WR} WR, top ${d.start.TE} TE in this league's scoring). A star is top ${d.star.QB} QB or TE, top ${d.star.RB} RB or WR.</p>
      </div>`;
  }

  // ---- positions by round: every class together -------------------------------------------------
  if (tab === 'rounds') {
    const all = drafted(d.players), done = drafted(settled);
    const share = [1, 2, 3, 4].map((r) => ({ label: `Round ${r}`, counts: Object.fromEntries(POS.map((x) => [x, all.filter((p) => Math.ceil(p.rk / 12) === r && p.p === x).length])) }));
    const cell = (r, x) => done.filter((p) => Math.ceil(p.rk / 12) === r && p.p === x);
    const hitGroups = [1, 2, 3, 4].map((r) => ({ label: `Round ${r}`, vals: Object.fromEntries(POS.map((x) => { const c = cell(r, x); return [x, c.length >= 5 ? mean(c.map((p) => p.hit)) : null]; })), tips: Object.fromEntries(POS.map((x) => [x, `${cell(r, x).length} picks`])) }));
    const rows = [1, 2, 3, 4].map((r) => POS.map((x, i) => { const c = cell(r, x); const n = done.filter((p) => Math.ceil(p.rk / 12) === r).length || 1;
      return `<tr>${i === 0 ? `<td rowspan="4"><b>Round ${r}</b></td>` : ''}<td>${posTag(x)}</td><td class="num">${c.length}</td><td class="num">${pct(c.length / n)}</td><td>${c.length >= 5 ? rateBar(mean(c.map((p) => p.hit)), 'green') : '<span class="faint">too few</span>'}</td><td>${c.length >= 5 ? rateBar(mean(c.map((p) => p.star)), 'gold') : ''}</td><td class="num">${c.length >= 5 ? Math.round(mean(c.map((p) => p.v))) : '–'}</td></tr>`; }).join('')).join('');
    const bands = [['1.01–1.03', 1, 3], ['1.04–1.06', 4, 6], ['1.07–1.12', 7, 12], ['2.01–2.06', 13, 18], ['2.07–2.12', 19, 24], ['Round 3', 25, 36], ['Round 4', 37, 48]];
    const bandRows = bands.map(([l, a, b]) => { const c = done.filter((p) => p.rk >= a && p.rk <= b); return { label: l, n: c.length, hit: mean(c.map((p) => p.hit)), star: mean(c.map((p) => p.star)), v: mean(c.map((p) => p.v)) }; });
    const top = bandRows[0].v || 1;
    return `${head}
      <div class="two">
        <div class="card" id="lab-share"><div class="sec-h"><h3 style="margin:0">Who gets drafted where</h3>${pngBtn('lab-share', 'Rookie drafts: positions by round', 'positions-by-round', 2, tag)}</div>
          <p class="lede">Share of each round's picks by position, classes ${d.classes[0]}–${latest}.</p>${stackRows(share)}</div>
        <div class="card" id="lab-hitrate"><div class="sec-h"><h3 style="margin:0">Hit rate by round and position</h3>${pngBtn('lab-hitrate', 'Rookie drafts: hit rate by round', 'hit-rate-by-round', 3, tag)}</div>
          <p class="lede">Classes ${d.classes[0]}–${d.trainMax}, the ones with three seasons played. A missing bar had fewer than five picks.</p>${groupCols(hitGroups, POS, COLOR, { max: 1, aria: 'Hit rate by round and position' })}</div>
      </div>
      <div class="card" id="lab-slots" style="margin-top:14px"><div class="sec-h"><h3 style="margin:0">What a pick has been worth</h3>${pngBtn('lab-slots', 'What a rookie pick has been worth', 'pick-value', 4, tag)}</div>
        <p class="lede">Value is points scored above a replacement-level starter over a player's first three seasons. The last column compares each range with a top-three pick.</p>
        <table class="t"><thead><tr><th>Picks</th><th class="num">Players</th><th>Hit</th><th>Star</th><th class="num">Avg value</th><th>Against 1.01–1.03</th></tr></thead><tbody>
          ${bandRows.map((r) => `<tr><td><b>${r.label}</b></td><td class="num">${r.n}</td><td>${rateBar(r.hit, 'green')}</td><td>${rateBar(r.star, 'gold')}</td><td class="num">${Math.round(r.v)}</td><td>${rateBar(r.v / top, '')}</td></tr>`).join('')}</tbody></table></div>
      <div class="card" style="margin-top:14px" id="lab-roundtable"><div class="sec-h"><h3 style="margin:0">Round by round</h3>${pngBtn('lab-roundtable', 'Rookie drafts: round by round', 'round-by-round', 5, tag)}</div>
        <div class="scroll"><table class="t"><thead><tr><th>Round</th><th>Pos</th><th class="num">Picks</th><th class="num">Share</th><th>Hit</th><th>Star</th><th class="num">Avg value</th></tr></thead><tbody>${rows}</tbody></table></div>
        <p class="faint small" style="margin:10px 0 0">${estNote}</p></div>`;
  }

  // ---- hits and misses ---------------------------------------------------------------------------
  if (tab === 'hits') {
    const cls = ui.cls === 'all' || d.classes.includes(ui.cls) ? ui.cls : 'all';
    const pool = cls === 'all' ? d.players : d.players.filter((p) => p.c === cls);
    const pick = `<span class="tseg2 lab-years"><button class="${cls === 'all' ? 'on' : ''}" data-action="labClass" data-cls="all">All</button>${d.classes.map((c) => `<button class="${c === cls ? 'on' : ''}" data-action="labClass" data-cls="${c}">${c}</button>`).join('')}</span>`;
    const steals = pool.filter((p) => p.rk > 12 && p.hit).sort((a, b) => b.v - a.v).slice(0, 15);
    const busts = pool.filter((p) => p.rk <= 12 && !p.hit && p.c <= d.trainMax).sort((a, b) => a.rk - b.rk).slice(0, 15);
    const row = (p) => `<tr><td class="num">${p.c}</td><td>${posTag(p.p)} <b>${esc(p.n)}</b></td><td class="num">${p.rk <= 48 ? slot(p.rk) : 'Undrafted'}${p.src === 'est' ? ' <span class="faint">est.</span>' : ''}</td><td class="num">${nflSlot(p.nfl).replace('NFL ', '')}</td><td class="num">${p.br || '–'}</td><td class="num">${Math.round(p.v)}</td></tr>`;
    const th = '<thead><tr><th class="num">Class</th><th>Player</th><th class="num">Rookie pick</th><th class="num">NFL pick</th><th class="num" title="Best finish at his position in his first three seasons">Best finish</th><th class="num">Value</th></tr></thead>';
    const byClass = d.classes.filter((c) => c <= d.complete).map((c) => { const r1 = d.players.filter((p) => p.c === c && p.rk <= 12); const late = d.players.filter((p) => p.c === c && p.rk > 12 && p.hit); const best = d.players.filter((p) => p.c === c).sort((a, b) => b.v - a.v)[0];
      return `<tr><td><b>${c}</b>${real.has(c) ? '' : ' <span class="faint">est.</span>'}</td><td>${rateBar(mean(r1.map((p) => p.hit)), 'green')}</td><td class="num">${r1.filter((p) => p.star).length}</td><td class="num">${late.length}</td><td>${best ? `${posTag(best.p)} ${esc(best.n)} <span class="faint">${best.rk <= 48 ? slot(best.rk) : 'undrafted'}</span>` : ''}</td></tr>`; }).join('');
    return `${head}
      <div class="sec-h"><h3 style="margin:0">${cls === 'all' ? 'Ten years of hits and misses' : `${cls} hits and misses`}</h3>${pick}</div>
      <div class="two">
        <div class="card" id="lab-steals"><div class="sec-h"><h3 style="margin:0">Steals: hits taken after round one</h3>${pngBtn('lab-steals', `Rookie draft steals${cls === 'all' ? '' : `, ${cls}`}`, `steals-${cls}`, 2, tag)}</div>
          ${steals.length ? `<div class="scroll"><table class="t">${th}<tbody>${steals.map(row).join('')}</tbody></table></div>` : '<p class="muted">None yet.</p>'}</div>
        <div class="card" id="lab-busts"><div class="sec-h"><h3 style="margin:0">Busts: first-rounders who never hit</h3>${pngBtn('lab-busts', `Rookie draft busts${cls === 'all' ? '' : `, ${cls}`}`, `busts-${cls}`, 4, tag)}</div>
          ${busts.length ? `<div class="scroll"><table class="t">${th}<tbody>${busts.map(row).join('')}</tbody></table></div>` : `<p class="muted">${cls !== 'all' && cls > d.trainMax ? 'Too early to call anyone a bust: this class has not played three seasons.' : 'None.'}</p>`}</div>
      </div>
      <div class="card" style="margin-top:14px" id="lab-classes"><div class="sec-h"><h3 style="margin:0">Class by class</h3>${pngBtn('lab-classes', 'Rookie classes compared', 'classes', 3, tag)}</div>
        <table class="t"><thead><tr><th>Class</th><th>Round-one hit rate</th><th class="num">Round-one stars</th><th class="num">Hits after round one</th><th>Most valuable pick</th></tr></thead><tbody>${byClass}</tbody></table>
        <p class="faint small" style="margin:10px 0 0">${estNote} Classes after ${d.trainMax} are still playing out their first three seasons.</p></div>`;
  }

  // ---- patterns -----------------------------------------------------------------------------------
  if (tab === 'patterns') {
    const baseCard = (x) => `<div class="card" id="lab-base-${x}"><div class="sec-h"><h3 style="margin:0">${posTag(x)} by NFL draft position</h3>${pngBtn(`lab-base-${x}`, `${x}: hit rate by NFL draft position`, `base-${x.toLowerCase()}`, 1, tag)}</div>
      <table class="t"><thead><tr><th>Taken</th><th class="num">Players</th><th>Hit</th><th>Star</th><th class="num">Avg value</th></tr></thead><tbody>${d.base[x].map((r) => `<tr><td>${esc(r.label)}</td><td class="num">${r.n}</td><td>${rateBar(r.hit, 'green')}</td><td>${rateBar(r.star, 'gold')}</td><td class="num">${Math.round(r.value)}</td></tr>`).join('')}</tbody></table></div>`;
    const patCard = (p, i) => `<div class="card" id="lab-pat-${i}"><div class="sec-h"><h3 style="margin:0">${posTag(p.pos)} ${esc(p.title)}</h3>${pngBtn(`lab-pat-${i}`, p.title, `pattern-${i + 1}`, (i % 5) + 1, tag)}</div>
      <p class="lede">${esc(p.note)} <span class="faint">Players taken in ${esc(p.scope)}.</span></p>
      ${groupCols(p.rows.map((r) => ({ label: r.label, vals: { Hit: r.hit, Star: r.star }, tips: { Hit: `${r.n} players`, Star: `${r.n} players` } })), ['Hit', 'Star'], { Hit: 'var(--green)', Star: 'var(--gold)' }, { max: 1, aria: p.title })}
      <table class="t"><thead><tr><th>Group</th><th class="num">Players</th><th class="num">Hit</th><th class="num">Star</th><th class="num">Avg value</th></tr></thead><tbody>${p.rows.map((r) => `<tr><td>${esc(r.label)}</td><td class="num">${r.n}</td><td class="num">${pct(r.hit)}</td><td class="num">${pct(r.star)}</td><td class="num">${Math.round(r.value)}</td></tr>`).join('')}</tbody></table></div>`;
    return `${head}
      <div class="notice">The NFL draft is the best single predictor there is: where a player was taken tells you more than everything else in this study put together. The patterns further down are what still mattered among players taken in the same range. The groups are small, so read them as leans, not laws.</div>
      <h3>Start here: hit rates by NFL draft position</h3>
      <div class="two">${POS.map(baseCard).join('')}</div>
      <h3 style="margin-top:18px">What still mattered after draft position</h3>
      <div class="two">${d.patterns.map(patCard).join('')}</div>
      <div class="card" style="margin-top:14px"><h3>What did not help</h3>
        <ul class="lab-list"><li><b>Landing spot.</b> Targets and carries the team lost, the quality of its quarterback and the veteran ahead on the depth chart added nothing once draft position was known.</li>
        <li><b>Combine numbers for receivers and backs.</b> 40 time, jumps and speed score are already in the draft slot. Fast receivers were, if anything, over-drafted.</li>
        <li><b>College market share for receivers.</b> It separates prospects before the NFL draft, but not after it.</li></ul>
        <p class="faint small" style="margin:8px 0 0">Classes ${2014}–${d.trainMax}. Not in the data: targets, air yards and route numbers from college (no free source goes back far enough), and scouting grades.</p></div>`;
  }

  // ---- the model ----------------------------------------------------------------------------------
  if (tab === 'model') {
    const b = d.backtest;
    const label = { 'QB:f_qb_rush_g': 'Quarterback: rushing yards a game in his last college season', 'RB:b_rec_g': 'Running back: catches a game in his best college season', 'RB:car_ypc': 'Running back: career yards per carry', 'WR:c_seasons': 'Receiver: left college early (fewer seasons played)', 'WR:age': 'Receiver: young for a rookie', 'TE:b_dom': "Tight end: share of his college team's receiving", 'ALL:lp': 'Any position: NFL draft slot, where the market strays from it' };
    const groups = b.classes.map((c) => ({ label: `${c.cls}${c.src === 'est' ? '*' : ''}`, vals: { Model: c.model, 'Following ADP': c.adp }, tips: { Model: `${c.hits} hits a draft`, 'Following ADP': `${c.adpHits} hits a draft` } }));
    const colors = { Model: 'var(--gold)', 'Following ADP': 'var(--violet-2)' };
    const slots = b.bySlot.map((s) => ({ label: `1.${String(s.slot).padStart(2, '0')}`, vals: { Model: s.model, 'Following ADP': s.adp } }));
    // The verdict follows the numbers: an edge only counts when its whole plausible range is above zero
    // and it also shows up in the years with real Sleeper drafts.
    const verdict = b.lo > 0 && b.realEdge > 0.03
      ? `<b>Promising, not proven.</b> The model's drafts came out ahead in ${b.won} of ${b.of} classes, including the years with real Sleeper drafts.`
      : b.edge > 0
        ? `<b>Plainly: not yet proven.</b> Most of the edge comes from the earlier classes, where the room is an estimate and easier to beat; against real Sleeper drafts the model has roughly kept pace.`
        : `<b>Plainly: it has not beaten the room.</b> Following ADP did as well or better.`;
    const signed = (x) => { const r = Math.round(x * 100); return r === 0 ? '0%' : `${r > 0 ? '+' : '−'}${Math.abs(r)}%`; };
    return `${head}
      <div class="card" id="lab-verdict"><div class="sec-h"><h3 style="margin:0">Does it beat the room?</h3>${pngBtn('lab-verdict', 'Draft model: the back-test', 'model-backtest', 1, tag)}</div>
        <div class="lab-stats">
          <div><b>${signed(b.edge)}</b><span>value against following ADP, ${b.classes[0].cls}–${b.classes[b.classes.length - 1].cls}</span></div>
          <div><b>${signed(b.lo)} to ${signed(b.hi)}</b><span>the range that edge could plausibly be</span></div>
          <div><b>${b.won} of ${b.of}</b><span>classes where the model's drafts did better</span></div>
          <div><b>${signed(b.realEdge)}</b><span>in ${b.realYears[0]}–${b.realYears[b.realYears.length - 1]}, the years with real Sleeper drafts</span></div>
        </div>
        <p class="lede">${verdict} It finds ${b.hits} hits a draft against ${b.adpHits} for the room. One star swings a whole class, so ${b.of} classes cannot settle it, and the numbers move as more Sleeper drafts are collected. Treat it as a second opinion on the room, not a replacement for it.</p>
        ${groupCols(groups, ['Model', 'Following ADP'], colors, { fmt: (v) => Math.round(v), aria: 'Value of four picks by class: model against following ADP' })}
        <p class="faint small" style="margin:0">Average value of a team's four picks, over all twelve draft slots. Each class is drafted by a model that never saw that class. * the room's order is estimated.</p></div>
      <div class="two" style="margin-top:14px">
        <div class="card"><h3>How it works</h3>
          <ol class="lab-list"><li><b>Start with the room.</b> Each player gets the value his draft slot has returned over the years. The room is hard to beat, so the model starts from its order.</li>
          <li><b>Nudge for a few traits.</b> The value moves up or down by at most ${Math.round((d.model.cap - 1) * 100)}% for the traits listed beside this card.</li>
          <li><b>Take the best value, but wait when it is safe.</b> If the room will not reach a player before your next pick, take someone else now.</li></ol>
          <h3 style="margin-top:14px">What was tried and dropped</h3>
          <ul class="lab-list"><li>Ranking by NFL draft slot alone: about 18% worse than following ADP. The room knows more than the draft order.</li>
          <li>Letting twenty traits move values freely: it chased outliers (a small-school back with huge catch numbers ranked second overall).</li>
          <li>Combine numbers, landing spot and receiver market share: no help out of sample, so they are out.</li></ul></div>
        <div class="card"><h3>The nudges</h3>
          <table class="t"><thead><tr><th>Trait</th><th class="num" title="Change in value for a player one standard deviation above average on the trait, before the cap">Effect</th></tr></thead><tbody>
          ${d.model.nudges.map((n) => `<tr><td>${esc(label[`${n.pos}:${n.key}`] || `${n.pos} ${n.key}`)}</td><td class="num up">${signed((n.perSd >= 1 ? n.perSd : 1 / n.perSd) - 1)}</td></tr>`).join('')}</tbody></table>
          <p class="faint small" style="margin:8px 0 0">The effect is for a player who stands well out on the trait, before the cap. At the same slot the model also values receivers and backs a little above tight ends and quarterbacks (${POS.slice(1).map((x) => `${x} ${signed(d.model.tilt[x] - 1)}`).join(', ')} against QB).</p></div>
      </div>
      <div class="card" style="margin-top:14px" id="lab-slotsbt"><div class="sec-h"><h3 style="margin:0">By draft slot</h3>${pngBtn('lab-slotsbt', 'Draft model by draft slot', 'model-by-slot', 3, tag)}</div>
        <p class="lede">Average value of the four picks from each slot in a linear draft, model against following ADP.</p>
        ${groupCols(slots, ['Model', 'Following ADP'], colors, { fmt: (v) => Math.round(v), aria: 'Value of four picks by draft slot' })}</div>`;
  }

  // ---- draft board: the newest class through the model ------------------------------------------
  const ps = d.players.filter((p) => p.c === latest && (p.mr <= 48 || p.rk <= 48)).sort((a, b) => a.mr - b.mr);
  const why = (p) => {
    const out = [];
    if (p.p === 'QB' && p.qbr != null) out.push(p.qbr >= 25 ? ['Runner', 'good'] : p.qbr < 10 ? ['Pocket passer', 'warn'] : null);
    if (p.p === 'RB' && p.recg != null) out.push(p.recg >= 2.5 ? ['Pass-catcher', 'good'] : p.recg < 1.5 ? ['Few catches', 'warn'] : null);
    if (p.p === 'RB' && p.ypc != null && p.ypc >= 6.3) out.push(['Efficient', 'good']);
    if (p.p === 'WR' && p.cs != null) out.push(p.cs <= 2 ? ['Left early', 'good'] : p.cs >= 4 ? ['Four-year player', 'warn'] : null);
    if (p.p === 'WR' && p.age != null && p.age < 21.5) out.push(['Young', 'good']);
    if (p.p === 'TE' && p.dom != null) out.push(p.dom >= 0.25 ? ['Carried his offence', 'good'] : p.dom < 0.15 ? ['Light production', 'warn'] : null);
    if (p.nfl == null || p.nfl > 105) out.push(['Day-three pick', 'warn']);
    return out.filter(Boolean).map(([t, tone]) => `<span class="pill ${tone}">${t}</span>`).join(' ');
  };
  const rows = ps.map((p) => { const gap = p.rk - p.mr;
    return `<tr><td class="num"><b>${p.mr}</b></td><td>${posTag(p.p)} <b>${esc(p.n)}</b> <span class="faint small">${esc(p.tm || '')}</span></td><td class="num">${nflSlot(p.nfl).replace('NFL ', '')}</td><td class="num">${p.rk <= 48 ? slot(p.rk) : '–'}${p.src === 'est' ? ' <span class="faint">est.</span>' : ''}</td><td class="num ${gap >= 4 ? 'up' : gap <= -4 ? 'down' : ''}">${gap > 0 ? `+${gap}` : gap || '·'}</td><td class="num">${Math.round(p.val)}</td><td class="num ${p.mult > 1.03 ? 'up' : p.mult < 0.97 ? 'down' : ''}">×${p.mult.toFixed(2)}</td><td>${why(p)}</td></tr>`; }).join('');
  const values = ps.filter((p) => p.rk - p.mr >= 4 && p.mr <= 36).slice(0, 6), fades = ps.filter((p) => p.mr - p.rk >= 4 && p.rk <= 36).sort((a, b) => a.rk - b.rk).slice(0, 6);
  const names = (l) => l.map((p) => `${esc(p.n)} (${p.p}, ${slot(p.rk)} → model ${p.mr})`).join(' · ') || 'none';
  return `${head}
    <div class="notice">${latest > d.seasonThrough ? `The ${latest} class, ahead of its rookie drafts.` : `This is the ${latest} class, the newest one drafted. The ${latest + 1} board builds itself once the NFL draft is in: the model needs each player's draft slot, and the room's order is estimated from it until Sleeper drafts start.`}</div>
    <div class="card" id="lab-board"><div class="sec-h"><h3 style="margin:0">${latest} draft board</h3>${pngBtn('lab-board', `${latest} rookie draft board`, `draft-board-${latest}`, 5, tag)}</div>
      <p class="lede"><b>Model likes more than the room:</b> ${names(values)}.<br><b>Model likes less:</b> ${names(fades)}.</p>
      <div class="scroll"><table class="t"><thead><tr><th class="num">Model</th><th>Player</th><th class="num">NFL pick</th><th class="num">Room</th><th class="num" title="Places the model has him ahead of (+) or behind (−) the room">Gap</th><th class="num" title="Expected value over his first three seasons">Value</th><th class="num" title="How far the traits moved his value">Nudge</th><th>Why</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="faint small" style="margin:10px 0 0">Room: the average Sleeper draft slot across ${d.drafts[latest] || 0} one-quarterback drafts. Use the gaps as a second opinion on the room; the back-test is on The model tab.</p></div>`;
}
