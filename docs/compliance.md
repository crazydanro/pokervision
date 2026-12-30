# PokerStars policy and compliance

Checked on 30 December 2026 against the PokerStars [Third Party Tools and Services Policy: Reference Guide](https://cms.rationalcdn.com/v3/assets/blteecf9626d9a38b03/blt02c85850f029e8fb/tpt-reference-guide.pdf), last updated 21 September 2026. Check it again before adding features that touch PokerStars. This is a reading of the policy, not an approval by PokerStars.

## What the policy says, and what PokerVision does

| Policy | PokerVision |
|---|---|
| Tools that analyse specific hand histories are prohibited while the client is open. | All hand views, replays, sessions and statistics are locked while a PokerStars process exists. The main process refuses the requests, so this does not depend on the interface. |
| The rule is based on client usage, whether or not the account is actively playing. | The check looks for the program, not for a table. |
| Tracking data may only contain hands the user personally took part in. | A hand is stored only when it has a "Dealt to" line for the user. Other hands are counted as skipped and their text is not kept. |
| Observing games to build a database of hands is prohibited at all times. | Observed hands are never stored. |
| Bots, real-time advice and sharing of hole cards are prohibited at all times. | None exist. The app cannot reach the network. |

## Left out on purpose

- **Heads-up display.** Some displays are permitted, but the brief rules out anything during play.
- **Importing observed hands.** The policy lets trackers import a limited number per session. The brief allows only hands the user played.
- **Opponent statistics.** Other players appear in the hands you played with them, because that is what the file contains. They are never aggregated, profiled or listed.
- **Equity, ICM and solver calculations.** Not in the brief. They would need the same lock.
- **Reading files during play.** Files are queued by name, size and date only. Their contents are read after PokerStars closes.

## How PokerStars is detected

`tasklist` lists process names every three seconds. Any name starting with `PokerStars` counts, which covers the regional clients and the updater. PokerStars itself is never opened, inspected or changed.

- After PokerStars was seen, two clear checks in a row are needed before it counts as closed.
- If the check fails, the app stays locked.
- The check is repeated before each file and after every 100 hands. If PokerStars opens during an import, the file goes back to the queue.
- There can be a delay of about three seconds between PokerStars starting and the lock.

## Cards of other players

Cards are stored only when PokerStars wrote them in the user's own file: shown at showdown, shown voluntarily, or listed as mucked in the hand summary. The source is stored with the cards. Everything else is "Not revealed" and is never inferred.
