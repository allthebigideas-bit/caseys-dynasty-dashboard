// The overnight engine. Runs once a minute (chrome.alarms) while any league
// is armed:
//   waiting  → before the league's "start checking" time
//   watching → polling for proof that waivers have processed
//   claiming → adding the highest-ranked available targets into your spots
//   done     → all spots filled, list exhausted, or the window closed

import { classifyError, nextWindowStart, fmtTime, APP_NAME } from './util.js';
import { ownTeam } from './ownteam.js';

export const DEFAULT_PLAN = {
  enabled: true,
  drops: [],          // player ids in drop order; "OPEN" = an open roster slot
  targets: [],        // [{name,pos,team,id,src}] in priority order
  startCheck: '00:55',
  fallbackMin: 45,
  retryMin: 10,
  giveUpHours: 4,
  run: null,
  lastRun: null,
};

// What a save from the Waivers page may change. The run and its history are the engine's.
const EDITABLE = ['enabled', 'drops', 'targets', 'startCheck', 'fallbackMin', 'retryMin', 'giveUpHours'];
const LOG_MAX = 600;

// The engine is built from what it depends on, so a whole run can be driven in
// a test: `store` (the Storage seam), `sleeper` (the Sleeper port), `alarms`
// and `power` (chrome.alarms and chrome.power, or stand-ins), `now` (the clock)
// and `notify(title, message)`. The background builds one.
export function createEngine({ store, sleeper, alarms, power, now = Date.now, notify = () => {} }) {

  async function log(level, leagueName, msg) {
    const entry = { ts: now(), level, league: leagueName || '', msg };
    await store.update('log', (arr) => [...arr, entry].slice(-LOG_MAX), []);
    (level === 'error' ? console.error : console.log)(`[CDD] ${leagueName || ''} ${msg}`);
  }

  // Sleeper, as the run needs it.
  async function snapshotOf(league) {
    const r = await sleeper.processedWaiverIds(league.leagueId);
    return { ids: r.ids, via: r.via };
  }
  async function detect(league, run) {
    const r = await sleeper.processedWaiverIds(league.leagueId);
    const seen = new Set(run.snapshot.ids || []);
    const fresh = r.ids.filter((id) => !seen.has(id));
    if (fresh.length) return { processed: true, reason: `${fresh.length} waiver claim(s) just processed in the league` };
    return { processed: false, note: `No processed claims yet (checked via ${r.via})` };
  }
  const rosterOf = (league, rosters) => {
    const mine = rosters.find((r) => r.roster_id === league.rosterId);
    return { mine: (mine && mine.players) || [], all: rosters };
  };
  function availability(ids, roster) {
    const taken = new Set();
    for (const r of roster.all) for (const p of r.players || []) taken.add(String(p));
    return Object.fromEntries(ids.map((id) => [id, taken.has(String(id)) ? 'taken' : 'free']));
  }
  async function add(league, addId, dropId) {
    const t = await sleeper.addDrop(league.leagueId, league.rosterId, addId, dropId);
    return t.transaction_id;
  }

  // The own-team gate, asked with today's rosters. A league record with no owner
  // details never opens it.
  async function ownsTeam(league, rosters) {
    if (!league.ownerUserId) return false;
    return ownTeam({ rosters, rosterId: league.rosterId }, await sleeper.login()) === 'own';
  }

  // ---- storage helpers ----------------------------------------------------------

  async function loadCtx(uid) {
    const [plans, leagues] = await Promise.all([store.get('plans', {}), store.get('leagues', {})]);
    const plan = { ...DEFAULT_PLAN, ...(plans[uid] || {}) };
    const league = leagues[uid];
    if (!league) throw new Error('This league isn\'t set up for waiver claims yet. Sync the dashboard while logged in to Sleeper with your own team showing, then try again.');
    return { plan, league };
  }

  async function saveRun(uid, run, { finished = false } = {}) {
    await store.update('plans', (plans) => {
      const p = { ...DEFAULT_PLAN, ...(plans[uid] || {}) };
      if (finished) {
        p.lastRun = run;
        p.run = null;
      } else {
        p.run = run;
      }
      plans[uid] = p;
      return plans;
    }, {});
  }

  // The engine is the only writer of waiver plans. A save from the Waivers page
  // replaces the fields a league member edits and leaves a run's progress alone.
  async function savePlan(uid, patch) {
    let saved;
    await store.update('plans', (plans) => {
      saved = { ...DEFAULT_PLAN, ...(plans[uid] || {}) };
      for (const k of EDITABLE) if (patch && k in patch) saved[k] = patch[k];
      plans[uid] = saved;
      return plans;
    }, {});
    return saved;
  }

  // ---- arming -------------------------------------------------------------------

  async function arm(uid, { now: claimNow = false } = {}) {
    const { plan, league } = await loadCtx(uid);
    const targets = plan.targets.filter((t) => t.id);
    if (!targets.length) throw new Error('Add at least one target player (that matched in this league).');
    if (!plan.drops.length) throw new Error('Pick at least one drop spot (a player to drop, or "open roster slot").');

    const warnings = [];
    const unmatched = plan.targets.filter((t) => !t.id).map((t) => t.name);
    if (unmatched.length) warnings.push(`Couldn't match in this league, will skip: ${unmatched.join(', ')}`);
    if (league.continuousWaivers) warnings.push('This league looks like it uses continuous waivers — there may be no free-agent window to grab.');

    // Weekly-waiver leagues only process on one morning; arming on any other day
    // used to start the run the very next night, a day or more too early.
    const windowStart = claimNow ? now() : nextWindowStart(plan.startCheck, plan.giveUpHours, now(), league.waiverDay === undefined ? 3 : league.waiverDay);
    const auth = await sleeper.login();
    if (!auth.token) throw new Error('No Sleeper login captured. Open sleeper.com (logged in), then try again.');
    if (!league.ownerUserId) throw new Error('This league\'s record has no owner details. Sync the dashboard with your own team showing, then try again.');
    if (!(await ownsTeam(league, await sleeper.leagueRosters(league.leagueId)))) throw new Error(`This team belongs to a different Sleeper account than the one logged in to this browser (${auth.displayName || auth.userId}). Waiver claims only work for your own team.`);
    const needUntil = windowStart + plan.giveUpHours * 3600e3;
    if (auth.exp && auth.exp < needUntil) warnings.push(`Your Sleeper login expires ${fmtTime(auth.exp)} — before the run ends. Log out and back in on sleeper.com to refresh it.`);

    let snapshot = {};
    try {
      snapshot = await snapshotOf(league);
    } catch (e) {
      if (e.kind === 'auth') throw e;
      warnings.push(`Couldn't take the starting snapshot (${e.message}); will rely on the fallback timer.`);
    }

    const run = {
      armedAt: now(),
      windowStart,
      phase: claimNow ? 'claiming' : 'waiting',
      mode: claimNow ? 'manual' : null,
      snapshot,
      names: Object.fromEntries(plan.targets.filter((t) => t.id).map((t) => [t.id, t.name])),
      detectedAt: claimNow ? now() : null,
      claimed: [],
      skipped: {},
      attempts: {},
      usedSpots: [],
      deadSpots: [],
      lastTick: null,
      lastMsg: claimNow ? 'Claiming now' : `Armed — checking from ${fmtTime(windowStart)}`,
      errors: 0,
    };
    await saveRun(uid, run);
    await log('info', league.name, claimNow ? 'Manual claim run started.' : `Armed. Will start checking ${fmtTime(windowStart)}.`);
    for (const w of warnings) await log('warn', league.name, w);
    await ensureAlarm();
    await updateKeepAwake();
    if (claimNow) tick();
    return { run, warnings };
  }

  async function disarm(uid) {
    const plans = await store.get('plans', {});
    const p = plans[uid];
    if (!p || !p.run) return;
    const leagues = await store.get('leagues', {});
    p.run.phase = 'done';
    p.run.lastMsg = 'Disarmed by you';
    p.run.finishedAt = now();
    await saveRun(uid, p.run, { finished: true });
    await log('info', leagues[uid] && leagues[uid].name, 'Disarmed.');
    await updateKeepAwake();
  }

  // ---- the minute tick ------------------------------------------------------------

  let ticking = false;

  async function tick() {
    if (ticking) return;
    ticking = true;
    try {
      const plans = await store.get('plans', {});
      const armed = Object.keys(plans).filter((uid) => plans[uid].run);
      await updateKeepAwake(armed.length > 0);
      for (const uid of armed) {
        try {
          await stepLeague(uid);
        } catch (e) {
          console.error('step failed', uid, e);
        }
      }
    } finally {
      ticking = false;
    }
  }

  async function stepLeague(uid) {
    const { plan, league } = await loadCtx(uid);
    const run = plan.run;
    const t = now();
    run.lastTick = t;

    if (t < run.windowStart) {
      run.phase = 'waiting';
      run.lastMsg = `Waiting — checking starts ${fmtTime(run.windowStart)}`;
      return saveRun(uid, run);
    }
    if (t > run.windowStart + plan.giveUpHours * 3600e3) {
      return finish(uid, league, run, 'Window closed before all spots were filled.');
    }

    try {
      // From here a tick can lead to a claim, so each one asks the own-team gate
      // with today's rosters: a different login, or a co-owner removed overnight,
      // ends the run.
      const rosters = await sleeper.leagueRosters(league.leagueId);
      if (!(await ownsTeam(league, rosters))) return stop(uid, league, run, 'Stopped: the Sleeper login no longer owns this team.');
      if (run.phase === 'waiting') {
        run.phase = 'watching';
        await log('info', league.name, 'Watching for waivers to clear.');
      }
      if (run.phase === 'watching') {
        const det = await detect(league, run);
        if (det.processed) {
          run.phase = 'claiming';
          run.mode = 'detected';
          run.detectedAt = t;
          await log('info', league.name, `Waivers have run: ${det.reason}.`);
        } else if (t >= run.windowStart + plan.fallbackMin * 60e3) {
          run.phase = 'claiming';
          run.mode = 'fallback';
          run.detectedAt = t;
          await log('warn', league.name, `No waiver signal after ${plan.fallbackMin} min — trying adds anyway.`);
        } else {
          run.lastMsg = det.note || 'Waiting for waivers';
          run.errors = 0;
          return saveRun(uid, run);
        }
      }
      if (run.phase === 'claiming') {
        const result = await claimStep(league, plan, run, rosterOf(league, rosters), { dryRun: false });
        run.errors = 0;
        if (result.finished) return finish(uid, league, run, result.reason);
      }
      return saveRun(uid, run);
    } catch (e) {
      run.errors = (run.errors || 0) + 1;
      run.lastMsg = `Error: ${e.message}`;
      await log('error', league.name, e.message);
      if ((e.kind === 'auth' && run.errors % 15 === 1) || run.errors === 3) {
        notify(`${APP_NAME} — ${league.name}`, e.kind === 'auth' ? `Login problem: ${e.message}` : `Repeated errors: ${e.message}`);
      }
      return saveRun(uid, run);
    }
  }

  // The gate closed mid-run: end it and say why in the log.
  async function stop(uid, league, run, reason) {
    run.phase = 'done';
    run.finishedAt = now();
    run.lastMsg = reason;
    await log('warn', league.name, `${reason} Nothing more will be claimed.`);
    notify(`${APP_NAME} — ${league.name}`, reason);
    await saveRun(uid, run, { finished: true });
    await updateKeepAwake();
  }

  async function finish(uid, league, run, reason) {
    run.phase = 'done';
    run.finishedAt = now();
    run.lastMsg = reason;
    const got = run.claimed.map((c) => c.name).join(', ') || 'nobody';
    await log('info', league.name, `Done. ${reason} Added: ${got}.`);
    notify(`${APP_NAME} — ${league.name}`, `Done. Added: ${got}.`);
    await saveRun(uid, run, { finished: true });
    await updateKeepAwake();
  }

  // One pass over the target list. With dryRun, nothing is sent; the planned
  // moves are returned instead.
  async function claimStep(league, plan, run, roster, { dryRun }) {
    const actions = [];
    const mine = new Set(roster.mine.map(String));

    // Which spots can still be used, in order.
    const spots = [];
    for (let i = 0; i < plan.drops.length; i++) {
      const d = plan.drops[i];
      if (run.usedSpots.includes(i) || run.deadSpots.includes(i)) continue;
      if (d !== 'OPEN' && !mine.has(String(d))) {
        if (dryRun) actions.push(`Skip drop spot ${dropName(league, d)} — no longer on your roster`);
        else {
          run.deadSpots.push(i);
          await log('warn', league.name, `Drop candidate ${dropName(league, d)} is no longer on your roster — that spot is skipped.`);
        }
        continue;
      }
      spots.push(i);
    }

    const remaining = plan.targets.filter((t) => t.id && !run.skipped[t.id] && !run.claimed.some((c) => c.id === t.id));
    if (!spots.length) return { finished: true, reason: 'All spots used.', actions };
    if (!remaining.length) return { finished: true, reason: 'No targets left on the list.', actions };

    const avail = availability(remaining.map((t) => t.id), roster);
    const free = [...spots];

    for (const t of remaining) {
      if (!free.length) break;
      const a = avail[t.id];
      if (mine.has(String(t.id))) {
        if (dryRun) actions.push(`Skip ${t.name} — already on your roster`);
        else run.skipped[t.id] = 'already on your roster';
        continue;
      }
      if (a === 'taken') {
        if (dryRun) actions.push(`Skip ${t.name} — rostered by another team`);
        else { run.skipped[t.id] = 'rostered by another team'; await log('info', league.name, `${t.name} is gone — rostered by another team.`); }
        continue;
      }
      if (a === 'waivers') {
        const waited = noteAttempt(run, t, 'still on waivers', dryRun);
        if (waited > plan.retryMin * 60e3) {
          if (!dryRun) { run.skipped[t.id] = 'still on waivers (individual hold)'; await log('info', league.name, `${t.name} is still on waivers — moving on.`); }
          continue;
        }
        if (dryRun) actions.push(`Hold a spot for ${t.name} — still on waivers`);
        free.shift(); // hold this spot for him for now
        continue;
      }

      const spotIdx = free[0];
      const drop = plan.drops[spotIdx] === 'OPEN' ? null : plan.drops[spotIdx];
      const label = `${t.name}${drop ? ` (dropping ${dropName(league, drop)})` : ' (into an open spot)'}`;
      if (dryRun) {
        actions.push(`Add ${label}`);
        free.shift();
        continue;
      }

      try {
        const ref = await add(league, t.id, drop);
        run.claimed.push({ id: t.id, name: t.name, drop, dropName: drop ? dropName(league, drop) : null, at: now(), ref });
        run.usedSpots.push(spotIdx);
        free.shift();
        await log('success', league.name, `Added ${label}.`);
        notify(`${APP_NAME} — ${league.name}`, `Added ${label}`);
      } catch (e) {
        let kind = e.kind || classifyError(e.message, e.status);
        // Sleeper can't tell us waiver status up front; an "unavailable" error
        // on a player no one has rostered most likely means "still on waivers".
        if (kind === 'taken' && a === 'free') kind = 'waiver';
        await log(kind === 'auth' ? 'error' : 'warn', league.name, `Add ${t.name} failed (${kind}): ${e.message}`);
        if (kind === 'auth') {
          e.kind = 'auth';
          throw e;
        }
        if (kind === 'pending') {
          run.skipped[t.id] = 'became a pending waiver claim — check the app';
          notify(`${APP_NAME} — ${league.name}`, e.message);
          continue;
        }
        if (kind === 'taken') {
          run.skipped[t.id] = e.message;
          continue;
        }
        if (kind === 'rosterfull' && !drop) {
          run.deadSpots.push(spotIdx);
          free.shift();
          await log('warn', league.name, 'An "open roster slot" spot is not actually open — skipping it.');
          continue;
        }
        // waiver / other: retry this player on the next tick, up to retryMin.
        const waited = noteAttempt(run, t, e.message, false);
        if (waited > plan.retryMin * 60e3) {
          run.skipped[t.id] = e.message;
          await log('info', league.name, `Giving up on ${t.name} after ${plan.retryMin} min.`);
          continue;
        }
        free.shift(); // keep the spot for him until the retry window passes
      }
    }

    const spotsLeft = plan.drops.filter((_, i) => !run.usedSpots.includes(i) && !run.deadSpots.includes(i)).length;
    const targetsLeft = plan.targets.filter((t) => t.id && !run.skipped[t.id] && !run.claimed.some((c) => c.id === t.id)).length;
    run.lastMsg = `Claimed ${run.claimed.length}; ${spotsLeft} spot(s) and ${targetsLeft} target(s) left`;
    if (!dryRun) {
      if (!spotsLeft) return { finished: true, reason: 'All spots filled.', actions };
      if (!targetsLeft) return { finished: true, reason: 'Ran out of targets.', actions };
    }
    return { finished: false, actions };
  }

  function noteAttempt(run, t, msg, dryRun) {
    const at = now();
    const a = run.attempts[t.id] || { first: at, n: 0 };
    if (!dryRun) {
      a.n += 1;
      a.last = msg;
      run.attempts[t.id] = a;
    }
    return at - a.first;
  }

  function dropName(league, id) {
    const p = (league.rosterPlayers || []).find((x) => String(x.id) === String(id));
    return p ? p.name : String(id);
  }

  // "What would happen if waivers had just cleared?" — no adds are sent.
  async function dryRun(uid) {
    const { plan, league } = await loadCtx(uid);
    const run = { claimed: [], skipped: {}, attempts: {}, usedSpots: [], deadSpots: [] };
    const r = await claimStep(league, plan, run, rosterOf(league, await sleeper.leagueRosters(league.leagueId)), { dryRun: true });
    const unmatched = plan.targets.filter((t) => !t.id).map((t) => `Can't find ${t.name} in this league`);
    return [...r.actions, ...unmatched];
  }

  // ---- background plumbing ---------------------------------------------------------

  async function ensureAlarm() {
    const a = await alarms.get('wv-tick');
    if (!a) await alarms.create('wv-tick', { periodInMinutes: 1 });
  }

  // Keeps the computer from going to sleep while any league is armed.
  async function updateKeepAwake(force) {
    let any = force;
    if (any === undefined) {
      const plans = await store.get('plans', {});
      any = Object.values(plans).some((p) => p.run);
    }
    try {
      if (any) power.requestKeepAwake('system');
      else power.releaseKeepAwake();
    } catch (e) {
      console.warn('power API', e);
    }
  }

  return { arm, disarm, dryRun, tick, savePlan, ensureAlarm, updateKeepAwake };
}
