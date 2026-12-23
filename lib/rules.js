// Casey's Dynasty League rules, in the dashboard's own words.
//
// A plain-language digest of the league constitution (the Google Doc at RULES.source), kept
// here so the dashboard can show the rules beside the pages they govern and follow the ones it
// can act on (rookie draft order). The constitution is the authority: when the two disagree,
// the document wins and this file is the thing to fix. Money details that name people (who has
// paid, where to send dues) are left out on purpose: this repo is public.

export const RULES = {
  title: "Casey's Dynasty League constitution",
  edition: '2025',
  source: 'https://docs.google.com/document/d/11fTXerKp4aFYML3W-jJQIKKQVQFrCN1xUKXESABIuaQ/mobilebasic',
  // How the rookie draft is ordered: 'maxpf' in the model (lib/intel.js).
  draftOrder: 'maxpf',
  quick: [
    ['Teams', '12'],
    ['Lineup', '1 QB, 2 RB, 3 WR, 1 TE, 1 flex (no QB), 1 DEF. No kickers'],
    ['Scoring', 'Full PPR; tight ends get 1.5 a catch'],
    ['Roster', '25 players: 9 starters, 16 bench, plus 2 IR spots'],
    ['Rookie draft', 'Picks 1 through 12; 24 hours a pick'],
    ['Dues', '$100 a season'],
    ['Payouts', 'Champion $600, runner-up $400, third $100, most points $100'],
    ['FAAB', '$150 a year; up to $50 carries over; can be traded'],
  ],
  sections: [
    { id: 'draft', title: 'Rookie draft', page: '#draft', pageLabel: 'Rookie draft', rules: [
      ['Picks 1 to 6', 'Set by best possible points for (Sleeper calls it max PF), not by win-loss record. The constitution does not say which end picks first or name the six teams; in practice it is the six teams that miss the playoffs, lowest max PF first, which is how the 2026 order was set.'],
      ['Picks 7 to 12', 'The playoff teams: 12th the champion, 11th the runner-up, 10th the consolation bracket winner, 9th the consolation bracket loser, 8th the next consolation winner, 7th the next consolation loser.'],
      ['Format', 'Picks run 1 through 12, with a 24-hour clock per pick that does not count overnight hours.'],
      ['Timing', 'Set by league vote; the suggestion is after the NFL draft and before training camps.'],
    ] },
    { id: 'trades', title: 'Trades and picks', page: '#trades', pageLabel: 'Trades', rules: [
      ['Vetoes', 'Trades go through automatically unless they are plainly collusive. Three-team trades are fine.'],
      ['No trade-back loops', 'Trading a player away and getting him back (the example given is a week later) is not allowed.'],
      ['Paid picks only', 'You can trade only picks you have paid for. Dues are collected right after the championship.'],
      ['One future class at a time', 'Next year\'s picks unlock at that year\'s rookie draft, or sooner if every team has paid. Picks from two future classes cannot be in play at once.'],
      ['Offseason', 'Each year the league votes on whether trading stays open after the championship or freezes until after the Super Bowl. There is a window to trade for FAAB before it resets.'],
    ] },
    { id: 'waivers', title: 'Waivers and FAAB', page: '#waivers', pageLabel: 'Waivers', rules: [
      ['Budget', '$150 at the start. Each new season adds $100 to whatever you carried over, and at most $50 carries over.'],
      ['When', 'Waivers run on Tuesday nights. The first run after the cut date is on a Wednesday.'],
    ] },
    { id: 'rosters', title: 'Rosters and lineups', page: '#form', pageLabel: 'Roster form', rules: [
      ['Cut-down', 'Rosters must be back to 25 before the season. The constitution gives this two ways (the Friday before the NFL opener, and the night of the last preseason game), so ask the commissioner which holds.'],
      ['IR', 'Two spots, managed by each team. After the rookie draft, IR-eligible players may sit there; anyone else must be off IR by the cut date, and a player hurt last year cannot be kept there.'],
      ['Full lineups', 'Leaving a lineup incomplete or starting injured players: a warning, then a $25 fine (paid into the loser\'s bracket pool), then the loss of your two lowest picks, then removal. Emergencies are fine; repeated neglect is not.'],
      ['Offseason', 'No full roster is required in the offseason.'],
    ] },
    { id: 'league', title: 'How the league runs', page: '', pageLabel: '', rules: [
      ['Rule changes', 'Need 8 of 12 votes, in the offseason. A change to positions, such as superflex, takes effect three seasons after the vote, so teams get three years\' notice.'],
      ['Orphaned teams', 'A new manager gets the team free for a year. For a particularly bad team, the constitution recommends everyone chip in so the new manager gets two free rebuilding years.'],
      ['Starting over', 'A proposed ten-year clock: a redraft vote in year ten and every five years after. Adopting the clock takes 8 of 12 votes.'],
      ['The year in order', 'Championship and payouts, waivers and rosters lock, dues, trading reopens, FAAB trade window, rookie draft, cut date, waivers reopen, week one, trade deadline, playoffs.'],
    ] },
  ],
  // Things the constitution does not say, which the dashboard takes from Sleeper's league settings.
  unstated: ['How many teams make the playoffs, and whether the bracket is re-seeded', 'How many rounds the rookie draft has, and whether the order repeats every round', 'The date of the trade deadline'],
};
