# Stadium night game theme

A second look for the dashboard: dark turf under floodlights, chalk yard lines, amber
scoreboard bulbs. Switched on with the theme button in the top bar (`data-theme="stadium"`
on `<html>`, saved as `cdd-theme`). All rules are in `stadium.css`, scoped to that attribute.

## Fonts

- `fonts/barlow-condensed-*.woff2`: Barlow Condensed (SIL Open Font License), headings and labels.
- `fonts/DSEG7ClassicMini-Bold.woff2`: DSEG7 (SIL Open Font License), the Game day score.

## Artwork

Each picture is optional: its slot falls back to a painted turf gradient. Wide strips are
cropped to a short band (`background-size: cover`); each strip's `background-position` in
`stadium.css` picks the band, so set it when a picture changes. The subject sits on the side
away from the title.

| File | Shape | Used for | Subject side |
|---|---|---|---|
| `bg.jpg` | 16:9 | page frame behind everything (edges only) | both edges |
| `side.jpg` | 9:16 | foot of the sidebar | bottom half |
| `hero.jpg` | 16:9 | Overview banner | left |
| `b1.jpg` | 21:9 | Trades, Rising players | left |
| `b2.jpg` | 21:9 | Trade summary, Demand | left |
| `b3.jpg` | 21:9 | Team ledger, Managers | left |
| `b4.jpg` | 21:9 | Value over time | left |
| `b5.jpg` | 21:9 | Start / Sit, Pickup movers, Market | left |
| `trophy.jpg` | 21:9 | Season table | left |
| `qb.jpg`, `winners.jpg` | 21:9 | spare strips (`pa-qb`, `pa-winners`) | left |
| `board.jpg` | 21:9 | Rookie draft, Picks | right |
| `duds.jpg` | 21:9 | Waivers, My trade block | right |
| `grades.jpg` | 21:9 | Positional ranks, Sleeper-wide | right |
| `tunnel.jpg` | 21:9 | Playoff bracket | left |
| `scout.jpg` | 21:9 | Draft lab | left |
| `ref-td.jpg`, `ref-flag.jpg` | 1:1 | referee character, not yet placed | centre |

House style for new pictures: bold hand-painted comic-book illustration, visible brush strokes
and ink outlines, deep emerald and near-black green, white chalk lines, warm white-gold
floodlights. Fictional players in plain uniforms: no real teams, logos, people or lettering.

## Exported PNGs

`dossier/poster.js` draws every export in the look the dashboard is in (`LOOKS.stadium`): the
same pictures (`hero`, `bg`, `b1`-`b5` for the header, `duds` for the footer), a scoreboard
panel for the title, yard lines on the field. Cards exported as images carry this theme's
rules and fonts too (`lib/pageshot.js`).
