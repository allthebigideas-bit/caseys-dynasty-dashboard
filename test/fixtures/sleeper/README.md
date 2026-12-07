# Sleeper fixtures

Recorded from the test league, Casey's Dynasty League (`1313340828264960001`), and served to tests by `fixtureSleeper` in `lib/sleeper-port.js`.

- `rest.json`: REST responses keyed by path (`PATHS` in `lib/sleeper.js`). Re-record with `node scripts/record-fixtures.js`; it needs no login. Under the Claude Code sandbox, prefix it with `NODE_USE_ENV_PROXY=1` so Node's fetch goes through the sandbox's proxy.
- `league.json`: the IDs the recording used (the login, the rival picked for "viewing as").
- `gql.json`: offers (`trades:<leagueId>`) and the trade block (`leaguePlayers:<leagueId>`). They need a login, so no script records them.

## gql.json is a real capture

`gql.json` was captured by hand on 2026-12-07 from the login that owns roster 9, three weeks after `rest.json` (2026-11-17). So its two trades are newer than anything in `rest.json`, and the rosters in `rest.json` are from before them.

It was trimmed before it went in:

- Kept: the two completed trades, and the four trade-block entries as Sleeper returned them. One entry is a pick (`10,2027,2`) that roster 5 listed and then traded to roster 6. Sleeper left the flag on; `test/model.test.js` checks the league model leaves it out.
- Left out: four offers that were never accepted (one `cancelled`, three `rejected`). Only the two teams in an offer can see it, and this repo is public.

No pending offer (`proposed`) was open at the time, so the fixture has none.

## Capturing it again

Open the dashboard while logged in to sleeper.com, open DevTools on it (F12, Console), and run:

```js
(async () => {
  const sl = await import('/lib/sleeper.js');
  const id = '1313340828264960001';
  const trades = (await sl.gqlTrades(id)).slice(0, 6);
  const lp = (await sl.gqlLeaguePlayers(id)).filter((p) => p.settings && p.settings.otb).slice(0, 4);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ [`trades:${id}`]: trades, [`leaguePlayers:${id}`]: lp }, null, 1)], { type: 'application/json' }));
  a.download = 'gql.json';
  a.click();
})();
```

It downloads `gql.json`. Before committing, take out every offer that is not `complete`, unless both teams in it don't mind it being public. The snippet saves responses only, never the login token.
