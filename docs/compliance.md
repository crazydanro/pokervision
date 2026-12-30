# PokerStars policy and compliance

Checked on 30 December 2026 against the PokerStars [Third Party Tools and Services Policy: Reference Guide](https://cms.rationalcdn.com/v3/assets/blteecf9626d9a38b03/blt02c85850f029e8fb/tpt-reference-guide.pdf), last updated 21 September 2026. Check it again before adding features that touch PokerStars. This is a reading of the policy, not an approval by PokerStars.

## What the policy says, and what PokerVision does

| Policy | PokerVision |
|---|---|
| Tools that analyse specific hand histories are prohibited while the client is open. | PokerVision closes itself when a PokerStars process appears, and does not start while one exists. |
| Players are warned for using a tool with prohibited features, "irrespective of whether that functionality is disabled". | Locking the features is not enough, so the whole app closes. **Close PokerVision before opening PokerStars** to avoid even a short overlap. |
| The rule is based on client usage, whether or not the account is actively playing. | The check looks for the program, not for a table. |
| Tracking data may only contain hands the user personally took part in. | A hand is stored only when it has a "Dealt to" line for the user. Other hands are counted as skipped and their text is not kept. |
| Observing games to build a database of hands is prohibited at all times. | Observed hands are never stored. |
| Bots, real-time advice and sharing of hole cards are prohibited at all times. | None exist. The app cannot reach the network. |

## Left out on purpose

- **Heads-up display.** Some displays are permitted, but the brief rules out anything during play.
- **Importing observed hands.** The policy lets trackers import a limited number per session. The brief allows only hands the user played.
- **Opponent statistics.** Other players appear in the hands you played with them, because that is what the file contains. They are never aggregated, profiled or listed.
- **Equity, ICM and solver calculations.** Not in the brief. They may only be used while PokerStars is closed.
- **Waiting in the background during play.** The brief describes monitoring the folder while PokerStars runs. The policy rules that out for a tool with analysis features. Files saved while PokerVision was closed are found when it starts.

## How PokerStars is detected

`tasklist` lists process names every three seconds. Any name starting with `PokerStars` counts, which covers the regional clients and the updater. PokerStars itself is never opened, inspected or changed.

- After PokerStars was seen, two clear checks in a row are needed before it counts as closed.
- If the check fails, hands and statistics stay locked and nothing is imported.
- The check is repeated before each file and after every 100 hands. If PokerStars opens during an import, the file goes back to the queue and is finished at the next start.
- PokerVision can stay open for a few seconds after PokerStars starts. From the moment it is noticed, the main process refuses every request for hand data.

## Cards of other players

Cards are stored only when PokerStars wrote them in the user's own file: shown at showdown, shown voluntarily, or listed as mucked in the hand summary. The source is stored with the cards. Everything else is "Not revealed" and is never inferred.
