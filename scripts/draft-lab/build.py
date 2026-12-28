"""Draft lab: ten years of rookie drafts, studied.

Builds draft-lab.json, which the dashboard's Draft lab pages read. One row per offensive rookie
(QB/RB/WR/TE) with: where Sleeper rookie drafts took him (12 teams, 4 rounds), where the NFL took
him, his size, combine and college production, and what he did in his first three NFL seasons in
this league's scoring (PPR, TE +0.5 a catch, 6-point passing TDs, -2 interceptions). On top of
that: hit rates, the patterns that held up, and a draft model with its back-test.

    python scripts/draft-lab/build.py --drafts drafts --out drafts [--cache .cache]

--drafts is the folder the rookie-drafts collector writes (drafts.jsonl, players.json).
Sources: nflverse-data (players, combine, weekly stats), dynastyprocess (player ids),
sportsdataverse-data (ESPN college box scores), Sleeper (rookie drafts).
"""
import argparse, json, os, re, sys, urllib.request, warnings, datetime
import numpy as np, pandas as pd
from sklearn.linear_model import PoissonRegressor
from sklearn.isotonic import IsotonicRegression
warnings.filterwarnings('ignore')

NFLV = 'https://github.com/nflverse/nflverse-data/releases/download/'
SDV = 'https://github.com/sportsdataverse/sportsdataverse-data/releases/download/espn_cfb_player_box/'
DP = 'https://raw.githubusercontent.com/dynastyprocess/data/master/files/db_playerids.csv'
POS = ['QB', 'RB', 'WR', 'TE']
REP = {'QB': 13, 'RB': 31, 'WR': 43, 'TE': 13}     # first player below a starting spot, 12 teams
START = {'QB': 12, 'RB': 24, 'WR': 36, 'TE': 12}   # a hit: a starter-level season in his first three
STAR = {'QB': 5, 'RB': 12, 'WR': 12, 'TE': 5}
# A star backs his star-level season with a second starter-level one; without it he is a comet.
NEAR = START
FIRST_CLASS = 2014                                  # classes the model learns from start here
SHOW_FROM = 2017                                    # the ten classes the pages show
# What the model may nudge on, after the market: (position, column). Chosen for football sense
# first and kept only if they held up out of sample; see MODEL NOTES in the output.
ADJ = [('QB', 'f_qb_rush_g'), ('RB', 'b_rec_g'), ('RB', 'car_ypc'), ('WR', 'c_seasons'), ('WR', 'age'), ('TE', 'b_dom'), ('ALL', 'lp')]
CAP = 1.2                                           # a nudge moves a player's value at most 20% either way
ALPHA = 0.1


def fetch(url, cache):
    os.makedirs(cache, exist_ok=True)
    path = os.path.join(cache, re.sub(r'[^A-Za-z0-9._-]', '_', url.split('/download/')[-1] if '/download/' in url else url.split('/')[-1]))
    if not os.path.exists(path) or os.path.getsize(path) < 1000:
        print('fetch', url, file=sys.stderr)
        urllib.request.urlretrieve(url, path)
    return path


# ---- NFL seasons in the league's scoring ---------------------------------------------------------
def nfl_seasons(cache, first=2013):
    frames, y = [], first
    while True:
        try: s = pd.read_csv(fetch(f'{NFLV}stats_player/stats_player_reg_{y}.csv', cache), low_memory=False)
        except Exception:
            if y > datetime.date.today().year - 1: break
            raise
        frames.append(s[s.season_type == 'REG']); y += 1
    S = pd.concat(frames, ignore_index=True)
    num = ['passing_yards', 'passing_tds', 'passing_interceptions', 'rushing_yards', 'rushing_tds', 'receptions', 'receiving_yards', 'receiving_tds',
           'rushing_fumbles_lost', 'receiving_fumbles_lost', 'sack_fumbles_lost', 'passing_2pt_conversions', 'rushing_2pt_conversions', 'receiving_2pt_conversions', 'targets', 'carries', 'attempts', 'passing_epa']
    S[num] = S[num].fillna(0)
    S['pos'] = S.position.replace({'FB': 'RB', 'HB': 'RB'})
    S = S[S.pos.isin(POS)].copy()
    S['pts'] = (S.passing_yards * .04 + S.passing_tds * 6 - S.passing_interceptions * 2 + S.rushing_yards * .1 + S.rushing_tds * 6
                + S.receptions * (1 + 0.5 * (S.pos == 'TE')) + S.receiving_yards * .1 + S.receiving_tds * 6
                - 2 * (S.rushing_fumbles_lost + S.receiving_fumbles_lost + S.sack_fumbles_lost)
                + 2 * (S.passing_2pt_conversions + S.rushing_2pt_conversions + S.receiving_2pt_conversions))
    full = {yr: 17 if yr >= 2021 else 16 for yr in S.season.unique()}
    played = S.groupby('season').games.max().to_dict()
    S['pts_fs'] = S.pts * S.season.map(lambda yr: full[yr] / min(full[yr], played[yr]))      # a season in progress is scaled up
    S['rank'] = S.groupby(['season', 'pos']).pts.rank(ascending=False, method='min')
    rep = S.sort_values('pts_fs', ascending=False).groupby(['season', 'pos']).pts_fs.apply(lambda g: g.iloc[REP[g.name[1]] - 1] if len(g) >= REP[g.name[1]] else 0).rename('rep').reset_index()
    S = S.merge(rep, on=['season', 'pos'])
    S['vorp'] = (S.pts_fs - S.rep).clip(lower=0)
    last = int(S.season.max())
    complete = last if played[last] >= full[last] else last - 1
    return S, last, complete


# ---- college seasons from ESPN box scores ----------------------------------------------------------
def college_seasons(cache, first=2012, last=None):
    fs = []
    for y in range(first, last + 1):
        try: d = pd.read_parquet(fetch(f'{SDV}player_box_{y}.parquet', cache))
        except Exception: continue
        ca = d['completions/passingAttempts'].astype(str).str.split('/', expand=True)
        d['cmp'] = pd.to_numeric(ca[0], errors='coerce'); d['att'] = pd.to_numeric(ca[1], errors='coerce') if ca.shape[1] > 1 else 0
        num = ['passingYards', 'passingTouchdowns', 'interceptions', 'rushingAttempts', 'rushingYards', 'rushingTouchdowns', 'receptions', 'receivingYards', 'receivingTouchdowns', 'cmp', 'att']
        for c in num: d[c] = pd.to_numeric(d[c], errors='coerce').fillna(0)
        d = d[d.category.isin(['passing', 'rushing', 'receiving'])]
        fs.append(d[['season', 'game_id', 'team_id', 'athlete_id', 'athlete_name'] + num])
    d = pd.concat(fs)
    num = ['passingYards', 'passingTouchdowns', 'interceptions', 'rushingAttempts', 'rushingYards', 'rushingTouchdowns', 'receptions', 'receivingYards', 'receivingTouchdowns', 'cmp', 'att']
    pg = d.groupby(['season', 'team_id', 'athlete_id', 'athlete_name', 'game_id'])[num].sum().reset_index()
    K = pg.groupby(['season', 'team_id', 'athlete_id', 'athlete_name']).agg(g=('game_id', 'nunique'), pass_yds=('passingYards', 'sum'), pass_td=('passingTouchdowns', 'sum'), ints=('interceptions', 'sum'), att=('att', 'sum'),
                                                                               car=('rushingAttempts', 'sum'), rush_yds=('rushingYards', 'sum'), rec=('receptions', 'sum'), rec_yds=('receivingYards', 'sum'), rec_td=('receivingTouchdowns', 'sum')).reset_index()
    t = pg.groupby(['season', 'team_id']).agg(t_g=('game_id', 'nunique'), t_pass_yds=('passingYards', 'sum'), t_att=('att', 'sum'), t_rec_td=('receivingTouchdowns', 'sum'), t_rush_yds=('rushingYards', 'sum')).reset_index()
    K = K.merge(t, on=['season', 'team_id'])
    K['athlete_id'] = K.athlete_id.astype(str)
    K['ys'] = K.rec_yds / K.t_pass_yds.clip(lower=1); K['tds'] = K.rec_td / K.t_rec_td.clip(lower=1)
    K['dom'] = (K.ys + K.tds) / 2                                     # share of the team's receiving yards and touchdowns
    K['ypta'] = K.rec_yds / K.t_att.clip(lower=1)
    K['scrim_g'] = (K.rush_yds + K.rec_yds) / K.t_g.clip(lower=1); K['rec_g'] = K.rec / K.t_g.clip(lower=1)
    K['ypa'] = K.pass_yds / K.att.clip(lower=1); K['qb_rush_g'] = K.rush_yds / K.g.clip(lower=1)
    return K.sort_values('g').drop_duplicates(['athlete_id', 'season'], keep='last')     # the team he played most for


def norm(n):
    return re.sub(r'[^a-z]', '', re.sub(r'\b(jr|sr|ii|iii|iv|v)\b\.?', '', str(n).lower()))


# ---- one row per rookie ----------------------------------------------------------------------------
def rookies(cache, S, last):
    P = pd.read_csv(fetch(f'{NFLV}players/players.csv', cache), low_memory=False)
    P = P[P.position.isin(POS + ['FB']) & (P.rookie_season >= FIRST_CLASS)].copy()
    P['pos'] = P.position.replace({'FB': 'RB'})
    byp = {k: g.set_index('season') for k, g in S.groupby('player_id')}
    rows = []
    for p in P.itertuples():
        g = byp.get(p.gsis_id); y0 = int(p.rookie_season); o = {'gsis_id': p.gsis_id}
        best, hit, v3, seen, ranks = 999, 0, 0.0, 0, []
        for k in range(3):
            y = y0 + k
            if y > last: break
            seen += 1
            if g is not None and y in g.index:
                r = g.loc[y]; r = r.iloc[0] if isinstance(r, pd.DataFrame) else r
                v3 += r.vorp; best = min(best, r['rank']); ranks.append(int(r['rank']))
                hit |= r['rank'] <= START[p.pos]
            else: ranks.append(None)
        two = sorted(x for x in ranks if x is not None)[:2]
        peaked = bool(two) and two[0] <= STAR[p.pos]              # one star-level season
        star = peaked and len(two) > 1 and two[1] <= NEAR[p.pos]  # backed by a second starter-level season
        o.update(seen=seen, vorp3=round(v3, 1), best_rank=int(best) if best < 999 else None, hit=int(hit), star=int(star), comet=int(peaked and not star), ranks=ranks)
        rows.append(o)
    D = P[['gsis_id', 'display_name', 'pos', 'rookie_season', 'birth_date', 'height', 'weight', 'college_name', 'draft_round', 'draft_pick', 'draft_team', 'espn_id', 'pfr_id']].merge(pd.DataFrame(rows), on='gsis_id')
    D = D.rename(columns={'display_name': 'name', 'rookie_season': 'cls'})
    D['cls'] = D.cls.astype(int)
    D['udfa'] = D.draft_pick.isna().astype(int); D['pick'] = D.draft_pick.fillna(270)
    bd = pd.to_datetime(D.birth_date, errors='coerce')
    D['age'] = ((pd.to_datetime(D.cls.astype(str) + '-09-01') - bd).dt.days / 365.25).round(2)
    C = pd.read_csv(fetch(f'{NFLV}combine/combine.csv', cache)); C = C[C.pfr_id.notna()].drop_duplicates('pfr_id')
    D = D.merge(C[['pfr_id', 'forty', 'vertical', 'broad_jump']], on='pfr_id', how='left')
    # college: by ESPN id, else by name among players whose college career ended just before
    K = college_seasons(cache, last=last)
    kb = {k: g.sort_values('season') for k, g in K.groupby('athlete_id')}
    K['nn'] = K.athlete_name.map(norm)
    lastc = K.groupby('athlete_id').agg(nn=('nn', 'first'), last=('season', 'max'), prod=('rec_yds', 'sum'), p2=('rush_yds', 'sum'), p3=('pass_yds', 'sum')).reset_index()
    lastc['prod'] = lastc[['prod', 'p2', 'p3']].sum(axis=1)
    byname = {k: g for k, g in lastc.groupby('nn')}
    D['espn_id'] = D.espn_id.apply(lambda x: str(int(x)) if pd.notna(x) else None)
    def find(p):
        if p.espn_id in kb: return p.espn_id
        c = byname.get(norm(p['name']))
        if c is None: return None
        c = c[(c['last'] >= p.cls - 2) & (c['last'] <= p.cls - 1)]
        return c.sort_values('prod').athlete_id.iloc[-1] if len(c) else None
    D['espn_id'] = D.apply(find, axis=1)
    cr = []
    for i, p in D.iterrows():
        g = kb.get(p.espn_id); o = {}
        if g is not None:
            g = g[g.season < p.cls]
            if len(g):
                real = g[(g.g >= 6) | (g.rec_yds >= 300) | (g.rush_yds >= 300) | (g.att >= 100)]
                f = g.iloc[-1]
                o = dict(c_seasons=len(real), f_qb_rush_g=f.qb_rush_g, b_dom=g.dom.max(), b_ypta=g.ypta.max(), b_scrim_g=g.scrim_g.max(), b_rec_g=g.rec_g.max(),
                         b_ypa=g[g.att >= 100].ypa.max() if (g.att >= 100).any() else np.nan, car_ypc=g.rush_yds.sum() / max(1, g.car.sum()))
                thr = {'WR': 0.20, 'TE': 0.15}.get(p.pos)
                if thr and pd.notna(bd[i]):
                    br = g[g.dom >= thr]
                    o['breakout_age'] = round((pd.Timestamp(f'{int(br.iloc[0].season)}-09-01') - bd[i]).days / 365.25, 2) if len(br) else np.nan
        cr.append(o)
    D = pd.concat([D.reset_index(drop=True), pd.DataFrame(cr)], axis=1)
    D['lp'] = np.log(D.pick.clip(upper=262))
    return D


# ---- Sleeper rookie drafts → average draft position ---------------------------------------------
def sleeper_adp(folder, rounds=4, teams=12, min_rookies=0.75):
    dr = [json.loads(l) for l in open(os.path.join(folder, 'drafts.jsonl')) if l.strip()]
    pl = json.load(open(os.path.join(folder, 'players.json')))
    keep = []
    for d in dr:
        if d['r'] < rounds or d['n'] != teams or len(d['p']) < rounds * teams: continue
        first = d['p'][:rounds * teams]
        if sum(1 for i in first if i in pl and pl[i][2] == d['s']) / len(first) >= min_rookies: keep.append(d)
    out = {}
    for sf in (0, 1):
        rows = []
        for s in sorted({d['s'] for d in keep}):
            ds = [d for d in keep if d['s'] == s and d['sf'] == sf]
            if len(ds) < 5: continue
            at = {}
            for d in ds:
                for k, i in enumerate(d['p'][:rounds * teams]): at.setdefault(i, []).append(k + 1)
            n = len(ds)
            for i, v in at.items():
                if i in pl and pl[i][2] == s and pl[i][1] in POS:
                    rows.append(dict(cls=s, sleeper_id=str(i), sname=pl[i][0], spos=pl[i][1], adp=round(float(np.mean(v)), 1), exp_pick=(sum(v) + (rounds * teams + 2) * (n - len(v))) / n,
                                     lo=min(v), hi=max(v), pct=round(len(v) / n, 2), drafts=n))
        out[sf] = pd.DataFrame(rows)
    return out, len(keep)


# ---- the model ---------------------------------------------------------------------------------------
def design(tr, te):
    def z(d, pos, c):
        r = tr[tr.pos == pos] if pos != 'ALL' else tr
        lo, hi = r[c].quantile(.05), r[c].quantile(.95); med = r[c].median()
        ref = r[c].clip(lo, hi).fillna(med); s = ref.std() or 1
        v = (d[c].clip(lo, hi).fillna(med) - ref.mean()) / s
        return v.where(d.pos == pos, 0) if pos != 'ALL' else v
    X = lambda d: pd.DataFrame({**{f'{p}:{c}': z(d, p, c) for p, c in ADJ}, **{'is' + p: (d.pos == p) * 1.0 for p in POS[1:]}}, index=d.index)
    return X(tr), X(te)


def fit_predict(tr, te):
    """Value = what the market's slot has been worth, times a capped nudge from a few traits."""
    iso = IsotonicRegression(increasing=False, out_of_bounds='clip').fit(np.log(tr.ark), tr.vorp3)
    mc = lambda d: np.clip(iso.predict(np.log(d.ark)), 0.5, None)
    Xtr, Xte = design(tr, te); b = mc(tr)
    m = PoissonRegressor(alpha=ALPHA, max_iter=5000).fit(Xtr, tr.vorp3 / b, sample_weight=b)
    mult = np.clip(m.predict(Xte) / np.exp(m.intercept_), 1 / CAP, CAP)
    return mc(te) * mult, mult, dict(zip(Xtr.columns, np.exp(m.coef_).round(3))), mc(te)


def draft(g, slot, key, rounds=4, teams=12, wait=2):
    """A linear draft: the other eleven take the best ADP left; we take the best `key` left,
    passing on a player the market won't reach before our next pick."""
    pool = g.sort_values('ark'); taken = set(); ours = []
    for pk in range(1, rounds * teams + 1):
        av = pool[~pool.index.isin(taken)]
        if (pk - 1) % teams + 1 == slot:
            cand = av.sort_values(key, ascending=False); choice = cand.index[0]
            if key != 'negark':
                for i in cand.index[:6]:
                    if (av.ark <= av.loc[i, 'ark']).sum() <= (teams - 1) + wait or pk + teams > rounds * teams: choice = i; break
            taken.add(choice); ours.append(choice)
        else: taken.add(av.index[0])
    return ours


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--drafts', default='drafts'); ap.add_argument('--out', default='drafts'); ap.add_argument('--cache', default='.cache')
    a = ap.parse_args()
    S, last, complete = nfl_seasons(a.cache)
    D = rookies(a.cache, S, last)
    ids = pd.read_csv(fetch(DP, a.cache), low_memory=False)[['sleeper_id', 'gsis_id']].dropna()
    ids['sleeper_id'] = ids.sleeper_id.astype(int).astype(str)
    adp, n_drafts = sleeper_adp(a.drafts)
    A = adp[0].merge(ids, on='sleeper_id', how='left')
    M = D.merge(A[['gsis_id', 'sleeper_id', 'adp', 'exp_pick', 'lo', 'hi', 'pct', 'drafts']].dropna(subset=['gsis_id']), on='gsis_id', how='left')
    M = M[(M.udfa == 0) | (M.vorp3 > 0) | M.adp.notna()].copy()
    real = sorted(A.cls.unique())                       # classes with real Sleeper drafts
    # Classes Sleeper doesn't reach: estimate the market from position and NFL pick, learned from the real years.
    X = M[M.cls.isin(real) & (M.pick <= 262)].assign(e=lambda d: d.exp_pick.fillna(50))
    M['e'] = M.exp_pick
    for pos in POS:
        iso = IsotonicRegression(out_of_bounds='clip').fit(X[X.pos == pos].pick, X[X.pos == pos].e)
        m = ~M.cls.isin(real) & (M.pos == pos) & (M.pick <= 262); M.loc[m, 'e'] = iso.predict(M[m].pick)
    M['src'] = np.where(M.cls.isin(real), 'sleeper', 'est')
    M['e'] = M.e.fillna(60); M['ark'] = M.groupby('cls').e.rank(method='first'); M['negark'] = -M.ark
    train_max = complete - 2                           # newest class with three finished seasons
    M['val'] = np.nan; M['mult'] = np.nan; M['mkt'] = np.nan
    for c in sorted(M.cls.unique()):
        tr = M[(M.cls != c) & (M.cls <= train_max)]; te = M[M.cls == c]
        p, mu, _, mk = fit_predict(tr, te); M.loc[te.index, ['val', 'mult', 'mkt']] = np.c_[p, mu, mk]
    _, _, coefs, _ = fit_predict(M[M.cls <= train_max], M[M.cls <= train_max])
    M['mr'] = M.groupby('cls').val.rank(ascending=False, method='first')
    # ---- back-test: every slot of every class, our four picks against following ADP
    bt = []
    for c in [c for c in sorted(M.cls.unique()) if c >= SHOW_FROM and c <= complete]:
        g = M[M.cls == c]
        for slot in range(1, 13):
            o = draft(g, slot, 'val'); b = draft(g, slot, 'negark')
            bt.append(dict(cls=c, slot=slot, v=g.loc[o].vorp3.sum(), b=g.loc[b].vorp3.sum(), h=g.loc[o].hit.sum(), bh=g.loc[b].hit.sum()))
    bt = pd.DataFrame(bt); byc = bt.groupby('cls').agg(v=('v', 'mean'), b=('b', 'mean'), h=('h', 'mean'), bh=('bh', 'mean'))
    rng = np.random.default_rng(7); bs = []
    for _ in range(4000):
        s = byc.sample(len(byc), replace=True, random_state=int(rng.integers(1e9))); bs.append(s.v.sum() / s.b.sum() - 1)
    rl = byc[byc.index.isin(real)]
    backtest = dict(classes=[dict(cls=int(c), model=round(r.v, 1), adp=round(r.b, 1), hits=round(r.h, 2), adpHits=round(r.bh, 2), src='sleeper' if c in real else 'est') for c, r in byc.iterrows()],
                    edge=round(byc.v.sum() / byc.b.sum() - 1, 3), lo=round(float(np.percentile(bs, 10)), 3), hi=round(float(np.percentile(bs, 90)), 3), won=int((byc.v > byc.b).sum()), of=len(byc),
                    realEdge=round(rl.v.sum() / rl.b.sum() - 1, 3) if len(rl) else None, realYears=[int(c) for c in rl.index], hits=round(byc.h.mean(), 2), adpHits=round(byc.bh.mean(), 2),
                    bySlot=[dict(slot=int(s), model=round(r.v, 1), adp=round(r.b, 1)) for s, r in bt.groupby('slot').agg(v=('v', 'mean'), b=('b', 'mean')).iterrows()])
    # ---- base rates and patterns, classes with three finished seasons
    T = D[(D.cls >= FIRST_CLASS) & (D.cls <= train_max)].copy()
    T['tier'] = pd.cut(T.pick, [0, 10, 32, 64, 105, 180, 262, 400], labels=['Top 10', 'Picks 11-32', 'Round 2', 'Round 3', 'Rounds 4-5', 'Rounds 6-7', 'Undrafted'])
    def table(x, by):
        return [dict(label=str(k), n=int(len(g)), hit=round(g.hit.mean(), 3), star=round(g.star.mean(), 3), comet=round(g.comet.mean(), 3), value=round(g.vorp3.mean(), 1)) for k, g in x.groupby(by, observed=True) if len(g)]
    base = {pos: table(T[T.pos == pos], 'tier') for pos in POS}
    D12 = ['Top 10', 'Picks 11-32', 'Round 2', 'Round 3']
    def pat(pos, col, bins, labels, tiers, title, note):
        x = T[(T.pos == pos) & T.tier.isin(tiers)].copy(); x['b'] = pd.cut(x[col], bins, labels=labels)
        return dict(pos=pos, title=title, note=note, scope=', '.join(tiers) if len(tiers) < 4 else 'NFL rounds 1-3', rows=table(x.dropna(subset=['b']), 'b'))
    patterns = [
        pat('QB', 'f_qb_rush_g', [-99, 10, 25, 300], ['Under 10 rush yds a game', '10 to 25', '25 or more'], ['Top 10', 'Picks 11-32', 'Round 2'], 'Quarterbacks who ran in college', 'Rushing yards a game in the final college season. The strongest single signal in the study after draft position.'),
        pat('RB', 'b_rec_g', [-1, 1.5, 2.5, 20], ['Under 1.5 catches a game', '1.5 to 2.5', '2.5 or more'], D12, 'Backs who caught passes in college', 'Best college season, receptions per team game. In PPR the pass-catchers carry more of their value into the NFL.'),
        pat('RB', 'weight', [0, 205, 220, 300], ['Under 205 lb', '205 to 220', '220 or more'], D12, 'Running back size', 'Listed weight. Bigger backs taken early hit a little more often; it is not a strong signal.'),
        pat('WR', 'age', [0, 21.5, 22.5, 30], ['Under 21.5', '21.5 to 22.5', '22.5 or older'], ['Top 10', 'Picks 11-32'], 'First-round receivers by age', 'Age on September 1 of the rookie season. Young first-rounders are the safest bet in the draft.'),
        pat('WR', 'c_seasons', [-1, 2, 3, 9], ['2 college seasons or fewer', '3', '4 or more'], D12, 'Receivers who left school early', 'Seasons actually played in college. Early declares beat the four-year players taken in the same range.'),
        pat('WR', 'forty', [0, 4.40, 4.50, 6], ['Under 4.40', '4.40 to 4.50', '4.50 or slower'], D12, 'Receiver 40 times', 'Speed is already paid for: at the same draft position, the fastest receivers have done worse, not better.'),
        pat('TE', 'b_dom', [-1, .15, .25, 2], ['Under 15% of the offence', '15% to 25%', '25% or more'], D12, 'Tight ends who carried their college passing game', "Best season's share of the team's receiving yards and touchdowns."),
    ]
    # ---- the players the pages show
    keep = M[(M.cls >= SHOW_FROM) & ((M.ark <= 60) | (M.vorp3 > 0) | (M.mr <= 48))].sort_values(['cls', 'ark'])
    n = lambda v, d=1: None if pd.isna(v) else round(float(v), d)
    players = [dict(c=int(r.cls), n=r['name'], p=r.pos, id=None if pd.isna(r.sleeper_id) else r.sleeper_id, nfl=None if r.udfa else int(r.pick), tm=None if pd.isna(r.draft_team) else r.draft_team,
                    adp=n(r.adp), rk=int(r.ark), lo=n(r.lo, 0), hi=n(r.hi, 0), pct=n(r.pct, 2), src=r.src, v=n(r.vorp3), br=None if pd.isna(r.best_rank) else int(r.best_rank), ranks=r.ranks,
                    hit=int(r.hit), star=int(r.star), comet=int(r.comet), seen=int(r.seen), val=n(r.val), mkt=n(r.mkt), mult=n(r['mult'], 2), mr=int(r.mr),
                    age=n(r.age), wt=n(r.weight, 0), ht=n(r.height, 0), forty=n(r.forty, 2), cs=n(r.c_seasons, 0), dom=n(r.b_dom, 3), recg=n(r.b_rec_g, 1), ypc=n(r.car_ypc, 1), qbr=n(r.f_qb_rush_g, 1)) for _, r in keep.iterrows()]
    out = dict(at=datetime.datetime.utcnow().isoformat(timespec='seconds') + 'Z', format='12 teams, 4 rounds, one quarterback', scoring='PPR, TE +0.5 a catch, 6-point passing TDs',
               seasonThrough=last, complete=complete, trainMax=train_max, classes=[int(c) for c in sorted(keep.cls.unique())], realAdp=[int(c) for c in real],
               drafts={str(int(c)): int(A[A.cls == c].drafts.max()) for c in real}, draftsKept=n_drafts,
               start=START, star=STAR, near=NEAR, base=base, patterns=patterns, backtest=backtest,
               model=dict(cap=CAP, nudges=[dict(pos=k.split(':')[0], key=k.split(':')[1], perSd=float(v)) for k, v in coefs.items() if ':' in k], tilt={k[2:]: float(v) for k, v in coefs.items() if k.startswith('is')}),
               players=players)
    os.makedirs(a.out, exist_ok=True)
    json.dump(out, open(os.path.join(a.out, 'draft-lab.json'), 'w'), separators=(',', ':'))
    print(f"{len(players)} players, classes {out['classes'][0]}-{out['classes'][-1]}, Sleeper ADP for {real}, model edge {backtest['edge']:+.1%} (80% range {backtest['lo']:+.0%} to {backtest['hi']:+.0%}), real-ADP years {backtest['realEdge']:+.1%}")
    print(json.dumps(out['model']))


if __name__ == '__main__':
    main()
