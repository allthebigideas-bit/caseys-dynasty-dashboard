// Service worker: message router, alarms, network rules,
// and the dossier's background watcher.

import { store, log, notify } from './lib/util.js';
import { swapAccount } from './lib/accounts.js';
import * as sleeper from './lib/sleeper.js';
import { createEngine } from './lib/engine.js';
import { networkSleeper } from './lib/sleeper-port.js';
import * as alerts from './lib/alerts.js';
import * as movers from './lib/movers.js';
import { ownTeam } from './lib/ownteam.js';

const engine = createEngine({ store, sleeper: networkSleeper, alarms: chrome.alarms, power: chrome.power, notify });

const DOSSIER = 'dossier/dossier.html';
const MOVERS = 'dossier/dossier.html#movers';

// Sleeper's GraphQL endpoint expects requests to come from sleeper.com.
// This rule only touches requests this extension itself sends there.
async function installRules() {
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [1],
    addRules: [{
      id: 1,
      priority: 1,
      action: {
        type: 'modifyHeaders',
        requestHeaders: [
          { header: 'origin', operation: 'set', value: 'https://sleeper.com' },
          { header: 'referer', operation: 'set', value: 'https://sleeper.com/' },
        ],
      },
      condition: {
        urlFilter: '|https://sleeper.com/graphql',
        initiatorDomains: [chrome.runtime.id],
        resourceTypes: ['xmlhttprequest', 'other'],
      },
    }],
  });
}

async function ensureWatch() {
  const a = await chrome.alarms.get('dossier-watch');
  if (!a) await chrome.alarms.create('dossier-watch', { periodInMinutes: 5, delayInMinutes: 1 });
}

// Sleeper tabs that were already open when the extension was installed or
// updated don't get the login-capture script until they reload, so add it now.
async function injectIntoOpenSleeperTabs() {
  const tabs = await chrome.tabs.query({ url: 'https://sleeper.com/*' }).catch(() => []);
  for (const t of tabs) {
    await chrome.scripting.executeScript({ target: { tabId: t.id }, files: ['content/sleeper.js'] }).catch(() => {});
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  await sleeper.getAuth(); // repairs a login saved with a rounded user ID
  await installRules();
  injectIntoOpenSleeperTabs();
  await engine.ensureAlarm();
  await ensureWatch();
});

chrome.runtime.onStartup.addListener(async () => {
  await engine.ensureAlarm();
  await ensureWatch();
  engine.tick();
});

chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === 'wv-tick') engine.tick();
  if (a.name === 'dossier-watch') {
    alerts.check().catch((e) => console.warn('[CDD] watch', e));
    movers.check({ notify: (title, body) => notify(title, body, `movers-${Date.now()}`), sleeper, ownTeam }).catch((e) => console.warn('[CDD] movers', e));
  }
});

async function openPage(path) {
  const url = chrome.runtime.getURL(path);
  const base = chrome.runtime.getURL(DOSSIER);
  const tabs = await chrome.tabs.query({ url: base + '*' }).catch(() => []);
  if (tabs.length) {
    await chrome.tabs.update(tabs[0].id, path === DOSSIER ? { active: true } : { active: true, url });
    await chrome.windows.update(tabs[0].windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url });
  }
}

chrome.action.onClicked.addListener(() => openPage(DOSSIER));
chrome.notifications.onClicked.addListener((id) => {
  openPage(id.startsWith('movers-') ? MOVERS : DOSSIER);
  chrome.notifications.clear(id);
});

// ---- handlers -------------------------------------------------------------------

const handlers = {
  async sleeperToken({ token }) {
    const cur = await sleeper.getAuth();
    if (cur.token === token) return { ok: true, unchanged: true };
    const r = await sleeper.saveToken(token);
    if (!r.ok) return r;
    await log('info', 'Sleeper', `Login captured for ${r.sleeper.displayName || r.sleeper.userId}.`);
    // A different person logged in to sleeper.com in this browser: stand down any
    // waiver runs armed for the previous account's team. The dossier notices the
    // new login itself and switches to the new owner's team.
    if (cur.userId && String(cur.userId) !== String(r.sleeper.userId)) {
      const leagues = await store.get('leagues', {});
      for (const uid of Object.keys(leagues)) {
        if (String(leagues[uid].ownerUserId || cur.userId) !== String(r.sleeper.userId)) {
          await engine.disarm(uid).catch(() => {});
          delete leagues[uid];
        }
      }
      await store.set('leagues', leagues);
      await swapAccount(cur.userId, r.sleeper.userId);
      await log('info', 'Sleeper', `Switched accounts (was ${cur.displayName || cur.userId}). Waiver runs for the previous account were stopped.`);
    }
    return r;
  },

  async arm({ uid, now }) {
    return engine.arm(uid, { now: !!now });
  },

  async disarm({ uid }) {
    await engine.disarm(uid);
    return { ok: true };
  },

  async dryRun({ uid }) {
    return { actions: await engine.dryRun(uid) };
  },

  async savePlan({ uid, plan }) {
    return { plan: await engine.savePlan(uid, plan) };
  },

  async watchNow() {
    return { result: await alerts.check() };
  },
};

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const fn = handlers[msg && msg.type];
  if (!fn) return false;
  Promise.resolve()
    .then(() => fn(msg))
    .then((r) => sendResponse({ ok: true, ...r }))
    .catch((e) => sendResponse({ ok: false, error: e.message || String(e) }));
  return true;
});
