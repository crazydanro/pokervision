/** A hand reduced to what session grouping needs. Lists must be in playing order. */
export interface TimelineHand {
  id: number;
  /** UTC epoch milliseconds, taken from the hand itself and never from the import. */
  playedAt: number;
}

/**
 * A manual correction, kept separately from the hands so that sessions can be
 * rebuilt at any time without losing the user's edits. Later corrections win.
 *
 * - break: a session starts at `handId`.
 * - join: no session starts after `fromHandId`, up to and including `handId`.
 */
export type SessionCorrection =
  | { kind: 'break'; handId: number }
  | { kind: 'join'; fromHandId: number; handId: number };

export interface SessionGroup {
  handIds: number[];
  startedAt: number;
  endedAt: number;
}

export function groupSessions(
  hands: readonly TimelineHand[],
  gapMinutes: number,
  corrections: readonly SessionCorrection[] = [],
): SessionGroup[] {
  const gap = gapMinutes * 60_000;
  const starts = hands.map((hand, i) => i === 0 || hand.playedAt - hands[i - 1]!.playedAt > gap);

  if (corrections.length > 0) {
    const indexOf = new Map(hands.map((h, i) => [h.id, i]));
    for (const c of corrections) {
      const at = indexOf.get(c.handId);
      if (at === undefined) continue;
      if (c.kind === 'break') starts[at] = true;
      else {
        const from = indexOf.get(c.fromHandId);
        if (from !== undefined) for (let i = from + 1; i <= at; i++) starts[i] = false;
      }
    }
  }

  const groups: SessionGroup[] = [];
  hands.forEach((hand, i) => {
    if (starts[i] || i === 0) groups.push({ handIds: [], startedAt: hand.playedAt, endedAt: hand.playedAt });
    const group = groups.at(-1)!;
    group.handIds.push(hand.id);
    group.endedAt = hand.playedAt;
  });
  return groups;
}

/**
 * Decides which existing session each rebuilt group continues, so that names and
 * links survive a rebuild. A group keeps the session it shares the most hands with,
 * and each session is continued by one group only. Null means a new session.
 */
export function matchSessions(groups: readonly SessionGroup[], currentSessionOf: ReadonlyMap<number, number>): (number | null)[] {
  const claims: { group: number; session: number; shared: number }[] = [];
  groups.forEach((group, index) => {
    const shared = new Map<number, number>();
    for (const id of group.handIds) {
      const session = currentSessionOf.get(id);
      if (session !== undefined) shared.set(session, (shared.get(session) ?? 0) + 1);
    }
    for (const [session, count] of shared) claims.push({ group: index, session, shared: count });
  });
  claims.sort((a, b) => b.shared - a.shared || a.group - b.group || a.session - b.session);

  const result: (number | null)[] = groups.map(() => null);
  const taken = new Set<number>();
  for (const { group, session } of claims) {
    if (result[group] !== null || taken.has(session)) continue;
    result[group] = session;
    taken.add(session);
  }
  return result;
}

/** A session stays open until the inactivity threshold has passed since its last hand. */
export const isSessionOpen = (endedAt: number, gapMinutes: number, now: number) => now - endedAt <= gapMinutes * 60_000;
