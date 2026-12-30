export const RANKS = '23456789TJQKA';
export const SUITS = 'cdhs';

/** Two-character card such as "As" or "Td". */
export type Card = string;

const CARD_RE = /^[2-9TJQKA][cdhs]$/;

export const isCard = (value: string): value is Card => CARD_RE.test(value);
