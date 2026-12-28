// The Draft lab report: the whole study as one printable document that starts with the
// answer (the newest class, ranked) and works backwards through how it got there: why each
// player sits where he does, how the model works, whether it has earned any trust, the
// patterns it leans on, and the ten years of drafts under all of it.
//
// Everything is computed from the same study the tabs use, so the report follows the data:
// when the next class arrives, the lead page is that class. Returns HTML; dossier.js prints it
// (data-action labPrint).

import { POS, COLOR, pct, slot, nflSlot, mean, outcome, tierPlayers, tally as tallyOf, hitsIn, starLine, OUTCOMES, OUTCOME_COLOR, stackRows, groupCols, traitTags, NUDGE_LABEL, hbars, pairBars, pickLine, nudgeBar } from './draftlab-kit.js';
import { draftHistory } from '../lib/mock.js';

const signed = (x) => { const r = Math.round(x * 100); return r === 0 ? '0%' : `${r > 0 ? '+' : '−'}${Math.abs(r)}%`; };
const BANDS = [['1.01–1.03', 1, 3], ['1.04–1.06', 4, 6], ['1.07–1.12', 7, 12], ['Round 2', 13, 24], ['Round 3', 25, 36], ['Round 4', 37, 48]];

export function draftLabReportHtml(d, h) {
  tierPlayers(d);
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
  const likes = board.filter((p) => gapOf(p) >= 4 && p.mr <= 36).slice(0, 4), fades = board.filter((p) => -gapOf(p) >= 4 && p.rk <= 36).sort((a, x) => a.rk - x.rk).slice(0, 4);
  const callList = (l, word) => (l.length ? l.map((p) => `<li>${posTag(p.p)} <b>${esc(p.n)}</b> <span class="faint">room ${p.rk <= 48 ? slot(p.rk) : 'undrafted'}, model ${p.mr}</span></li>`).join('') : `<li class="faint">Nobody the model ${word} by four places or more.</li>`);
  const edgeLine = b.lo > 0 && b.realEdge > 0.03 ? 'has beaten the room in back-testing, including against real Sleeper drafts' : b.edge > 0 ? 'has not yet proven it beats the room: read every gap as a second opinion' : 'has not beaten the room in back-testing: read every gap as a question to ask, not an answer';

  // ---- 2. why he is ranked there --------------------------------------------------------------------

  // ---- 3. the back-test -----------------------------------------------------------------------------
  const verdict = b.lo > 0 && b.realEdge > 0.03
    ? `<b>Promising, not proven.</b> The model's drafts came out ahead in ${b.won} of ${b.of} classes, including the years with real Sleeper drafts.`
    : b.edge > 0
      ? '<b>Not yet proven.</b> Most of the edge comes from the earlier classes, where the room is an estimate and easier to beat; against real Sleeper drafts the model has roughly kept pace.'
      : '<b>It has not beaten the room.</b> Following ADP did as well or better.';
  const btGroups = b.classes.map((c) => ({ label: `${c.cls}${c.src === 'est' ? '*' : ''}`, vals: { Model: c.model, 'Following ADP': c.adp } }));
  const btColors = { Model: 'var(--gold)', 'Following ADP': 'var(--violet-2)' };

  // ---- 4. patterns -----------------------------------------------------------------------------------

  // ---- 5. what a pick is worth ----------------------------------------------------------------------
  const bands = BANDS.map(([l, a, z]) => { const c = settled.filter((p) => p.rk >= a && p.rk <= z); return { label: l, n: c.length, hit: mean(c.map((p) => p.hit)), star: mean(c.map((p) => p.star)), v: mean(c.map((p) => p.v)) }; });
  const topV = bands[0].v || 1;
  const share = [1, 2, 3, 4].map((r) => ({ label: `Round ${r}`, counts: Object.fromEntries(POS.map((x) => [x, drafted.filter((p) => Math.ceil(p.rk / 12) === r && p.p === x).length])) }));
  const hist = draftHistory(d.players, { picks: 48 });
  const firstAt = (x) => (hist && hist.slot[x] && hist.slot[x][0] ? slot(Math.round(hist.slot[x][0])) : '–');

  // ---- 6. ten years ----------------------------------------------------------------------------------
  const tally = (ps) => tallyOf(ps, d.trainMax);
  const T = tally(drafted);
  const stars = d.players.filter((p) => p.star), hitsAll = d.players.filter((p) => p.hit);
  const rate = (ps) => { const c = tally(ps), dn = hitsIn(c) + c.Miss; return dn ? hitsIn(c) / dn : null; };
  const steals = d.players.filter((p) => p.rk > 12 && p.hit).sort((a, x) => x.v - a.v).slice(0, 10);
  const busts = d.players.filter((p) => p.rk <= 12 && !p.hit && p.c <= d.trainMax).sort((a, x) => a.rk - x.rk || a.c - x.c).slice(0, 10);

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
  // report wears whichever look the dashboard is in), title set over it. The body sits on a
  // twelve-column grid: panels span 12, 8, 6, 4 or 3 columns with one gutter between them.
  const ART = { 1: 'pa-qb', 2: 'pa-grades flip', 3: 'pa-b3', 4: 'pa-board flip', 5: 'pa-trophy', 6: 'pa-b5' };
  const foot = `<footer class="rp-foot"><span>Draft lab report · ${esc(d.format)}</span><span>${esc(made)}</span></footer>`;
  const page = (n, kicker, title, body) => `<section class="rp-page"><div class="page-art rp-band ${ART[n] || 'pa-b1'}" role="presentation"><div class="pa-txt"><div class="pa-eyebrow">${n} · ${kicker}</div><h2 class="pa-title">${title}</h2></div></div><div class="rp-body">${body}</div>${foot}</section>`;
  // Appendix: one page per class, the average draft pick by pick with how each pick turned out.
  const real = new Set(d.realAdp);
  const OTONE = { Star: 'star', Comet: 'comet', Hit: 'hit', Miss: 'miss', 'Too early': 'early' };
  const classPage = (cls, i) => {
    const ps = drafted.filter((p) => p.c === cls).sort((a, x) => a.rk - x.rk);
    const t = tally(ps), early = cls > d.trainMax;
    const round = (r) => `<div class="rp-round"><h3 class="rp-rh ap"><span>Round ${r}</span><i>NFL</i><i>Result</i></h3>${ps.filter((p) => Math.ceil(p.rk / 12) === r).map((p) => { const o = outcome(p, d.trainMax)[0]; return `<div class="rp-pick ap"><b class="rp-n">${slot(p.rk)}</b>${posTag(p.p)}<span class="rp-nm"><b>${esc(p.n)}</b></span><span class="rp-rm" title="${p.nfl == null ? 'Not taken in the NFL draft' : 'NFL draft slot'}">${p.nfl == null ? 'UDFA' : nflSlot(p.nfl).replace('NFL ', '')}</span><span class="rp-out ${OTONE[o]}">${o === 'Too early' ? 'Early' : o}</span></div>`; }).join('')}</div>`;
    const counts = [1, 2, 3, 4].map((r) => ({ label: `Round ${r}`, counts: Object.fromEntries(POS.map((x) => [x, ps.filter((p) => Math.ceil(p.rk / 12) === r && p.p === x).length])) }));
    const best = d.players.filter((p) => p.c === cls && p.hit).sort((a, x) => x.v - a.v).slice(0, 5);
    const late = d.players.filter((p) => p.c === cls && p.hit && p.rk > 12).sort((a, x) => x.v - a.v).slice(0, 4);
    const lede = `${real.has(cls) ? `Where each rookie went on average across ${(d.drafts[cls] || 0).toLocaleString()} one-quarterback Sleeper drafts.` : 'Order estimated from position and NFL draft slot; Sleeper has no drafts this far back.'} ${early ? 'Results are still moving: three seasons not yet played.' : 'Results are final.'}`;
    return `<section class="rp-page rp-apx"><div class="page-art rp-band ${i % 2 ? 'pa-board flip' : 'pa-board'}" role="presentation"><div class="pa-txt"><div class="pa-eyebrow">Appendix · ${i + 1} of ${years}</div><h2 class="pa-title">The average ${cls} rookie draft</h2></div></div><div class="rp-body">
      <p class="rp-lede">${lede}</p>
      <div class="rp-tiles five">${tile(t.Star, 'stars', 'lead')}${tile(t.Comet, 'comets')}${tile(t.Hit, 'other hits')}${tile(t.Miss, 'misses')}${tile(early ? t['Too early'] : pct(hitsIn(t) / (ps.length || 1)), early ? 'too early to call' : 'of the 48 picks hit')}</div>
      <div class="rp-grid rp-board">${[1, 2, 3, 4].map(round).join('')}</div>
      <div class="rp-grid">
        ${panel(7, 'Positions by round', stackRows(counts, POS, COLOR, { rowH: 24, W: 430, L: 62 }))}
        ${panel(5, early ? 'Best so far' : 'Best of the class', best.length ? hmList(best) : '<p class="rp-cap">No hits yet.</p>', late.length ? `Found after round one: ${late.map((p) => `${esc(p.n)} (${p.rk <= 48 ? slot(p.rk) : 'undrafted'})`).join(', ')}.` : '')}
      </div></div>${foot}</section>`;
  };
  const panel = (span, title, body, note = '') => `<div class="rp-panel s${span}">${title ? `<h3 class="rp-pt">${title}</h3>` : ''}${body}${note ? `<p class="rp-cap">${note}</p>` : ''}</div>`;
  const tile = (big, label, tone = '') => `<div class="rp-tile ${tone}"><b>${big}</b><span>${label}</span></div>`;

  // cover: the board, a round to a block
  const roundBlock = (r) => { const ps = top.filter((p) => Math.ceil(p.mr / 12) === r);
    return `<div class="rp-round"><h3 class="rp-rh"><span>Round ${r}</span><i>Room</i><i>Gap</i></h3>${ps.map((p) => `<div class="rp-pick"><b class="rp-n">${p.mr}</b>${posTag(p.p)}<span class="rp-nm"><b>${esc(p.n)}</b> <em>${esc(p.tm || '')}</em></span><span class="rp-rm">${p.rk <= 48 ? slot(p.rk) : '–'}</span>${(() => { const g = gapOf(p); return `<span class="rp-gap ${g >= 4 ? 'up' : g <= -4 ? 'down' : ''}">${p.rk > 48 ? 'new' : g > 0 ? `+${g}` : g < 0 ? `−${-g}` : '·'}</span>`; })()}</div>`).join('')}</div>`; };
  const boardMix = [1, 2, 3, 4].map((r) => ({ label: `Round ${r}`, counts: Object.fromEntries(POS.map((x) => [x, top.filter((p) => Math.ceil(p.mr / 12) === r && p.p === x).length])) }));

  // why: one row a player, with the nudge drawn
  const maxVal = Math.max(...top.slice(0, 14).map((p) => p.val), 1);
  const whyCard = (p) => { const tags = traitTags(p), g = gapOf(p);
    const where = p.rk > 48 ? 'Room: undrafted' : `Room ${slot(p.rk)}`;
    const verdict = p.rk > 48 ? 'model has him inside the top 48' : g >= 4 ? `model has him ${g} places higher` : g <= -4 ? `model has him ${-g} places lower` : 'model agrees';
    return `<div class="rp-why"><b class="rp-n">${p.mr}</b><div class="rp-who">${posTag(p.p)} <b>${esc(p.n)}</b><em>${nflSlot(p.nfl)}${p.tm ? ` · ${esc(p.tm)}` : ''}</em></div><div class="rp-reason"><span>${where}, ${verdict}.</span>${tags.length ? `<span class="rp-tags">${tags.map(([t, tone]) => `<span class="pill ${tone}">${t}</span>`).join('')}</span>` : ''}</div><div class="rp-nz">${nudgeBar(p.mult - 1, d.model.cap - 1)}<span class="${p.mult > 1.03 ? 'up' : p.mult < 0.97 ? 'down' : ''}">${signed(p.mult - 1)}</span></div><div class="rp-val"><i style="width:${Math.round((p.val / maxVal) * 100)}%"></i><b>${Math.round(p.val)}</b></div></div>`; };

  const nudgeRows = d.model.nudges.map((n) => ({ label: (NUDGE_LABEL[`${n.pos}:${n.key}`] || `${n.pos} ${n.key}`).replace(/^(Quarterback|Running back|Receiver|Tight end|Any position): /, (m0, w) => `${{ Quarterback: 'QB', 'Running back': 'RB', Receiver: 'WR', 'Tight end': 'TE', 'Any position': 'All' }[w]}: `).replace(/ in his (last|best) college season| \(fewer seasons played\)|, where the market strays from it/g, ''), v: (n.perSd >= 1 ? n.perSd : 1 / n.perSd) - 1 }));
  const baseChart = (x) => panel(6, `${posTag(x)} hit rate by where the NFL took him`, hbars(d.base[x].filter((r) => r.n >= 5).slice(0, 5).map((r) => ({ label: `${r.label} (${r.n})`, v: r.hit, note: `${r.n} players` })), { max: 1, color: COLOR[x], labelW: 118, W: 350, rowH: 22, aria: `${x} hit rate by NFL draft position` }));
  const patPairs = d.patterns.map((p) => ({ label: `${p.pos}: ${p.title.replace(/^(Quarterbacks|Backs|Receivers|Tight ends) (who|that) /, '').replace(/^First-round receivers by age$/, 'age as a first-round receiver').replace(/^Running back size$/, 'size').replace(/^Receiver 40 times$/, '40 time')}`, a: { label: p.rows[0].label, v: p.rows[0].hit }, b: { label: p.rows[p.rows.length - 1].label, v: p.rows[p.rows.length - 1].hit } }));
  const OUT = OUTCOMES, OCOL = OUTCOME_COLOR;
  const classCols = d.classes.map((c) => { const ps = drafted.filter((p) => p.c === c); return { label: `${c}${c > d.trainMax ? '*' : ''}`, vals: { Stars: ps.filter((p) => p.star).length, Comets: ps.filter((p) => p.comet).length, 'Other hits': ps.filter((p) => p.hit && !p.star && !p.comet).length } }; });
  const hmList = (l) => `<div class="rp-list">${l.map((p) => `<div><span class="rp-yr">${p.c}</span>${posTag(p.p)}<b>${esc(p.n)}</b><span class="rp-rm">${p.rk <= 48 ? slot(p.rk) : 'Undrafted'}</span><span class="rp-v">${Math.round(p.v)}</span></div>`).join('')}</div>`;
  const ruleFig = [pct(bands[0].star), pct(starsR1), firstAt('QB'), `${pct(dayOne)}<small> v ${pct(dayThree)}</small>`, signed(b.edge)];
  const ruleCap = ['of top-three picks became stars', 'of stars went in round one', 'where the first QB usually goes', 'hit rate: NFL round one v day three', 'model against the room, back-test'];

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
      <div class="rp-body">
        <div class="rp-grid rp-board">${[1, 2, 3, 4].map(roundBlock).join('')}</div>
        <div class="rp-grid">
          ${panel(7, 'The board by position', stackRows(boardMix, POS, COLOR, { rowH: 24, W: 430, L: 62, aria: 'Positions in each round of the model board' }))}
          ${panel(5, 'How to read it', `<p class="rp-p">"Room" is the average rookie-draft slot. "Gap" is how many places the model has a player ahead of (+) or behind (−) it.</p><p class="rp-p">The model ${edgeLine}. The pages that follow are how the ranking was built, in reverse.</p>`)}
        </div>
      </div>
      ${foot}
    </section>

    ${page(1, 'Working backwards', 'Why each player is ranked where he is', `
      <div class="rp-grid">
        ${panel(6, '<span class="up">Model likes more than the room</span>', `<ul class="rp-ul">${callList(likes, 'likes more')}</ul>`)}
        ${panel(6, '<span class="down">Model likes less</span>', `<ul class="rp-ul">${callList(fades, 'likes less')}</ul>`)}
      </div>
      <p class="rp-lede">Every ranking starts from the room's own order and moves only as far as a handful of traits allow. The bar shows how far the traits moved a player's value (the cap is ${signed(d.model.cap - 1)} either way); value is the points above a replacement-level starter expected over his first three seasons.</p>
      <div class="rp-whys"><div class="rp-why rp-whyh"><span></span><span>Player</span><span>The reasoning</span><span>Nudge</span><span>Value</span></div>${top.slice(0, 14).map(whyCard).join('')}</div>`)}

    ${page(2, 'The method', 'How the model ranks a class', `
      <div class="rp-grid">
        ${panel(5, 'Three steps', `<ol class="rp-steps"><li><b>Start with the room.</b> Each player gets the value his draft slot has returned over the years.</li><li><b>Nudge for a few traits.</b> Value moves by at most ${Math.round((d.model.cap - 1) * 100)}% for the traits charted here.</li><li><b>Take the best value, but wait when it is safe.</b> If the room will not reach a player before your next pick, take someone else now.</li></ol>`)}
        ${panel(7, 'The nudges: what each trait is worth', hbars(nudgeRows, { fmt: signed, color: 'var(--green)', labelW: 232, W: 440, rowH: 23, aria: 'Effect of each trait on a player\'s value' }), `For a player who stands well out on the trait, before the cap. At the same slot the model also values ${POS.slice(1).map((x) => `${x} ${signed(d.model.tilt[x] - 1)}`).join(', ')} against QB.`)}
      </div>
      <h3 class="rp-h3">Has it earned any trust?</h3>
      <div class="rp-tiles">${tile(signed(b.edge), `value against following ADP, ${b.classes[0].cls}–${b.classes[b.classes.length - 1].cls}`, 'lead')}${tile(`${signed(b.lo)} to ${signed(b.hi)}`, 'the range that edge could plausibly be')}${tile(`${b.won} of ${b.of}`, 'classes where the model did better')}${tile(signed(b.realEdge), `in ${b.realYears[0]}–${b.realYears[b.realYears.length - 1]}, against real Sleeper drafts`)}</div>
      <div class="rp-grid">
        ${panel(7, 'Value of four picks, class by class', groupCols(btGroups, ['Model', 'Following ADP'], btColors, { fmt: (v) => Math.round(v), W: 430, H: 220, aria: 'Value of four picks by class: model against following ADP' }), 'Average over all twelve draft slots. Each class is drafted by a model that never saw it. * the room\'s order is estimated.')}
        ${panel(5, 'The verdict', `<p class="rp-p">${verdict}</p><p class="rp-p">It finds ${b.hits} hits a draft against ${b.adpHits} for the room. One star swings a whole class, so ${b.of} classes cannot settle it.</p><h4 class="rp-h4">Tried and dropped</h4><ul class="rp-ul"><li>NFL draft slot alone: about 18% worse than following ADP.</li><li>Twenty free traits: it chased outliers.</li><li>Combine numbers, landing spot, receiver market share: no help out of sample.</li></ul>`)}
      </div>`)}

    ${page(3, 'The evidence', 'The patterns the model leans on', `
      <p class="rp-lede">The NFL draft is the best single predictor there is. The first row is the hit rate by where the NFL took a player; the chart under it is what still mattered among players taken in the same range. The groups are small: read them as leans, not laws.</p>
      <div class="rp-grid">${POS.map(baseChart).join('')}</div>
      <div class="rp-grid">${panel(12, 'What still mattered after draft position: hit rate, low group against high group', pairBars(patPairs, { labelW: 250, W: 720, aria: 'Hit rate for the low and high group of each pattern' }), 'What did not help once draft position was known: landing spot, combine numbers for receivers and backs, and college market share for receivers.')}</div>`)}

    ${page(4, 'The market', 'What a rookie pick has been worth', `
      <p class="rp-lede">Classes ${first}–${d.trainMax}, the ones with three seasons played. Value is points above a replacement-level starter over a player's first three seasons.</p>
      <div class="rp-grid">
        ${panel(6, 'Average value by pick', hbars(bands.map((r) => ({ label: r.label, v: r.v, note: `${r.n} players` })), { fmt: (v) => Math.round(v), labelW: 76, W: 350, rowH: 28, aria: 'Average value by pick range' }))}
        ${panel(6, 'Hit and star rate by pick', groupCols(bands.map((r) => ({ label: r.label.replace('Round ', 'R').replace(/1\.0?(\d+)–1\.0?(\d+)/, '$1–$2'), vals: { Hit: r.hit, Star: r.star } })), ['Hit', 'Star'], { Hit: 'var(--green)', Star: 'var(--gold)' }, { max: 1, W: 350, H: 200, aria: 'Hit and star rate by pick range' }), 'Picks 1–3, 4–6 and 7–12 of round one, then rounds two to four.')}
      </div>
      <div class="rp-grid">
        ${panel(7, 'Who gets drafted where', stackRows(share, POS, COLOR, { rowH: 28, W: 430, L: 62 }), `Share of each round's picks by position, classes ${first}–${latest}.`)}
        ${panel(5, 'When the first one goes', pickLine(POS.map((x) => ({ label: x, at: hist && hist.slot[x] ? hist.slot[x][0] : null, color: COLOR[x] })), { aria: 'Average pick of the first player taken at each position', W: 300, picks: Math.max(12, Math.ceil(Math.max(...POS.map((x) => (hist && hist.slot[x] ? hist.slot[x][0] : 1))) / 12) * 12) }), hist ? `Average pick of the first player at each position, ${hist.classes.length} classes with real Sleeper drafts. Round one averages ${POS.map((x) => `${hist.cum[x].mean[11].toFixed(1)} ${x}`).join(', ')}.` : '')}
      </div>`)}

    ${page(5, 'The record', `Ten years of rookie drafts, ${first}–${latest}`, `
      <div class="rp-tiles five">${tile(drafted.length, `picks studied: ${years} classes of 48`)}${tile(`${T.Star} <small>${pct(T.Star / (drafted.length || 1))}</small>`, 'stars', 'lead')}${tile(`${T.Comet} <small>${pct(T.Comet / (drafted.length || 1))}</small>`, 'comets')}${tile(`${T.Hit} <small>${pct(T.Hit / (drafted.length || 1))}</small>`, 'other hits')}${tile(`${T.Miss} <small>${pct(T.Miss / (drafted.length || 1))}</small>`, `misses · ${T['Too early']} too early to call`)}</div>
      <div class="rp-grid">
        ${panel(6, 'Outcomes by position', stackRows(POS.map((x) => ({ label: x, counts: tally(drafted.filter((p) => p.p === x)) })), OUT, OCOL, { rowH: 26, W: 350, L: 34, short: () => '', aria: 'Outcomes by position' }))}
        ${panel(6, 'Outcomes by round', stackRows([1, 2, 3, 4].map((r) => ({ label: `R${r}`, counts: tally(drafted.filter((p) => Math.ceil(p.rk / 12) === r)) })), OUT, OCOL, { rowH: 26, W: 350, L: 34, short: () => '', aria: 'Outcomes by round' }))}
      </div>
      <div class="rp-grid">${panel(12, 'Stars, comets and hits by class', groupCols(classCols, ['Stars', 'Comets', 'Other hits'], { Stars: 'var(--gold)', Comets: '#a06bff', 'Other hits': 'var(--green)' }, { fmt: (v) => Math.round(v), W: 720, H: 150, aria: 'Stars, comets and other hits in each class' }), '* still playing out its first three seasons.')}</div>
      <div class="rp-grid">
        ${panel(6, '<span class="up">Steals: hits after round one</span>', hmList(steals.slice(0, 8)))}
        ${panel(6, '<span class="down">Busts: first-rounders who never hit</span>', hmList(busts.slice(0, 8)))}
      </div>
      <p class="rp-cap">${starLine(d)} Hit: a starter-level season short of that. The last column of each list is value. ${hitsAll.filter((p) => p.rk > 48).length} hits were not drafted at all.</p>`)}

    ${page(6, 'On the clock', 'Five rules for draft night', `
      <div class="rp-rules">${rules.map(([t, x], i) => `<div class="rp-rule"><div class="rp-fig"><b>${ruleFig[i]}</b><span>${ruleCap[i]}</span></div><div><h3 class="rp-rt"><i>${i + 1}</i>${t}</h3><p class="rp-p">${x}</p></div></div>`).join('')}</div>
      <div class="rp-grid">${panel(12, 'What this report cannot tell you', `<ul class="rp-ul rp-two"><li>${draftsSeen.toLocaleString()} Sleeper drafts back the room's order for ${d.realAdp[0]}–${d.realAdp[d.realAdp.length - 1]}. For ${first}–${d.realAdp[0] - 1} the order is estimated from position and NFL draft slot.</li><li>Classes after ${d.trainMax} have not played three seasons, so their outcomes are still open and they are left out of every hit rate.</li><li>Not in the data: college targets, air yards and routes, scouting grades, injuries, and anything after the study was built on ${esc(made)}.</li></ul>`)}</div>`)}
    ${d.classes.map(classPage).join('')}
  </div>`;
}
