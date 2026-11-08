import { blindSetupError, playersWithStartingStack } from "./setup-validation";
import type { ActionType, Player, Street } from "./engine";
import type { HandTimelineEvent } from "./game-format";
import { applyKnownDraw } from "./draw-engine";
import { compareHands, evaluateBest, evaluateBestOmaha, type HandScore } from "./hand-eval";
import { postflopOrder } from "./lib";
import {
  deriveSingleDrawBetting, recordSingleDrawAction,
  singleDrawCommittedBySeat, singleDrawCommittedBySeatFinal,
  type DrawBettingRound, type DrawLimitRules, type SingleDrawCoreState,
} from "./single-draw-engine";
import type { DrawReplayCard } from "./single-draw-replay";

export type DrawmahaPhase = "setup" | "betting" | "board" | "discard" | "draw" | "showdown" | "done";
export type DrawmahaChoice = Extract<HandTimelineEvent, { type: "draw-choice" }>;
export type DrawmahaCore = {
  phase: DrawmahaPhase;
  street: Street;
  playerCount: number;
  heroSeat: number;
  sb: number;
  bb: number;
  limitRules: DrawLimitRules;
  players: Player[];
  startingCards: string[];
  board: string[];
  events: HandTimelineEvent[];
  shownCards: Record<number, string[]>;
  muckedSeats: number[];
};
export type DrawmahaState = DrawmahaCore & { history: DrawmahaCore[] };
export type DrawmahaAward = { potIndex: number; portion: "omaha" | "draw" | "uncontested"; amount: number; eligibleSeats: number[]; winners: number[] };
const ROUNDS: Record<Street, DrawBettingRound> = { preflop: "predraw", flop: "postdraw-1", turn: "postdraw-2", river: "postdraw-3" };
const STREETS: Street[] = ["preflop", "flop", "turn", "river"];
const EPSILON = 1e-8;

function core(state: DrawmahaCore): DrawmahaCore {
  return structuredClone({ phase: state.phase, street: state.street, playerCount: state.playerCount, heroSeat: state.heroSeat,
    sb: state.sb, bb: state.bb, limitRules: state.limitRules, players: state.players, startingCards: state.startingCards,
    board: state.board, events: state.events, shownCards: state.shownCards, muckedSeats: state.muckedSeats });
}
function commit(state: DrawmahaState, next: DrawmahaCore): DrawmahaState {
  return { ...next, history: [...state.history, core(state)] };
}
export function undoDrawmaha(state: DrawmahaState): DrawmahaState {
  const previous = state.history.at(-1);
  return previous ? { ...core(previous), history: state.history.slice(0, -1) } : state;
}
export function initialDrawmahaState(args: { playerCount?: number; heroSeat?: number; sb?: number; bb?: number; stack?: number; limitRules?: DrawLimitRules } = {}): DrawmahaState {
  const { playerCount = 6, heroSeat = 0, sb = 1, bb = 2, stack = 200, limitRules = {} } = args;
  if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 7) throw new Error("Drawmaha supports 2 to 7 players");
  if (!Number.isInteger(heroSeat) || heroSeat < 0 || heroSeat >= playerCount) throw new Error("Hero seat is outside the table");
  if (![sb, bb, stack].every(Number.isFinite) || stack <= 0) throw new Error("Blinds and stacks must be positive");
  return { phase: "setup", street: "preflop", playerCount, heroSeat, sb, bb, limitRules: { ...limitRules },
    players: Array.from({ length: playerCount }, (_, seat) => ({ seat, name: seat === heroSeat ? "Hero" : "", stack, cards: seat === heroSeat ? Array<string | null>(5).fill(null) : null })),
    startingCards: [], board: [], events: [], shownCards: {}, muckedSeats: [], history: [] };
}
export function validateDrawmahaCards(cards: string[]): void {
  if (cards.some((card) => !/^[2-9TJQKA][♠♥♦♣]$/.test(card)) || new Set(cards).size !== cards.length) throw new Error("Cards must be valid and unique");
}
export function setupDrawmaha(state: DrawmahaState, patch: Parameters<typeof initialDrawmahaState>[0] & { players?: Player[]; cards?: (string | null)[] }): DrawmahaState {
  if (state.phase !== "setup") throw new Error("Setup is locked during play");
  const next = initialDrawmahaState({ playerCount: state.playerCount, heroSeat: state.heroSeat, sb: state.sb, bb: state.bb, limitRules: state.limitRules, ...patch });
  const oldHero = state.players[state.heroSeat];
  const holding = patch.cards ?? oldHero.cards!;
  if (holding.length !== 5) throw new Error("Drawmaha needs five hole cards");
  validateDrawmahaCards(holding.filter((card): card is string => !!card));
  next.players = next.players.map((player) => {
    const previous = player.seat === next.heroSeat ? oldHero : player.seat === state.heroSeat ? state.players[next.heroSeat] : state.players[player.seat];
    const supplied = patch.players?.find((candidate) => candidate.seat === player.seat);
    const profile = supplied ?? previous;
    if (profile && (!Number.isFinite(profile.stack) || profile.stack <= 0)) throw new Error("Starting stack must be positive");
    return { ...player, name: profile?.name ?? player.name, stack: profile?.stack ?? player.stack, cards: player.seat === next.heroSeat ? [...holding] : null };
  });
  return commit(state, core(next));
}

/** A private adapter reuses the proven four-round FL accounting. Public state,
 * events and replay keep native preflop/flop/draw/turn/river semantics. */
export function drawmahaLimitView(state: DrawmahaCore): SingleDrawCoreState {
  const round = ROUNDS[state.street];
  return { variant: "2-7_TRIPLE_DRAW", phase: state.phase === "setup" ? "setup" : state.phase === "betting" ? state.street === "preflop" ? "predraw" : "postdraw" : "draw",
    drawNumber: state.street === "flop" ? 1 : state.street === "turn" ? 2 : state.street === "river" ? 3 : 0,
    playerCount: state.playerCount, heroSeat: state.heroSeat, players: state.players.map((player) => ({ ...player, startingCards: null })),
    sb: state.sb, bb: state.bb, limitRules: state.limitRules, exchange: null, draws: [], muckedSeats: state.muckedSeats,
    actions: state.events.flatMap((event) => event.type === "action" && STREETS.includes(event.round as Street)
      ? [{ id: event.id, round: ROUNDS[event.round as Street] ?? round, seat: event.seat, action: event.action, amount: event.amount }] : []) };
}
export function drawmahaCommitted(state: DrawmahaCore, final = false): Record<number, number> {
  if (state.phase === "setup") return {};
  const view = drawmahaLimitView(state);
  return final ? singleDrawCommittedBySeatFinal(view) : singleDrawCommittedBySeat(view);
}
export function deriveDrawmahaBetting(state: DrawmahaCore) {
  return state.phase === "betting" ? deriveSingleDrawBetting(drawmahaLimitView(state)) : null;
}
export function drawmahaFolded(state: DrawmahaCore): number[] {
  return state.events.flatMap((event) => event.type === "action" && event.action === "fold" ? [event.seat] : []);
}
export function setAllDrawmahaStacks(state: DrawmahaState, stack: number): DrawmahaState {
  return setupDrawmaha(state, { players: playersWithStartingStack(state.players, stack) });
}

export function startDrawmaha(state: DrawmahaState): DrawmahaState {
  if (state.phase !== "setup") throw new Error("Hand has already started");
  const error = blindSetupError(state.sb, state.bb);
  if (error) throw new Error(error);
  const cards = state.players[state.heroSeat].cards;
  if (!cards || cards.length !== 5 || cards.some((card) => !card)) throw new Error("Hero needs five starting cards");
  validateDrawmahaCards(cards as string[]);
  const next = core(state);
  next.phase = "betting";
  next.startingCards = [...cards] as string[];
  for (const player of state.players) for (let cardIndex = 0; cardIndex < 5; cardIndex++) next.events.push({
    id: `deal-initial-seat-${player.seat}-card-${cardIndex}`, type: "deal", round: "initial-deal", seat: player.seat,
    cardIndex, visibility: "down", ...(player.seat === state.heroSeat ? { card: cards[cardIndex]! } : {}),
  });
  const sbSeat = state.playerCount === 2 ? 0 : 1;
  const bbSeat = state.playerCount === 2 ? 1 : 2;
  next.events.push({ id: "forced-small-blind", type: "forced-bet", round: "preflop", kind: "small-blind", seat: sbSeat, amount: state.sb },
    { id: "forced-big-blind", type: "forced-bet", round: "preflop", kind: "big-blind", seat: bbSeat, amount: state.bb });
  return commit(state, next);
}
export function recordDrawmahaAction(state: DrawmahaState, input: { seat: number; action: ActionType; amount?: number }): DrawmahaState {
  if (state.phase !== "betting") throw new Error("No betting round is active");
  const validated = recordSingleDrawAction({ ...drawmahaLimitView(state), history: [] }, input).actions.at(-1)!;
  const next = core(state);
  next.events.push({ id: `action-${state.street}-${state.events.filter((event) => event.type === "action" && event.round === state.street).length}`,
    type: "action", round: state.street, seat: input.seat, action: input.action, ...(validated.amount !== undefined ? { amount: validated.amount } : {}) });
  return commit(state, next);
}
export function drawmahaChoices(state: DrawmahaCore): DrawmahaChoice[] {
  return state.events.filter((event): event is DrawmahaChoice => event.type === "draw-choice");
}
export function drawmahaNextSeat(state: DrawmahaCore): number | null {
  const order = postflopOrder(state.playerCount).filter((seat) => !drawmahaFolded(state).includes(seat));
  if (state.phase === "discard") return order.find((seat) => !drawmahaChoices(state).some((choice) => choice.seat === seat)) ?? null;
  if (state.phase === "draw") return order.find((seat) => drawmahaChoices(state).some((choice) => choice.seat === seat && choice.count > 0) && !state.events.some((event) => event.type === "draw" && event.seat === seat)) ?? null;
  return null;
}
/** Only observed reshuffles recycle earlier discards; held/board cards and
 * the current player's discards remain unavailable. No deck is simulated. */
export function unavailableDrawmahaCards(state: DrawmahaCore, editingSeat?: number, reshuffleBefore = false): Set<string> {
  const lastReshuffle = reshuffleBefore ? state.events.length : state.events.findLastIndex((event) => event.type === "draw" && event.reshuffleBefore);
  const held = new Set(state.board);
  const folded = drawmahaFolded(state);
  for (const player of state.players) {
    if (player.seat === editingSeat || lastReshuffle >= 0 && folded.includes(player.seat)) continue;
    for (const card of state.shownCards[player.seat] ?? player.cards ?? []) if (card) held.add(card);
  }
  state.events.forEach((event, index) => {
    if (event.type !== "draw-choice") return;
    const ownerReplaced = state.events.findIndex((candidate) => candidate.type === "draw" && candidate.seat === event.seat);
    if (index >= lastReshuffle || ownerReplaced < 0 || ownerReplaced >= lastReshuffle) for (const card of event.discardedCards ?? []) held.add(card);
  });
  return held;
}
export function declareDrawmahaDraw(state: DrawmahaState, input: { seat: number; count: number; discardIndexes?: number[] }): DrawmahaState {
  if (state.phase !== "discard" || drawmahaNextSeat(state) !== input.seat) throw new Error("Declare draws in order, left of the button");
  if (!Number.isInteger(input.count) || input.count < 0 || input.count > 5) throw new Error("Draw count must be from 0 to 5");
  const next = core(state);
  const event: DrawmahaChoice = { id: `choice-seat-${input.seat}`, type: "draw-choice", round: "flop-draw", seat: input.seat, count: input.count };
  if (input.seat === state.heroSeat) {
    const indexes = input.discardIndexes ?? [];
    if (indexes.length !== input.count || new Set(indexes).size !== indexes.length || indexes.some((index) => !Number.isInteger(index) || index < 0 || index >= 5)) throw new Error("Hero needs exact discard slots");
    event.discardIndexes = [...indexes];
    event.discardedCards = indexes.map((index) => state.players[input.seat].cards![index]!);
    next.players[input.seat].cards = next.players[input.seat].cards!.map((card, index) => indexes.includes(index) ? null : card);
  } else if (input.discardIndexes) throw new Error("Opponent draws record a count only");
  next.events.push(event);
  return commit(state, next);
}
export function replaceDrawmahaCards(state: DrawmahaState, input: { seat: number; replacementCards?: string[]; reshuffleBefore?: boolean }): DrawmahaState {
  if (state.phase !== "draw" || drawmahaNextSeat(state) !== input.seat) throw new Error("Deal replacements in order, after all draw choices");
  const choice = drawmahaChoices(state).find((event) => event.seat === input.seat)!;
  const next = core(state);
  if (input.seat === state.heroSeat) {
    const replacements = input.replacementCards ?? [];
    validateDrawmahaCards(replacements);
    if (replacements.length !== choice.count) throw new Error("Replacement count must match the declared draw");
    const original = state.players[input.seat].cards!.map((card, index) => card ?? choice.discardedCards![choice.discardIndexes!.indexOf(index)]);
    const exchanged = applyKnownDraw({ cards: original, discardIndexes: choice.discardIndexes!, replacementCards: replacements,
      unavailableCards: unavailableDrawmahaCards(state, undefined, input.reshuffleBefore) });
    next.players[input.seat].cards = exchanged.cards;
  } else if (input.replacementCards) throw new Error("Opponent replacements remain anonymous");
  next.events.push({ id: `draw-seat-${input.seat}`, type: "draw", round: "flop-draw", seat: input.seat, count: choice.count,
    ...(input.reshuffleBefore ? { reshuffleBefore: true } : {}),
    ...(input.seat === state.heroSeat ? { discardIndexes: choice.discardIndexes, discardedCards: choice.discardedCards, replacementCards: [...input.replacementCards!] } : {}) });
  return commit(state, next);
}
export function dealDrawmahaBoard(state: DrawmahaState, cards: string[]): DrawmahaState {
  if (state.phase !== "board" || state.street === "preflop") throw new Error("No board deal is due");
  const count = state.street === "flop" ? 3 : 1;
  if (cards.length !== count) throw new Error(`Enter ${count} board card${count === 1 ? "" : "s"}`);
  validateDrawmahaCards(cards);
  const unavailable = unavailableDrawmahaCards(state);
  if (cards.some((card) => unavailable.has(card))) throw new Error("Board card is already held or discarded");
  const next = core(state);
  next.board.push(...cards);
  next.events.push({ id: `board-${state.street}`, type: "board", round: state.street, cards: [...cards] });
  next.phase = "betting";
  return commit(state, next);
}
export function advanceDrawmaha(state: DrawmahaState): DrawmahaState {
  const next = core(state);
  if (state.phase === "betting") {
    const betting = deriveDrawmahaBetting(state)!;
    if (!betting.roundClosed) throw new Error("Betting round is still open");
    if (betting.handOver) next.phase = "done";
    else if (state.street === "river") next.phase = "showdown";
    else if (state.street === "flop") next.phase = "discard";
    else { next.street = state.street === "preflop" ? "flop" : "river"; next.phase = "board"; }
  } else if (state.phase === "discard") {
    if (drawmahaNextSeat(state) !== null) throw new Error("Every live player must declare a draw");
    next.phase = drawmahaChoices(state).some((choice) => choice.count > 0) ? "draw" : "board";
    if (next.phase === "board") next.street = "turn";
  } else if (state.phase === "draw") {
    if (drawmahaNextSeat(state) !== null) throw new Error("Complete every replacement before the turn");
    next.phase = "board"; next.street = "turn";
  } else throw new Error("No phase transition is available");
  return commit(state, next);
}
export function showDrawmahaCards(state: DrawmahaState, seat: number, cards: string[]): DrawmahaState {
  if (state.phase !== "showdown" || !Number.isInteger(seat) || seat < 0 || seat >= state.playerCount || drawmahaFolded(state).includes(seat)) throw new Error("Only a live showdown hand can show");
  if (cards.length !== 5) throw new Error("Show all five hole cards");
  validateDrawmahaCards(cards);
  if (seat === state.heroSeat && cards.some((card, index) => card !== state.players[seat].cards![index])) throw new Error("Hero cards must match the recorded draw");
  if (cards.some((card) => unavailableDrawmahaCards(state, seat).has(card))) throw new Error("Shown card is already held, on the board or discarded");
  const next = core(state);
  next.shownCards[seat] = [...cards];
  next.muckedSeats = next.muckedSeats.filter((other) => other !== seat);
  return commit(state, next);
}
export function muckDrawmahaCards(state: DrawmahaState, seat: number, mucked: boolean): DrawmahaState {
  if (state.phase !== "showdown" || !Number.isInteger(seat) || seat < 0 || seat >= state.playerCount || drawmahaFolded(state).includes(seat)) throw new Error("Muck belongs to a live showdown hand");
  const next = core(state);
  next.muckedSeats = next.muckedSeats.filter((other) => other !== seat);
  if (mucked) next.muckedSeats.push(seat);
  return commit(state, next);
}
export function buildDrawmahaTimeline(state: DrawmahaCore): HandTimelineEvent[] {
  const events = structuredClone(state.events);
  if (state.phase !== "showdown") return events;
  for (const player of state.players) {
    if (drawmahaFolded(state).includes(player.seat)) continue;
    const cards = state.shownCards[player.seat] ?? (player.seat === state.heroSeat ? player.cards as string[] : undefined);
    if (state.muckedSeats.includes(player.seat)) events.push({ id: `muck-seat-${player.seat}`, type: "muck", round: "showdown", seat: player.seat });
    else if (cards) events.push({ id: `show-seat-${player.seat}`, type: "show", round: "showdown", seat: player.seat, cards: [...cards] });
  }
  return events;
}
export function drawmahaCards(state: DrawmahaCore): Record<number, DrawReplayCard[]> {
  return Object.fromEntries(state.players.map((player) => {
    const choice = drawmahaChoices(state).find((event) => event.seat === player.seat);
    const replaced = state.events.some((event) => event.type === "draw" && event.seat === player.seat);
    const shown = state.phase === "showdown" && !state.muckedSeats.includes(player.seat) ? state.shownCards[player.seat] : undefined;
    return [player.seat, Array.from({ length: 5 }, (_, index): DrawReplayCard => {
      if (state.muckedSeats.includes(player.seat)) return { present: false, visibility: "down" };
      const card = player.seat === state.heroSeat ? player.cards?.[index] : shown?.[index];
      const removed = !!choice && !replaced && (player.seat === state.heroSeat ? choice.discardIndexes!.includes(index) : index >= 5 - choice.count);
      return { present: !removed && (state.phase !== "setup" || player.seat !== state.heroSeat || !!card), visibility: card ? "up" : "down", ...(card ? { card } : {}) };
    })];
  }));
}
function bestSeats(eligible: number[], scores: Map<number, HandScore>, compare = compareHands): number[] {
  const seats = eligible.filter((seat) => scores.has(seat));
  if (!seats.length) return [];
  const best = seats.reduce((a, b) => compare(scores.get(a)!, scores.get(b)!) >= 0 ? a : b);
  return seats.filter((seat) => compare(scores.get(seat)!, scores.get(best)!) === 0);
}
/** Named evaluations are independent: a future draw-low variant can supply
 * another draw score/comparator without changing street or exchange logic. */
export function drawmahaResult(state: DrawmahaCore, drawRanking = { evaluate: evaluateBest, compare: compareHands }) {
  const committed = drawmahaCommitted(state, true);
  const totalPot = Object.values(committed).reduce((sum, amount) => sum + amount, 0);
  const folded = drawmahaFolded(state);
  const survivors = state.players.filter((player) => !folded.includes(player.seat));
  const omaha = new Map<number, HandScore>(), draw = new Map<number, HandScore>();
  for (const player of survivors) {
    if (state.muckedSeats.includes(player.seat)) continue;
    const cards = state.shownCards[player.seat] ?? (player.seat === state.heroSeat ? player.cards as string[] : undefined);
    if (cards?.length === 5 && cards.every(Boolean) && state.board.length === 5) {
      omaha.set(player.seat, evaluateBestOmaha(cards, state.board));
      draw.set(player.seat, drawRanking.evaluate(cards));
    }
  }
  const levels = [...new Set(Object.values(committed).filter((amount) => amount > EPSILON))].sort((a, b) => a - b);
  const pots: { amount: number; eligibleSeats: number[] }[] = [];
  let previous = 0;
  for (const level of levels) {
    const contributors = state.players.filter((player) => (committed[player.seat] ?? 0) >= level - EPSILON);
    const eligibleSeats = contributors.filter((player) => !folded.includes(player.seat)).map((player) => player.seat);
    const amount = (level - previous) * contributors.length;
    previous = level;
    if (pots.at(-1)?.eligibleSeats.join() === eligibleSeats.join()) pots.at(-1)!.amount += amount;
    else pots.push({ amount, eligibleSeats });
  }
  const awards = pots.flatMap<DrawmahaAward>((pot, potIndex) => survivors.length === 1 ? [{ ...pot, potIndex, portion: "uncontested", winners: [survivors[0].seat] }] : [
    { ...pot, potIndex, portion: "omaha", amount: pot.amount / 2, winners: bestSeats(pot.eligibleSeats, omaha) },
    { ...pot, potIndex, portion: "draw", amount: pot.amount / 2, winners: bestSeats(pot.eligibleSeats, draw, drawRanking.compare) },
  ]);
  const resolved = (state.phase === "showdown" || state.phase === "done") && survivors.length > 0 &&
    (survivors.length === 1 || survivors.every((player) => omaha.has(player.seat) || state.muckedSeats.includes(player.seat))) && awards.length > 0 && awards.every((award) => award.winners.length > 0);
  const winnings: Record<number, number> = {};
  if (resolved) for (const award of awards) for (const seat of award.winners) winnings[seat] = (winnings[seat] ?? 0) + award.amount / award.winners.length;
  return { resolved, committed, totalPot, awards, winnings, omahaScores: Object.fromEntries(omaha), drawScores: Object.fromEntries(draw) };
}
