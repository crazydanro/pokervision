# Architecture

```
apps/desktop          Electron main process, preload, React interface
packages/
  shared              Types, settings, query schemas, formatting
  hand-history-parser Text to structured hands. No I/O
  poker-engine        Hand ranking and replay states. No I/O
  session-manager     Grouping rules. No I/O
  statistics          The user's decisions and rates. No I/O
  database            Schema, migrations, queries, backups
  import-pipeline     Folder watching, process check, queue
```

Dependencies point one way: `shared` ← parser, engine, session manager, statistics ← `database` ← `import-pipeline` ← `apps/desktop`. Nothing in `packages` knows about Electron or React. `import-pipeline` is an addition to the layout in the brief. It keeps the import logic out of Electron, so it can be tested without it.

## Import pipeline

1. Chokidar reports each `.txt` file with its size and date. Existing files are reported at start, which catches anything written while PokerVision was closed.
2. New or changed files get a row in `import_jobs`, so the queue survives a restart. A file has at most one waiting job.
3. When PokerStars is closed, jobs run one at a time. A file changed in the last two seconds, or during the read, waits.
4. The SHA-256 is compared with earlier imports. Identical content is not parsed again.
5. Hands are parsed and stored in batches. A known hand number is a duplicate. If its text differs, the stored copy is kept and the difference is logged.
6. Tournament participations and sessions are rebuilt.

## Security

- The interface runs sandboxed, with context isolation and no Node.js access. It talks to the main process through one channel whose inputs are validated with Zod.
- Every network request is cancelled, and a content security policy blocks remote content.
- The database, log and backups stay in the user's profile. The log contains file paths and hand numbers.
