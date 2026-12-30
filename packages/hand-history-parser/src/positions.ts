import type { Position } from '@pokervision/shared';

/** Names for the seats between the big blind and the button, by how many there are. */
const MIDDLE: Position[][] = [
  [],
  ['CO'],
  ['UTG', 'CO'],
  ['UTG', 'HJ', 'CO'],
  ['UTG', 'LJ', 'HJ', 'CO'],
  ['UTG', 'UTG+1', 'LJ', 'HJ', 'CO'],
  ['UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO'],
];

/**
 * Assigns positions to the seats that were dealt in. Heads-up, the button posts
 * the small blind and is labelled BTN. A dead button or dead small blind simply
 * leaves that label unassigned. Returns an empty map when the big blind is unknown.
 */
export function assignPositions(
  dealtSeats: number[],
  buttonSeat: number,
  smallBlindSeat: number | null,
  bigBlindSeat: number | null,
): Map<number, Position> {
  const result = new Map<number, Position>();
  if (bigBlindSeat === null) return result;
  const seats = [...dealtSeats].sort((a, b) => a - b);
  const start = seats.indexOf(bigBlindSeat);
  if (start === -1) return result;

  result.set(bigBlindSeat, 'BB');
  if (smallBlindSeat !== null && smallBlindSeat !== buttonSeat) result.set(smallBlindSeat, 'SB');
  if (seats.includes(buttonSeat) && buttonSeat !== bigBlindSeat) result.set(buttonSeat, 'BTN');

  const clockwise = [...seats.slice(start + 1), ...seats.slice(0, start)];
  const middle = clockwise.filter((seat) => !result.has(seat));
  const names = MIDDLE[middle.length];
  if (names) middle.forEach((seat, i) => result.set(seat, names[i]!));
  return result;
}
