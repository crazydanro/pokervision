/** Writes synthetic, internally consistent PokerStars hands for trying out the interface. */
let seed = 7;
const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const usd = (cents) => '$' + (cents / 100).toFixed(2).replace(/\.00$/, '');
const stamp = (ms) => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: 'numeric', minute: '2-digit', second: '2-digit' })
      .formatToParts(ms).map((x) => [x.type, x.value]),
  );
  return `${p.year}/${p.month}/${p.day} ${p.hour}:${p.minute}:${p.second} ET`;
};

export function cashHands({ count, startAt, table, bb = 10, firstId }) {
  const names = ['HeroRO', 'riverrat88', 'Ana.M', 'T0mmy_T', 'blue owl', 'KK_Kris'];
  const out = [];
  for (let n = 0; n < count; n++) {
    const deck = [...'23456789TJQKA'].flatMap((r) => [...'cdhs'].map((s) => r + s)).sort(() => random() - 0.5);
    const button = n % 6;
    const at = (k) => names[(button + k) % 6];
    const cards = Object.fromEntries(names.map((name, i) => [name, deck.slice(i * 2, i * 2 + 2)]));
    const board = deck.slice(20, 25);
    const sb = bb === 25 ? 10 : bb / 2;
    const [raiser, caller] = [at(random() < 0.5 ? 0 : 5), at(2)];
    const open = bb * 3;
    const bet = bb * 4;
    const heroWins = random() < 0.53;
    const showdown = random() < 0.5;
    let winner = random() < 0.5 ? raiser : caller;
    if ([raiser, caller].includes('HeroRO')) winner = heroWins ? 'HeroRO' : raiser === 'HeroRO' ? caller : raiser;
    if (!showdown) winner = raiser;
    const pot = open * 2 + sb + (showdown ? bet * 2 : 0);
    const rake = Math.floor(pot * 0.05);
    const pre = [3, 4, 5, 0, 1, 2].map(at).map((p) => (p === raiser ? `${p}: raises ${usd(open - bb)} to ${usd(open)}` : p === caller ? `${p}: calls ${usd(open - bb)}` : `${p}: folds `));
    const [f, t, r] = [board.slice(0, 3).join(' '), board[3], board[4]];
    const play = showdown
      ? [`*** FLOP *** [${f}]`, `${caller}: checks `, `${raiser}: bets ${usd(bet)}`, `${caller}: calls ${usd(bet)}`, `*** TURN *** [${f}] [${t}]`, `${caller}: checks `, `${raiser}: checks `, `*** RIVER *** [${f} ${t}] [${r}]`, `${caller}: checks `, `${raiser}: checks `, '*** SHOW DOWN ***', `${winner}: shows [${cards[winner].join(' ')}] (a hand)`, `${winner === raiser ? caller : raiser}: mucks hand `, `${winner} collected ${usd(pot - rake)} from pot`]
      : [`*** FLOP *** [${f}]`, `${caller}: checks `, `${raiser}: bets ${usd(bet)}`, `${caller}: folds `, `Uncalled bet (${usd(bet)}) returned to ${raiser}`, `${raiser} collected ${usd(pot - rake)} from pot`, `${raiser}: doesn't show hand `];
    out.push([
      `PokerStars Hand #${firstId + n}:  Hold'em No Limit (${usd(sb)}/${usd(bb)} USD) - ${stamp(startAt + n * 75_000)}`,
      `Table '${table}' 6-max Seat #${button + 1} is the button`,
      ...names.map((p, i) => `Seat ${i + 1}: ${p} (${usd(bb * 100)} in chips) `),
      `${at(1)}: posts small blind ${usd(sb)}`, `${at(2)}: posts big blind ${usd(bb)}`,
      '*** HOLE CARDS ***', `Dealt to HeroRO [${cards.HeroRO.join(' ')}]`, ...pre, ...play,
      '*** SUMMARY ***', `Total pot ${usd(pot)} | Rake ${usd(rake)} `, `Board [${showdown ? board.join(' ') : f}]`,
      ...names.map((p, i) => `Seat ${i + 1}: ${p} ${showdown && p !== winner && (p === raiser || p === caller) ? `mucked [${cards[p].join(' ')}]` : p === winner ? `collected (${usd(pot - rake)})` : 'folded'}`),
    ].join('\n'));
  }
  return out.join('\n\n\n\n') + '\n';
}
