export type BadugiAceMode = "low" | "high";
export type BadugiScore = {
  count: number;
  /** Highest rank first; lower is better within the same card count. */
  tiebreak: number[];
  cardIndexes: number[];
  description: string;
};

const RANKS = "23456789TJQKA";
const SUITS = "♠♥♦♣";

/** Positive means a wins. Unused cards and suit identity never break ties. */
export function compareBadugi(a: BadugiScore, b: BadugiScore): number {
  if (a.count !== b.count) return a.count - b.count;
  for (let index = 0; index < a.count; index++) {
    if (a.tiebreak[index] !== b.tiebreak[index]) return b.tiebreak[index] - a.tiebreak[index];
  }
  return 0;
}

/** Four-card Badugi, or the best subset of five for future hybrid games.
 * Enumerate subsets: greedily removing duplicate suits/ranks is incorrect.
 * Ace mode must stay explicit for Badeucy's ace-high Badugi portion. */
export function evaluateBadugi(cards: string[], aceMode: BadugiAceMode = "low"): BadugiScore {
  if (cards.length !== 4 && cards.length !== 5) throw new Error("Badugi evaluation requires 4 or 5 cards");
  if (aceMode !== "low" && aceMode !== "high") throw new Error("Invalid Badugi ace mode");
  if (new Set(cards).size !== cards.length) throw new Error("Badugi hand contains duplicate cards");
  const parsed = cards.map((card) => {
    if (card.length !== 2 || !RANKS.includes(card[0]) || !SUITS.includes(card[1])) throw new Error(`Invalid card: ${card}`);
    return { rank: card[0] === "A" && aceMode === "low" ? 1 : RANKS.indexOf(card[0]) + 2, suit: card[1] };
  });
  let best: BadugiScore | undefined;
  for (let mask = 1; mask < 1 << cards.length; mask++) {
    const indexes = parsed.flatMap((_, index) => mask & (1 << index) ? [index] : []);
    if (indexes.length > 4 || (best && indexes.length < best.count)) continue;
    const ranks = indexes.map((index) => parsed[index].rank);
    if (new Set(ranks).size !== indexes.length || new Set(indexes.map((index) => parsed[index].suit)).size !== indexes.length) continue;
    ranks.sort((a, b) => b - a);
    const score: BadugiScore = { count: indexes.length, tiebreak: ranks, cardIndexes: indexes, description: "" };
    if (!best || compareBadugi(score, best) > 0) best = score;
  }
  const result = best!;
  const rankName = (rank: number) => rank === 1 || rank === 14 ? "A" : rank >= 10 ? RANKS[rank - 2] : String(rank);
  result.description = `${result.count}-card ${result.tiebreak.map(rankName).join("-")}${result.count === 4 ? " Badugi" : ""}`;
  return result;
}

export function determineBadugiWinners(players: { seat: number; cards: string[] }[], aceMode: BadugiAceMode = "low") {
  const scores: Record<number, BadugiScore> = {};
  let best: BadugiScore | undefined;
  let winners: number[] = [];
  for (const player of players) {
    const score = evaluateBadugi(player.cards, aceMode);
    scores[player.seat] = score;
    const comparison = best ? compareBadugi(score, best) : 1;
    if (comparison > 0) { best = score; winners = [player.seat]; }
    else if (comparison === 0) winners.push(player.seat);
  }
  return { winners, scores };
}
