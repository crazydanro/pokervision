# Database

One SQLite file, `pokervision.sqlite`, in `%APPDATA%\PokerVision`. The schema is `packages/database/src/schema.ts`, and migrations are generated from it with `pnpm db:generate`.

Times are UTC epoch milliseconds. Amounts are integers in cents, or chips where the currency is null.

## Tables

| Table | Holds |
|---|---|
| `hands` | One row per hand, unique by PokerStars hand number, with the user's result and decisions |
| `hand_raw` | The original text of each hand |
| `hand_players`, `hand_actions`, `hand_pots` | The normalized hand |
| `players` | Names, so that hands can refer to them |
| `cash_games` | Distinct stakes: currency, betting type and blinds |
| `tournaments` | The tournament as PokerStars identifies it |
| `tournament_participations` | The user's entries, finish and result in a tournament |
| `tournament_events` | The user's finishes, bounties, rebuys and add-ons, as stated in hands |
| `playing_sessions` | A continuous period of play |
| `session_hands` | Which session each hand is in |
| `cash_table_sessions` | Time at one cash table within a playing session |
| `session_corrections` | The user's manual session edits |
| `import_files` | Files seen, with size, date and SHA-256 |
| `import_jobs` | The processing queue and its history |
| `import_errors` | Records that could not be read |
| `application_settings` | Settings |

## Decisions

**Three separate session ideas.** A playing session, time at a cash table, and participation in a tournament are different tables. A tournament can span several playing sessions, so its result counts in the session that holds its last hand, and only once.

**Sessions are derived.** They are rebuilt from hand times, the inactivity threshold and `session_corrections`. The result does not depend on import order, and changing the threshold never loses a manual edit. A rebuilt session keeps the identity, and so the name, of the old session it shares most hands with.

**Derived data can be rebuilt; original text cannot.** The replayer reads `hand_raw`, so parser improvements reach old hands. The stored text is never changed.

**Tournaments are never assumed finished.** Status changes only when a hand or a summary states the finish. An elimination followed by more hands counts as a re-entry.

**Currencies are never added together.** There are no exchange rates.

## Safety

- Hands are written in batches of 100, one transaction each. After a crash, the file is imported again and stored hands are recognised by number.
- The database is checked when it opens. If it is damaged, the app offers the latest backup.
- An automatic backup is taken at most once a day, and before every migration. The five latest daily ones are kept in `backups`.
- A restore is checked first, and the replaced database is kept in `backups`.
