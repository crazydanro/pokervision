# PokerVision

A Windows desktop app for reviewing your own PokerStars Texas Hold'em hands after you play. It imports the hand histories PokerStars saves on your computer, groups them into sessions, replays them and analyses your results. It works offline, and all data stays on your computer.

PokerVision is not affiliated with or endorsed by PokerStars.

## What it does

- Imports cash game and tournament hands, only while PokerStars is closed.
- Groups hands into playing sessions, with manual split, merge, rename and boundary edits.
- Tracks tournaments across files and tables, with finishes, prizes and bounties where the files state them.
- Replays any hand step by step.
- Shows your results and playing statistics by position and stakes.
- Backs up and restores its database.

**Do not have PokerVision open together with PokerStars.** PokerVision closes itself when PokerStars opens and does not start while it runs. See [docs/compliance.md](docs/compliance.md) for why.

## Install

Every push to `main` builds an installer. Open the latest run under **Actions**, download **PokerVision-installer** and run it. The installer is not code signed, so Windows SmartScreen shows a warning the first time.

Then:

1. In PokerStars, open Settings, Playing History, Hand History, and turn on Save My Hand History.
2. In PokerVision, open Settings and choose that folder, or use Find automatically.
3. Close PokerVision before you play. Start it again after you close PokerStars. Everything saved in between is imported.

## Develop

Requires Node.js 22.12 or later and pnpm 10.

```sh
pnpm install
pnpm dev           # run the app with live reload
pnpm test          # unit and integration tests
pnpm typecheck
pnpm build && pnpm test:e2e   # drive the built app
pnpm package:win   # build the installer (on Windows)
pnpm db:generate   # create a migration after editing the schema
```

## Documentation

- [Architecture](docs/architecture.md)
- [Supported hand history formats](docs/hand-history-format.md)
- [Database](docs/database.md)
- [PokerStars policy and compliance](docs/compliance.md)
