# Supported hand history formats

The parser is in `packages/hand-history-parser`. It is written against the publicly documented format. The fixtures in `tests/fixtures` are synthetic hands in that format, because no real files were available. **Real files should be tried before relying on the results**, and any line the parser does not know is reported on the hand itself.

## Files

- UTF-8 with or without a byte order mark, or UTF-16 LE. Windows or Unix line endings.
- English hand histories only. PokerStars has a language setting for hand histories.
- Any number of hands, tables, stakes and formats per file.
- Tournament summary files, for the user's own finish and prize.

## Headers

| Variation | Example |
|---|---|
| Cash | `PokerStars Hand #1:  Hold'em No Limit ($0.05/$0.10 USD) - 2026/11/10 20:00:00 ET` |
| Zoom | `PokerStars Zoom Hand #1: ...` |
| Home game | `PokerStars Home Game Hand #1: {Club} ...` |
| Older files | `PokerStars Game #1: ...` |
| Cash with ante | `($0.50/$1 - Ante $0.20 USD)` |
| Play money | `Hold'em No Limit (50/100)`, or a table marked `(Play Money)` |
| Tournament | `Tournament #2, $10+$1 USD Hold'em No Limit - Level I (10/20)` |
| Knockout | `$2.50+$2.50+$0.50 USD` is buy-in, bounty and fee |
| Freeroll | `Tournament #2, Freeroll Hold'em ...` |
| Shoot-out | `Match Round II, Level VI` |
| Two time zones | `2026/10/25 2:30:00 CET [2026/10/24 20:30:00 ET]` |

No limit, pot limit and fixed limit are supported. Omaha, 6+ Hold'em and other games are skipped and counted.

## Times

ET is converted to UTC with the daylight saving rules for New York. The original text is kept too. In the hour that repeats when daylight saving ends, the second time zone settles the time if there is one. Otherwise the earlier time is used and the hand is marked. An unknown time zone is an error.

## Amounts

Amounts are whole numbers of cents, or chips for tournaments and play money. For every hand the parser checks that:

- contributions minus returned bets equal the stated total pot, and
- pots awarded plus rake equal the stated total pot.

If they do not match, the hand is stored but its results are "Unknown", and it is left out of totals.

## Special cases

- **Dead blinds.** `posts small & big blinds` counts the big blind as live and the rest as dead.
- **Run it twice.** Both boards are kept. The hand is marked.
- **All-in Cash Out.** The cash-out amount replaces the pot award. This is based on the documented wording and has not been checked against a real file, so the hand is marked.
- **Positions.** Heads-up, the button is BTN. With a dead button nobody is BTN.
- **Sitting out.** A seated player who neither posts nor acts was not dealt in. Tournament players who sit out are still dealt in.
- **Tournament names.** PokerStars does not write them to hand histories, so the tournament number is shown.

## Errors

A malformed record never stops a file. It is stored with its code, message, line and original text, and shown on the Imports page. It is removed when the same hand is later read successfully.

| Code | Meaning |
|---|---|
| `INVALID_HEADER` | The first line or the blinds cannot be read |
| `INVALID_TIMESTAMP` | Unreadable time, or unknown time zone |
| `INVALID_TABLE` | The table line is missing or unreadable |
| `NO_SEATS` | No players, or the user has no seat |
| `INVALID_CARD` | A card that does not exist, or the wrong number of cards |
| `INCOMPLETE_HAND` | The hand is cut off |
| `MISSING_TOTAL_POT` | The summary has no total pot |
| `UNRECOGNIZED_TEXT` | Text that is not a PokerStars hand |
| `INTERNAL_ERROR` | A defect in the parser |
