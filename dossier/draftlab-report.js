// The Draft lab report: the whole study as one printable document that starts with the
// answer (the newest class, ranked) and works backwards through how it got there: why each
// player sits where he does, how the model works, whether it has earned any trust, the
// patterns it leans on, and the ten years of drafts under all of it.
//
// Everything is computed from the same study the tabs use, so the report follows the data:
// when the next class arrives, the lead page is that class. Returns HTML; dossier.js prints it
// (data-action labPrint).

import { POS, pct, slot, nflSlot, mean, outcome, stackRows, groupCols, traitTags, NUDGE_LABEL } from './draftlab-kit.js';
import { draftHistory } from '../lib/mock.js';

const signed = (x) => { const r = Math.round(x * 100); return r === 0 ? '0%' : `${r > 0 ? '+' : '−'}${Math.abs(r)}%`; };
const BANDS = [['1.01–1.03', 1, 3], ['1.04–1.06', 4, 6], ['1.07–1.12', 7, 12], ['Round 2', 13, 24], ['Round 3', 25, 36], ['Round 4', 37, 48]];

export function draftLabReportHtml(d, h) {
  const { esc, posTag, crest } = h;
  const latest = d.classes[d.classes.length - 1], first = d.classes[0], years = d.classes.length;
  const ahead = latest > d.seasonThrough;                              // the lead class has not been drafted yet
  const b = d.backtest;
  const drafted = d.players.filter((p) => p.rk <= 48);
  const settled = drafted.filter((p) => p.c <= d.trainMax);            // three seasons played
  const made = new Date(d.at || Date.now()).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
  const draftsSeen = Object.values(d.drafts || {}).reduce((a, x) => a + x, 0);

  // ---- 1. the board ---------------------------------------------------------------------------------
  const board = d.players.filter((p) => p.c === latest && (p.mr <= 48 || p.rk <= 48)).sort((a, x) => a.mr - x.mr);
  const top = board.filter((p) => p.mr <= 48);
  const gapOf = (p) => p.rk - p.mr;
  const gapCell = (p) => { const g = gapOf(p); return `<td class="num ${g >= 4 ? 'up' : g <= -4 ? 'down' : ''}">${p.rk > 48 ? 'new' : g > 0 ? `+${g}` : g < 0 ? `−${-g}` : '·'}</td>`; };
  const boardRow = (p) => `<tr><td class="num"><b>${p.mr}</b></td><td>${posTag(p.p)} <b>${esc(p.n)}</b> <span class="faint">${esc(p.tm || '')}</span></td><td class="num">${p.rk <= 48 ? slot(p.rk) : '–'}</td>${gapCell(p)}</tr>`;
  const boardHead = '<thead><tr><th class="num">#</th><th>Player</th><th class="num">Room</th><th class="num">Gap</th></tr></thead>';
  const half = Math.ceil(top.length / 2);
  const likes = board.filter((p) => gapOf(p) >= 4 && p.mr <= 36).slice(0, 4), fades = board.filter((p) => -gapOf(p) >= 4 && p.rk <= 36).sort((a, x) => a.rk - x.rk).slice(0, 4);
  const callList = (l, word) => (l.length ? l.map((p) => `<li>${posTag(p.p)} <b>${esc(p.n)}</b> <span class="faint">room ${p.rk <= 48 ? slot(p.rk) : 'undrafted'}, model ${p.mr}</span></li>`).join('') : `<li class="faint">Nobody the model ${word} by four places or more.</li>`);
  const edgeLine = b.lo > 0 && b.realEdge > 0.03 ? 'has beaten the room in back-testing, including against real Sleeper drafts' : b.edge > 0 ? 'has not yet proven it beats the room: read every gap as a second opinion' : 'has not beaten the room in back-testing: read every gap as a question to ask, not an answer';

  // ---- 2. why he is ranked there --------------------------------------------------------------------
  const whyRow = (p) => { const tags = traitTags(p); const g = gapOf(p);
    const move = p.mult > 1.03 ? `traits lift his value ${signed(p.mult - 1)}` : p.mult < 0.97 ? `traits cut his value ${signed(p.mult - 1)}` : 'traits leave his value where the room has it';
    const where = p.rk > 48 ? 'The room leaves him undrafted' : `The room takes him ${slot(p.rk)}`;
    const verdict = p.rk > 48 ? 'the model has him inside the top 48' : g >= 4 ? `the model has him ${g} places higher` : g <= -4 ? `the model has him ${-g} places lower` : 'the model agrees';
    return `<tr><td class="num"><b>${p.mr}</b></td><td>${posTag(p.p)} <b>${esc(p.n)}</b><div class="faint small">${nflSlot(p.nfl)}${p.tm ? ` · ${esc(p.tm)}` : ''}</div></td><td>${where}; ${move}, so ${verdict}.${tags.length ? `<div class="rp-tags">${tags.map(([t, tone]) => `<span class="pill ${tone}">${t}</span>`).join(' ')}</div>` : ''}</td><td class="num">${Math.round(p.val)}</td></tr>`; };
  const nudges = d.model.nudges.map((n) => `<tr><td>${esc(NUDGE_LABEL[`${n.pos}:${n.key}`] || `${n.pos} ${n.key}`)}</td><td class="num up">${signed((n.perSd >= 1 ? n.perSd : 1 / n.perSd) - 1)}</td></tr>`).join('');

  // ---- 3. the back-test -----------------------------------------------------------------------------
  const verdict = b.lo > 0 && b.realEdge > 0.03
    ? `<b>Promising, not proven.</b> The model's drafts came out ahead in ${b.won} of ${b.of} classes, including the years with real Sleeper drafts.`
    : b.edge > 0
      ? '<b>Not yet proven.</b> Most of the edge comes from the earlier classes, where the room is an estimate and easier to beat; against real Sleeper drafts the model has roughly kept pace.'
      : '<b>It has not beaten the room.</b> Following ADP did as well or better.';
  const btGroups = b.classes.map((c) => ({ label: `${c.cls}${c.src === 'est' ? '*' : ''}`, vals: { Model: c.model, 'Following ADP': c.adp } }));
  const btColors = { Model: 'var(--gold)', 'Following ADP': 'var(--violet-2)' };

  // ---- 4. patterns -----------------------------------------------------------------------------------
  const patRows = d.patterns.map((p) => { const lo = p.rows[0], hi = p.rows[p.rows.length - 1];
    return `<tr><td>${posTag(p.pos)} <b>${esc(p.title)}</b><div class="faint small rp-patnote">${esc(p.note)}</div></td><td>${esc(lo.label)}<div class="faint small">${lo.n} players</div></td><td class="num">${pct(lo.hit)}</td><td>${esc(hi.label)}<div class="faint small">${hi.n} players</div></td><td class="num"><b>${pct(hi.hit)}</b></td></tr>`; }).join('');
  const baseTable = (x) => `<div><h4 class="rp-h4">${posTag(x)} by NFL draft position</h4><table class="t rp-tight"><thead><tr><th>Taken</th><th class="num">Players</th><th class="num">Hit</th><th class="num">Star</th></tr></thead><tbody>${d.base[x].filter((r) => r.n >= 5).slice(0, 4).map((r) => `<tr><td>${esc(r.label)}</td><td class="num">${r.n}</td><td class="num">${pct(r.hit)}</td><td class="num">${pct(r.star)}</td></tr>`).join('')}</tbody></table></div>`;

  // ---- 5. what a pick is worth ----------------------------------------------------------------------
  const bands = BANDS.map(([l, a, z]) => { const c = settled.filter((p) => p.rk >= a && p.rk <= z); return { label: l, n: c.length, hit: mean(c.map((p) => p.hit)), star: mean(c.map((p) => p.star)), v: mean(c.map((p) => p.v)) }; });
  const topV = bands[0].v || 1;
  const share = [1, 2, 3, 4].map((r) => ({ label: `Round ${r}`, counts: Object.fromEntries(POS.map((x) => [x, drafted.filter((p) => Math.ceil(p.rk / 12) === r && p.p === x).length])) }));
  const hist = draftHistory(d.players, { picks: 48 });
  const firstAt = (x) => (hist && hist.slot[x] && hist.slot[x][0] ? slot(Math.round(hist.slot[x][0])) : '–');

  // ---- 6. ten years ----------------------------------------------------------------------------------
  const tally = (ps) => { const c = { Star: 0, Hit: 0, Miss: 0, 'Too early': 0 }; for (const p of ps) c[outcome(p, d.trainMax)[0]]++; return c; };
  const T = tally(drafted);
  const stars = d.players.filter((p) => p.star), hitsAll = d.players.filter((p) => p.hit);
  const rate = (ps) => { const c = tally(ps), dn = c.Star + c.Hit + c.Miss; return dn ? (c.Star + c.Hit) / dn : null; };
  const posRows = POS.map((x) => { const ps = drafted.filter((p) => p.p === x), c = tally(ps), dn = c.Star + c.Hit + c.Miss; return `<tr><td>${posTag(x)}</td><td class="num">${ps.length}</td><td class="num">${pct(ps.length / (drafted.length || 1))}</td><td class="num">${c.Star}</td><td class="num">${c.Hit}</td><td class="num">${c.Miss}</td><td class="num">${dn ? pct((c.Star + c.Hit) / dn) : '–'}</td></tr>`; }).join('');
  const steals = d.players.filter((p) => p.rk > 12 && p.hit).sort((a, x) => x.v - a.v).slice(0, 10);
  const busts = d.players.filter((p) => p.rk <= 12 && !p.hit && p.c <= d.trainMax).sort((a, x) => a.rk - x.rk || a.c - x.c).slice(0, 10);
  const hmRow = (p) => `<tr><td class="num">${p.c}</td><td>${posTag(p.p)} <b>${esc(p.n)}</b></td><td class="num">${p.rk <= 48 ? slot(p.rk) : 'Undrafted'}</td><td class="num">${Math.round(p.v)}</td></tr>`;
  const hmHead = '<thead><tr><th class="num">Class</th><th>Player</th><th class="num">Rookie pick</th><th class="num">Value</th></tr></thead>';

  // ---- 7. draft-night rules, from the numbers ---------------------------------------------------------
  const dayThree = rate(drafted.filter((p) => p.nfl == null || p.nfl > 105)), dayOne = rate(drafted.filter((p) => p.nfl != null && p.nfl <= 32));
  const starsR1 = stars.filter((p) => p.rk <= 12).length / (stars.length || 1);
  const rules = [
    [`A top-three pick is a different asset.`, `Picks ${bands[0].label} hit ${pct(bands[0].hit)} of the time and became stars ${pct(bands[0].star)}. Picks ${bands[1].label} hit ${pct(bands[1].hit)} and returned ${pct(bands[1].v / topV)} of the value. Pay to move into the top three; do not pay much to move from 6 to 4.`],
    [`Round one is where the stars are.`, `${pct(starsR1)} of the decade's stars were first-round rookie picks. After round one the hit rate is ${pct(rate(drafted.filter((p) => p.rk > 12)))}; by round four it is ${pct(bands[5].hit)}. Late picks are lottery tickets: spend them on upside, and trade two of them for one earlier pick when you can.`],
    [`Let the quarterbacks come to you.`, `In one-quarterback drafts the first quarterback has usually gone around ${firstAt('QB')}, the first tight end around ${firstAt('TE')}. Round one has averaged ${hist ? hist.cum.QB.mean[11].toFixed(1) : '–'} quarterbacks. If a board has one in your top five, the room will usually let him slide.`],
    [`Trust the NFL draft over the highlight reel.`, `Rookie picks the NFL took in round one hit ${pct(dayOne)}; the ones it left until day three hit ${pct(dayThree)}. Where a player was drafted says more than everything else in this study put together.`],
    [`Use the model to break ties, not to make picks.`, `Over ${b.classes[0].cls}–${b.classes[b.classes.length - 1].cls} it returned ${signed(b.edge)} against following ADP, with a plausible range of ${signed(b.lo)} to ${signed(b.hi)}, and ${signed(b.realEdge)} in the years with real Sleeper drafts. When it and the room disagree by four places or more, look at why (the tags on page two) before you move.`],
  ];

  // Each section opens with a strip of the theme's own artwork (the page-art strips, so the
  // report wears whichever look the dashboard is in), title set over it.
  const ART = { 1: 'pa-qb', 2: 'pa-grades flip', 3: 'pa-b3', 4: 'pa-board flip', 5: 'pa-trophy', 6: 'pa-b5' };
  const foot = `<footer class="rp-foot"><span>Draft lab report · ${esc(d.format)}</span><span>${esc(made)}</span></footer>`;
  const page = (n, kicker, title, body) => `<section class="rp-page"><div class="page-art rp-band ${ART[n] || 'pa-b1'}" role="presentation"><div class="pa-txt"><div class="pa-eyebrow">${n} · ${kicker}</div><h2 class="pa-title">${title}</h2></div></div>${body}${foot}</section>`;

  return `<div class="rp">
    <div class="rp-tools rp-screen">
      <div><b>The Draft lab report.</b> <span class="muted">Starts with the ranking, then works backwards through how it got there. ${ahead ? `Leading with the ${latest} class, ahead of its rookie drafts.` : `Leading with the ${latest} class, the newest one with NFL draft results. The ${latest + 1} class takes over the lead page by itself once its NFL draft is in.`}</span></div>
      <button class="btn primary" data-action="labPrint">Print or save as PDF</button>
    </div>

    <section class="rp-page rp-cover">
      <div class="art-banner rp-hero"><div class="art-txt">
        <div class="rp-crest">${crest ? `<img src="${esc(crest)}" alt="">` : ''}<div class="eyebrow">Draft lab report · ${esc(made)}</div></div>
        <h1>${latest} rookie draft board</h1>
        <p>${esc(d.format)} · ${esc(d.scoring)}. Ranked by the draft model, set against where ${ahead ? 'the room is expected to take each player' : `${(d.drafts[latest] || 0).toLocaleString()} Sleeper drafts took each player`}.</p>
        <div class="art-stats"><div><span>Classes studied</span><b>${first}–${latest}</b></div><div><span>Sleeper drafts</span><b>${draftsSeen.toLocaleString()}</b></div><div><span>Model against the room, back-test</span><b>${signed(b.edge)} <small>(${signed(b.lo)} to ${signed(b.hi)})</small></b></div></div>
      </div></div>
      <div class="rp-cols">
        <table class="t rp-tight">${boardHead}<tbody>${top.slice(0, half).map(boardRow).join('')}</tbody></table>
        <table class="t rp-tight">${boardHead}<tbody>${top.slice(half).map(boardRow).join('')}</tbody></table>
      </div>
      <p class="rp-note"><b>How to read it.</b> "Room" is the average rookie-draft slot; "Gap" is how many places the model has a player ahead of (+) or behind (−) it. The model ${edgeLine}. The pages that follow are how the ranking was built, in reverse.</p>
      ${foot}
    </section>

    ${page(1, 'Working backwards', 'Why each player is ranked where he is', `
      <div class="rp-cols rp-calls">
        <div><h4 class="rp-h4 up">Model likes more than the room</h4><ul class="rp-ul">${callList(likes, 'likes more')}</ul></div>
        <div><h4 class="rp-h4 down">Model likes less</h4><ul class="rp-ul">${callList(fades, 'likes less')}</ul></div>
      </div>
      <p class="rp-lede">Every ranking starts from the room's own order and moves only as far as a handful of traits allow. Value is the points above a replacement-level starter the model expects over a player's first three seasons.</p>
      <table class="t rp-tight rp-why"><thead><tr><th class="num">#</th><th>Player</th><th>The reasoning</th><th class="num">Value</th></tr></thead><tbody>${top.slice(0, 12).map(whyRow).join('')}</tbody></table>`)}

    ${page(2, 'The method', 'How the model ranks a class', `
      <div class="rp-cols">
        <div><ol class="rp-steps"><li><b>Start with the room.</b> Each player gets the value his draft slot has returned over the years. The room is hard to beat, so the model starts from its order.</li>
          <li><b>Nudge for a few traits.</b> The value moves up or down by at most ${Math.round((d.model.cap - 1) * 100)}% for the traits in the table.</li>
          <li><b>Take the best value, but wait when it is safe.</b> If the room will not reach a player before your next pick, take someone else now.</li></ol>
          <h4 class="rp-h4">Tried and dropped</h4>
          <ul class="rp-ul"><li>Ranking by NFL draft slot alone: about 18% worse than following ADP.</li><li>Letting twenty traits move values freely: it chased outliers.</li><li>Combine numbers, landing spot and receiver market share: no help out of sample.</li></ul></div>
        <div><h4 class="rp-h4">The nudges</h4><table class="t rp-tight"><thead><tr><th>Trait</th><th class="num">Effect</th></tr></thead><tbody>${nudges}</tbody></table>
          <p class="rp-small">Effect is for a player who stands well out on the trait, before the cap. At the same slot the model also values ${POS.slice(1).map((x) => `${x} ${signed(d.model.tilt[x] - 1)}`).join(', ')} against QB.</p></div>
      </div>
      <h3 class="rp-h3">Has it earned any trust?</h3>
      <div class="lab-stats rp-stats">
        <div><b>${signed(b.edge)}</b><span>value against following ADP, ${b.classes[0].cls}–${b.classes[b.classes.length - 1].cls}</span></div>
        <div><b>${signed(b.lo)} to ${signed(b.hi)}</b><span>the range that edge could plausibly be</span></div>
        <div><b>${b.won} of ${b.of}</b><span>classes where the model's drafts did better</span></div>
        <div><b>${signed(b.realEdge)}</b><span>in ${b.realYears[0]}–${b.realYears[b.realYears.length - 1]}, against real Sleeper drafts</span></div>
      </div>
      <p class="rp-lede">${verdict} It finds ${b.hits} hits a draft against ${b.adpHits} for the room. One star swings a whole class, so ${b.of} classes cannot settle it.</p>
      ${groupCols(btGroups, ['Model', 'Following ADP'], btColors, { fmt: (v) => Math.round(v), aria: 'Value of four picks by class: model against following ADP' })}
      <p class="rp-small">Average value of a team's four picks over all twelve draft slots. Each class is drafted by a model that never saw it. * the room's order is estimated.</p>`)}

    ${page(3, 'The evidence', 'The patterns the model leans on', `
      <p class="rp-lede">The NFL draft is the best single predictor there is. These are hit rates by where the NFL took a player; the patterns under them are what still mattered among players taken in the same range. The groups are small: read them as leans, not laws.</p>
      <div class="rp-cols rp-four">${POS.map(baseTable).join('')}</div>
      <h3 class="rp-h3">What still mattered after draft position</h3>
      <table class="t rp-tight"><thead><tr><th>Pattern</th><th>Low group</th><th class="num">Hit</th><th>High group</th><th class="num">Hit</th></tr></thead><tbody>${patRows}</tbody></table>
      <p class="rp-small">What did not help once draft position was known: landing spot, combine numbers for receivers and backs, and college market share for receivers.</p>`)}

    ${page(4, 'The market', 'What a rookie pick has been worth', `
      <p class="rp-lede">Classes ${first}–${d.trainMax}, the ones with three seasons played. Value is points above a replacement-level starter over a player's first three seasons.</p>
      <table class="t rp-tight"><thead><tr><th>Picks</th><th class="num">Players</th><th class="num">Hit</th><th class="num">Star</th><th class="num">Avg value</th><th class="num">Against ${bands[0].label}</th></tr></thead><tbody>
        ${bands.map((r) => `<tr><td><b>${r.label}</b></td><td class="num">${r.n}</td><td class="num">${pct(r.hit)}</td><td class="num">${pct(r.star)}</td><td class="num">${r.v == null ? '–' : Math.round(r.v)}</td><td class="num">${r.v == null ? '–' : pct(r.v / topV)}</td></tr>`).join('')}</tbody></table>
      <h3 class="rp-h3">Who gets drafted where</h3>
      <div class="rp-cols"><div>${stackRows(share)}</div>
        <div><table class="t rp-tight"><thead><tr><th>Position</th><th class="num">First one goes</th><th class="num">In round one, on average</th></tr></thead><tbody>${POS.map((x) => `<tr><td>${posTag(x)}</td><td class="num">${firstAt(x)}</td><td class="num">${hist ? hist.cum[x].mean[11].toFixed(1) : '–'}</td></tr>`).join('')}</tbody></table>
        <p class="rp-small">${hist ? `From the ${hist.classes.length} classes with real Sleeper drafts (${hist.classes[0]}–${hist.classes[hist.classes.length - 1]}).` : ''}</p></div></div>`)}

    ${page(5, 'The record', `Ten years of rookie drafts, ${first}–${latest}`, `
      <div class="lab-stats rp-stats">
        <div><b>${drafted.length}</b><span>picks studied: ${years} classes of 48</span></div>
        <div><b>${T.Star} <small>${pct(T.Star / (drafted.length || 1))}</small></b><span>stars</span></div>
        <div><b>${T.Hit} <small>${pct(T.Hit / (drafted.length || 1))}</small></b><span>hits short of star</span></div>
        <div><b>${T.Miss} <small>${pct(T.Miss / (drafted.length || 1))}</small></b><span>misses · ${T['Too early']} too early to call</span></div>
      </div>
      <table class="t rp-tight"><thead><tr><th>Position</th><th class="num">Picks</th><th class="num">Of all picks</th><th class="num">Stars</th><th class="num">Hits</th><th class="num">Misses</th><th class="num">Hit rate, settled</th></tr></thead><tbody>${posRows}</tbody></table>
      <div class="rp-cols" style="margin-top:14px">
        <div><h4 class="rp-h4 up">Steals: hits taken after round one</h4><table class="t rp-tight">${hmHead}<tbody>${steals.map(hmRow).join('')}</tbody></table></div>
        <div><h4 class="rp-h4 down">Busts: first-rounders who never hit</h4><table class="t rp-tight">${hmHead}<tbody>${busts.map(hmRow).join('')}</tbody></table></div>
      </div>
      <p class="rp-small">Star: a top-${d.star.RB} season at RB or WR, top ${d.star.QB} at QB or TE, in his first three years. Hit: a starter-level season short of that. ${hitsAll.filter((p) => p.rk > 48).length} hits were not drafted at all.</p>`)}

    ${page(6, 'On the clock', 'Five rules for draft night', `
      <ol class="rp-rules">${rules.map(([t, x]) => `<li><b>${t}</b> ${x}</li>`).join('')}</ol>
      <h3 class="rp-h3">What this report cannot tell you</h3>
      <ul class="rp-ul"><li>${draftsSeen.toLocaleString()} Sleeper drafts back the room's order for ${d.realAdp[0]}–${d.realAdp[d.realAdp.length - 1]}. For ${first}–${d.realAdp[0] - 1} the order is estimated from position and NFL draft slot.</li>
        <li>Classes after ${d.trainMax} have not played three seasons, so their outcomes are still open and they are left out of every hit rate.</li>
        <li>Not in the data: college targets, air yards and routes, scouting grades, injuries, and anything that happened after the study was built on ${esc(made)}.</li></ul>`)}
  </div>`;
}
