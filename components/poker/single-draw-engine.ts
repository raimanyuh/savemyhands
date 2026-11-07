// Shared NL Single Draw / FL Triple Draw state machine. Legacy export
// names remain stable for the existing recorder and saved-hand adapters.
import type { ActionType } from "./engine";
import { postflopOrder, preflopOrder } from "./lib";
import {
  applyKnownDraw,
  currentDrawSeat,
  drawDecisionToTimelineEvent,
  isDrawExchangeComplete,
  recordDrawDecision,
  startDrawExchange,
  type DrawDecision,
  type DrawExchangeState,
  type DrawNumber,
  drawCountForVariant,
} from "./draw-engine";
import type { CardId, DrawVariant, HandTimelineEvent } from "./game-format";
import { drawCardCount, isFixedLimitDraw } from "./game-format";

export type SingleDrawPhase =
  | "setup"
  | "predraw"
  | "draw"
  | "postdraw"
  | "showdown"
  | "done";
export type DrawBettingRound = "predraw" | "postdraw" | `postdraw-${DrawNumber}`;
export type DrawLimitRules = { maxBets: 4 | 5; headsUpUncapped: boolean };

export type SingleDrawPlayer = {
  seat: number;
  name: string;
  stack: number;
  /** Current known hand. Opponents remain null until they show. */
  cards: (CardId | null)[] | null;
  /** Initial known hand, retained so replay can animate the exchange. */
  startingCards: (CardId | null)[] | null;
};

export type SingleDrawAction = {
  id: string;
  round: DrawBettingRound;
  seat: number;
  action: ActionType;
  /** Bet/raise target for this round, matching the community engine. */
  amount?: number;
};

export type SingleDrawCoreState = {
  variant: DrawVariant;
  drawNumber: 0 | DrawNumber;
  limitRules: DrawLimitRules;
  phase: SingleDrawPhase;
  playerCount: number;
  players: SingleDrawPlayer[];
  heroSeat: number;
  sb: number;
  bb: number;
  actions: SingleDrawAction[];
  draws: DrawDecision[];
  exchange: DrawExchangeState | null;
  muckedSeats: number[];
};

export type SingleDrawState = SingleDrawCoreState & {
  history: SingleDrawCoreState[];
};

export type DerivedDrawBetting = {
  round: DrawBettingRound;
  folded: Set<number>;
  allIn: Set<number>;
  committed: Record<number, number>;
  bets: Record<number, number>;
  lastBet: number;
  lastRaiseSize: number;
  activeSeat: number | null;
  toCall: number;
  canCheck: boolean;
  canRaise: boolean;
  minRaise: number;
  totalPot: number;
  roundClosed: boolean;
  handOver: boolean;
  order: number[];
  playersLeft: number;
  limitBet?: number;
  raiseCapped: boolean;
  betCount: number;
};

export function drawBettingRounds(state: Pick<SingleDrawCoreState, "variant">): DrawBettingRound[] {
  return drawCountForVariant(state.variant) === 3 ? ["predraw", "postdraw-1", "postdraw-2", "postdraw-3"] : ["predraw", "postdraw"];
}

export function currentDrawBettingRound(state: SingleDrawCoreState): DrawBettingRound | null {
  if (state.phase === "predraw") return "predraw";
  return state.phase === "postdraw" ? drawCountForVariant(state.variant) === 3 ? `postdraw-${state.drawNumber as DrawNumber}` : "postdraw" : null;
}

function limitBetForRound(state: SingleDrawCoreState, round: DrawBettingRound): number {
  return state.bb * (round === "postdraw-2" || round === "postdraw-3" ? 2 : 1);
}

/** Shared live-game dead-card policy for engine and touch/desktop pickers. */
export function unavailableDrawCards(state: SingleDrawCoreState, editingSeat?: number, reshuffleBefore = false): Set<CardId> {
  const reshuffleRound = drawCountForVariant(state.variant) === 3 ? Math.max(
    0, ...state.draws.filter((draw) => draw.reshuffleBefore).map((draw) => draw.round),
    reshuffleBefore ? state.drawNumber : 0,
  ) : 0;
  const used = new Set<CardId>();
  for (const player of state.players) {
    if (player.seat === editingSeat) continue;
    const folded = state.actions.find((action) => action.seat === player.seat && action.action === "fold");
    const foldedAfterDraw = folded?.round === "predraw" ? 0 : Number(folded?.round.split("-")[1] ?? 1);
    if (folded && reshuffleRound > foldedAfterDraw) continue;
    for (const card of player.cards ?? []) if (card) used.add(card);
  }
  for (const draw of state.draws) if (!reshuffleRound || draw.round >= reshuffleRound) {
    for (const card of draw.discardedCards ?? []) used.add(card);
  }
  return used;
}

function blankPlayer(seat: number, heroSeat: number, stack: number, variant: DrawVariant): SingleDrawPlayer {
  const cards = seat === heroSeat ? Array<CardId | null>(drawCardCount(variant)).fill(null) : null;
  return {
    seat,
    name: seat === heroSeat ? "Hero" : "",
    stack,
    cards,
    startingCards: cards ? [...cards] : null,
  };
}

export function initialSingleDrawState(args: {
  playerCount?: number;
  heroSeat?: number;
  sb?: number;
  bb?: number;
  stack?: number;
  variant?: DrawVariant;
  limitRules?: DrawLimitRules;
} = {}): SingleDrawState {
  const playerCount = args.playerCount ?? 6;
  const heroSeat = args.heroSeat ?? 0;
  const stack = args.stack ?? 200;
  if (playerCount < 2 || playerCount > 8) {
    throw new Error("Single Draw supports 2 to 8 players");
  }
  if (heroSeat < 0 || heroSeat >= playerCount) {
    throw new Error("Hero seat is outside the table");
  }
  const sb = args.sb ?? 1;
  const bb = args.bb ?? 2;
  if (sb <= 0 || bb <= 0 || sb > bb) {
    throw new Error("Blinds must be positive and the big blind must be largest");
  }
  if (stack <= 0) throw new Error("Starting stack must be positive");
  const limitRules = args.limitRules ?? { maxBets: 4, headsUpUncapped: false };
  if (![4, 5].includes(limitRules.maxBets)) throw new Error("Choose a four- or five-bet cap");
  return {
    variant: args.variant ?? "2-7_SINGLE_DRAW",
    drawNumber: 0,
    limitRules: { ...limitRules },
    phase: "setup",
    playerCount,
    players: Array.from({ length: playerCount }, (_, seat) =>
      blankPlayer(seat, heroSeat, stack, args.variant ?? "2-7_SINGLE_DRAW"),
    ),
    heroSeat,
    sb,
    bb,
    actions: [],
    draws: [],
    exchange: null,
    muckedSeats: [],
    history: [],
  };
}

function cloneCore(state: SingleDrawCoreState): SingleDrawCoreState {
  return {
    ...state,
    limitRules: { ...state.limitRules },
    players: state.players.map((player) => ({
      ...player,
      cards: player.cards ? [...player.cards] : null,
      startingCards: player.startingCards ? [...player.startingCards] : null,
    })),
    actions: state.actions.map((action) => ({ ...action })),
    draws: state.draws.map((draw) => ({
      ...draw,
      discardIndexes: draw.discardIndexes ? [...draw.discardIndexes] : undefined,
      discardedCards: draw.discardedCards ? [...draw.discardedCards] : undefined,
      replacementCards: draw.replacementCards
        ? [...draw.replacementCards]
        : undefined,
    })),
    exchange: state.exchange
      ? {
          ...state.exchange,
          order: [...state.exchange.order],
          decisions: state.exchange.decisions.map((decision) => ({ ...decision })),
        }
      : null,
    muckedSeats: [...state.muckedSeats],
  };
}

function coreOf(state: SingleDrawState): SingleDrawCoreState {
  return cloneCore({
    variant: state.variant,
    drawNumber: state.drawNumber,
    limitRules: state.limitRules,
    phase: state.phase,
    playerCount: state.playerCount,
    players: state.players,
    heroSeat: state.heroSeat,
    sb: state.sb,
    bb: state.bb,
    actions: state.actions,
    draws: state.draws,
    exchange: state.exchange,
    muckedSeats: state.muckedSeats,
  });
}

function commit(
  state: SingleDrawState,
  next: SingleDrawCoreState,
): SingleDrawState {
  return { ...next, history: [...state.history, coreOf(state)] };
}

export function undoSingleDraw(state: SingleDrawState): SingleDrawState {
  const previous = state.history[state.history.length - 1];
  if (!previous) return state;
  return {
    ...cloneCore(previous),
    history: state.history.slice(0, -1),
  };
}

function completeCards(cards: (CardId | null)[] | null, variant: DrawVariant): CardId[] | null {
  if (!cards || cards.length !== drawCardCount(variant) || cards.some((card) => !card)) return null;
  return cards as CardId[];
}

function assertUniqueKnownCards(players: SingleDrawPlayer[]): void {
  const seen = new Set<CardId>();
  for (const player of players) {
    for (const card of player.cards ?? []) {
      if (!card) continue;
      if (seen.has(card)) throw new Error(`Card is already in use: ${card}`);
      seen.add(card);
    }
  }
}

export function setSingleDrawStartingCards(
  state: SingleDrawState,
  seat: number,
  cards: (CardId | null)[] | null,
): SingleDrawState {
  if (state.phase !== "setup") throw new Error("Starting cards are locked");
  assertSeat(state, seat);
  if (cards && cards.length !== drawCardCount(state.variant)) throw new Error(`A draw hand needs ${drawCardCount(state.variant)} cards`);
  const players = state.players.map((player) =>
    player.seat === seat
      ? {
          ...player,
          cards: cards ? [...cards] : null,
          startingCards: cards ? [...cards] : null,
        }
      : player,
  );
  assertUniqueKnownCards(players);
  return commit(state, { ...coreOf(state), players });
}

export function updateSingleDrawPlayer(
  state: SingleDrawState,
  seat: number,
  patch: { name?: string; stack?: number },
): SingleDrawState {
  if (state.phase !== "setup") throw new Error("Player setup is locked");
  assertSeat(state, seat);
  if (patch.stack !== undefined && patch.stack <= 0) {
    throw new Error("Starting stack must be positive");
  }
  const players = state.players.map((player) =>
    player.seat === seat ? { ...player, ...patch } : player,
  );
  return commit(state, { ...coreOf(state), players });
}

export function startSingleDrawHand(state: SingleDrawState): SingleDrawState {
  if (state.phase !== "setup") throw new Error("Hand has already started");
  if (!completeCards(state.players[state.heroSeat]?.cards ?? null, state.variant)) {
    throw new Error(`Hero needs ${drawCardCount(state.variant)} starting cards`);
  }
  return commit(state, { ...coreOf(state), phase: "predraw" });
}

function blindSeats(playerCount: number): { sb: number; bb: number } {
  return playerCount === 2 ? { sb: 0, bb: 1 } : { sb: 1, bb: 2 };
}

function assertSeat(state: SingleDrawCoreState, seat: number): void {
  if (!Number.isInteger(seat) || seat < 0 || seat >= state.playerCount) {
    throw new Error(`Seat ${seat} is outside the table`);
  }
}

function foldedSeats(state: SingleDrawCoreState): Set<number> {
  return new Set(
    state.actions
      .filter((action) => action.action === "fold")
      .map((action) => action.seat),
  );
}

function roundCommits(
  state: SingleDrawCoreState,
  round: DrawBettingRound,
  previous: Record<number, number>,
): Record<number, number> {
  return replayBettingRound(state, round, previous).bets;
}

function replayBettingRound(
  state: SingleDrawCoreState,
  round: DrawBettingRound,
  previous: Record<number, number>,
): {
  bets: Record<number, number>;
  lastBet: number;
  lastRaiseSize: number;
  acted: Set<number>;
  actedAtBet: Record<number, number>;
  betCount: number;
  limitTarget: number;
} {
  const bets: Record<number, number> = {};
  const stackOf = (seat: number) => state.players[seat]?.stack ?? 0;
  const cap = (seat: number, target: number) =>
    Math.min(target, Math.max(0, stackOf(seat) - (previous[seat] ?? 0)));
  let lastBet = 0;
  let lastRaiseSize = state.bb;
  const fixed = isFixedLimitDraw(state.variant);
  const unit = limitBetForRound(state, round);
  let fullTarget = 0;
  let betCount = 0;
  const acted = new Set<number>();
  const actedAtBet: Record<number, number> = {};

  if (round === "predraw") {
    const blinds = blindSeats(state.playerCount);
    bets[blinds.sb] = cap(blinds.sb, state.sb);
    bets[blinds.bb] = cap(blinds.bb, state.bb);
    lastBet = bets[blinds.bb] ?? 0;
    if (fixed) {
      const ableToBet = state.players.filter((player) => player.stack >
        (player.seat === blinds.sb ? state.sb : player.seat === blinds.bb ? state.bb : 0)).length;
      // A full blind remains the price when others can contest a wager.
      // With only one stack left, match the actual all-in instead.
      lastBet = ableToBet >= 2 ? unit : Math.max(...Object.values(bets));
    }
    fullTarget = lastBet;
    betCount = 1;
  }

  for (const action of state.actions) {
    if (action.round !== round) continue;
    acted.add(action.seat);
    actedAtBet[action.seat] = lastBet;
    if (action.action === "fold" || action.action === "check") continue;
    if (action.action === "call") {
      bets[action.seat] = cap(action.seat, lastBet);
      continue;
    }
    const target = cap(action.seat, action.amount ?? 0);
    bets[action.seat] = target;
    if (target > lastBet) {
      const raiseSize = target - lastBet;
      lastBet = target;
      // A short all-in changes the price but does not establish a smaller
      // legal raise size or reopen action as a full raise would.
      if (fixed ? target - fullTarget >= unit / 2 : raiseSize >= lastRaiseSize) {
        lastRaiseSize = fixed ? unit : raiseSize;
        fullTarget = target;
        betCount++;
        acted.clear();
        acted.add(action.seat);
      }
    }
    actedAtBet[action.seat] = lastBet;
  }
  return { bets, lastBet, lastRaiseSize, acted, actedAtBet, betCount, limitTarget: fullTarget + unit };
}

function sumCommits(
  state: SingleDrawCoreState,
  refundUncalled: boolean,
): Record<number, number> {
  const total: Record<number, number> = {};
  for (const round of drawBettingRounds(state)) {
    const bets = roundCommits(state, round, total);
    if (refundUncalled || (state.phase !== "setup" && currentDrawBettingRound(state) !== round)) applyUncalledRefund(bets);
    for (const [seat, amount] of Object.entries(bets)) {
      total[Number(seat)] = (total[Number(seat)] ?? 0) + amount;
    }
  }
  return total;
}

function applyUncalledRefund(bets: Record<number, number>): void {
  const entries = Object.entries(bets)
    .map(([seat, amount]) => ({ seat: Number(seat), amount }))
    .filter(({ amount }) => amount > 0)
    .sort((a, b) => b.amount - a.amount);
  if (!entries.length) return;
  const second = entries[1]?.amount ?? 0;
  if (entries[0].amount > second) bets[entries[0].seat] = second;
}

export function singleDrawCommittedBySeat(
  state: SingleDrawCoreState,
): Record<number, number> {
  return sumCommits(state, false);
}

export function singleDrawCommittedBySeatFinal(
  state: SingleDrawCoreState,
): Record<number, number> {
  return sumCommits(state, true);
}

export function singleDrawTotalPot(state: SingleDrawCoreState): number {
  return Object.values(singleDrawCommittedBySeat(state)).reduce(
    (sum, amount) => sum + amount,
    0,
  );
}

export function deriveSingleDrawBetting(
  state: SingleDrawCoreState,
): DerivedDrawBetting | null {
  const round = currentDrawBettingRound(state);
  if (!round) return null;

  const folded = foldedSeats(state);
  const previous: Record<number, number> = {};
  for (const earlier of drawBettingRounds(state)) {
    if (earlier === round) break;
    const amounts = roundCommits(state, earlier, previous);
    applyUncalledRefund(amounts);
    for (const [seat, amount] of Object.entries(amounts)) previous[Number(seat)] = (previous[Number(seat)] ?? 0) + amount;
  }
  const replay = replayBettingRound(state, round, previous);
  const { bets, lastBet, lastRaiseSize, acted, actedAtBet, betCount } = replay;
  const roundActions = state.actions.filter((action) => action.round === round);

  const committed = singleDrawCommittedBySeat(state);
  const allIn = new Set<number>();
  for (const player of state.players) {
    if ((committed[player.seat] ?? 0) >= player.stack) allIn.add(player.seat);
  }

  const order =
    round === "predraw"
      ? preflopOrder(state.playerCount, false)
      : postflopOrder(state.playerCount);
  const actionable = order.filter(
    (seat) => !folded.has(seat) && !allIn.has(seat),
  );
  let needsAction = actionable.filter(
    (seat) => (bets[seat] ?? 0) < lastBet || !acted.has(seat),
  );

  const playersLeft = state.playerCount - folded.size;
  if (playersLeft <= 1) {
    needsAction = [];
  } else if (actionable.length === 1 && (bets[actionable[0]] ?? 0) >= lastBet) {
    // There is nobody with chips left who can respond to another wager.
    needsAction = [];
  }

  let activeSeat: number | null = null;
  if (needsAction.length) {
    const lastActor = roundActions.at(-1)?.seat;
    if (lastActor === undefined) activeSeat = needsAction[0];
    else {
      const index = order.indexOf(lastActor);
      const rotated =
        index < 0
          ? order
          : [...order.slice(index + 1), ...order.slice(0, index + 1)];
      activeSeat = rotated.find((seat) => needsAction.includes(seat)) ?? needsAction[0];
    }
  }

  const activeBet = activeSeat === null ? 0 : bets[activeSeat] ?? 0;
  const fixed = isFixedLimitDraw(state.variant);
  const limitBet = fixed ? limitBetForRound(state, round) : undefined;
  const foldedBeforeRound = new Set(state.actions.filter((action) => action.round !== round && action.action === "fold").map((action) => action.seat));
  const blinds = blindSeats(state.playerCount);
  const couldBetAtStart = state.players.filter((player) => {
    const forced = round !== "predraw" ? 0 : player.seat === blinds.sb ? state.sb : player.seat === blinds.bb ? state.bb : 0;
    return !foldedBeforeRound.has(player.seat) && (previous[player.seat] ?? 0) + forced < player.stack;
  }).length;
  const uncapped = state.limitRules.headsUpUncapped && couldBetAtStart === 2;
  const raiseCapped = fixed && !uncapped && betCount >= state.limitRules.maxBets;
  return {
    round,
    folded,
    allIn,
    committed,
    bets,
    lastBet,
    lastRaiseSize,
    activeSeat,
    toCall: Math.max(0, lastBet - activeBet),
    canCheck: lastBet - activeBet <= 0,
    canRaise: activeSeat !== null && actionable.length > 1 && !raiseCapped && (!acted.has(activeSeat) ||
      lastBet - (actedAtBet[activeSeat] ?? lastBet) >= (limitBet ? limitBet / 2 : lastRaiseSize)),
    minRaise: fixed ? replay.limitTarget : lastBet === 0 ? state.bb : lastBet + Math.max(lastRaiseSize, state.bb),
    limitBet, raiseCapped, betCount,
    totalPot: singleDrawTotalPot(state),
    roundClosed: activeSeat === null,
    handOver: playersLeft <= 1,
    order,
    playersLeft,
  };
}

export function recordSingleDrawAction(
  state: SingleDrawState,
  input: { seat: number; action: ActionType; amount?: number },
): SingleDrawState {
  const derived = deriveSingleDrawBetting(state);
  if (!derived) throw new Error("No betting round is active");
  if (derived.activeSeat !== input.seat) {
    throw new Error(`Seat ${derived.activeSeat ?? "none"} must act next`);
  }
  if (input.action === "check" && !derived.canCheck) {
    throw new Error("Cannot check while facing a bet");
  }
  if (input.action === "call" && derived.canCheck) {
    throw new Error("Nothing to call");
  }
  if (input.action === "bet" && derived.lastBet > 0) {
    throw new Error("Use raise while facing an existing bet");
  }
  if (input.action === "raise" && derived.lastBet === 0) {
    throw new Error("Use bet when no bet exists");
  }

  let amount = input.amount;
  if (input.action === "bet" || input.action === "raise") {
    if (!derived.canRaise) throw new Error(derived.raiseCapped ? "Betting is capped for this round" : "Betting has not reopened, or no opponent can respond");
    if (amount === undefined || !Number.isFinite(amount) || amount <= derived.lastBet) {
      throw new Error("Bet or raise must increase the current bet");
    }
    const currentRoundCommit = derived.bets[input.seat] ?? 0;
    const remaining = Math.max(
      0,
      (state.players[input.seat]?.stack ?? 0) -
        (derived.committed[input.seat] ?? 0),
    );
    const allInTarget = currentRoundCommit + remaining;
    amount = Math.min(amount, allInTarget);
    if (derived.limitBet && amount !== Math.min(derived.minRaise, allInTarget)) {
      throw new Error(`Fixed-limit bet or raise must be to ${Math.min(derived.minRaise, allInTarget)}`);
    }
    if (amount < derived.minRaise && amount !== allInTarget) {
      throw new Error(`Minimum raise is ${derived.minRaise}`);
    }
  }

  const round = derived.round;
  const roundIndex = state.actions.filter((action) => action.round === round).length;
  const action: SingleDrawAction = {
    id: `action-${round}-${roundIndex}`,
    round,
    seat: input.seat,
    action: input.action,
    ...(amount !== undefined ? { amount } : {}),
  };
  return commit(state, {
    ...coreOf(state),
    actions: [...state.actions, action],
  });
}

export function advanceSingleDrawPhase(state: SingleDrawState): SingleDrawState {
  if (state.phase === "predraw" || state.phase === "postdraw") {
    const derived = deriveSingleDrawBetting(state)!;
    if (!derived.roundClosed) throw new Error("Betting round is still open");
    if (derived.handOver) {
      return commit(state, { ...coreOf(state), phase: "done" });
    }
    if (state.phase === "postdraw" && state.drawNumber === drawCountForVariant(state.variant)) {
      return commit(state, { ...coreOf(state), phase: "showdown" });
    }
    const order = postflopOrder(state.playerCount).filter(
      (seat) => !derived.folded.has(seat),
    );
    return commit(state, {
      ...coreOf(state),
      phase: "draw",
      drawNumber: (state.drawNumber + 1) as DrawNumber,
      exchange: startDrawExchange({
        variant: state.variant,
        round: (state.drawNumber + 1) as DrawNumber,
        order,
      }),
    });
  }

  if (state.phase === "draw") {
    if (!state.exchange || !isDrawExchangeComplete(state.exchange)) {
      throw new Error("Every remaining player must declare a draw");
    }
    const folded = foldedSeats(state);
    const committed = singleDrawCommittedBySeat(state);
    const canBet = state.players.filter(
      (player) =>
        !folded.has(player.seat) &&
        (committed[player.seat] ?? 0) < player.stack,
    );
    return commit(state, {
      ...coreOf(state),
      phase: canBet.length >= 2 || state.drawNumber < drawCountForVariant(state.variant) ? "postdraw" : "showdown",
      exchange: null,
    });
  }

  if (state.phase === "showdown") {
    return commit(state, { ...coreOf(state), phase: "done" });
  }
  throw new Error(`Cannot advance from ${state.phase}`);
}

export function recordSingleDrawDecision(
  state: SingleDrawState,
  input: {
    seat: number;
    count: number;
    discardIndexes?: number[];
    replacementCards?: CardId[];
    reshuffleBefore?: boolean;
  },
): SingleDrawState {
  if (state.phase !== "draw" || !state.exchange) {
    throw new Error("No draw exchange is active");
  }
  if (currentDrawSeat(state.exchange) !== input.seat) {
    throw new Error(`Seat ${currentDrawSeat(state.exchange)} must draw next`);
  }

  let players = state.players;
  let discardedCards: CardId[] | undefined;
  if (input.seat === state.heroSeat) {
    const cards = completeCards(state.players[input.seat]?.cards ?? null, state.variant);
    if (!cards) throw new Error("Hero needs a complete hand before drawing");
    const indexes = input.discardIndexes ?? [];
    const replacements = input.replacementCards ?? [];
    if (indexes.length !== input.count || replacements.length !== input.count) {
      throw new Error("Hero draw needs exact discard slots and replacements");
    }
    const result = applyKnownDraw({
      cards,
      cardCount: drawCardCount(state.variant),
      discardIndexes: indexes,
      replacementCards: replacements,
      unavailableCards: unavailableDrawCards(state, undefined, input.reshuffleBefore),
    });
    discardedCards = result.discardedCards;
    players = state.players.map((player) =>
      player.seat === input.seat ? { ...player, cards: result.cards } : player,
    );
  } else if (input.discardIndexes || input.replacementCards) {
    throw new Error("Opponent draws record a public count only");
  }

  const exchange = recordDrawDecision(state.exchange, {
    seat: input.seat,
    count: input.count,
    reshuffleBefore: input.reshuffleBefore,
    ...(input.discardIndexes
      ? { discardIndexes: [...input.discardIndexes] }
      : {}),
    ...(discardedCards ? { discardedCards } : {}),
    ...(input.replacementCards
      ? { replacementCards: [...input.replacementCards] }
      : {}),
  });
  const decision = exchange.decisions.at(-1)!;
  return commit(state, {
    ...coreOf(state),
    players,
    exchange,
    draws: [...state.draws, decision],
  });
}

export function setSingleDrawShownCards(
  state: SingleDrawState,
  seat: number,
  cards: CardId[],
): SingleDrawState {
  if (state.phase !== "showdown" && state.phase !== "done") {
    throw new Error("Cards can only be shown at showdown");
  }
  assertSeat(state, seat);
  if (cards.length !== drawCardCount(state.variant) || new Set(cards).size !== cards.length) {
    throw new Error(`A shown draw hand must contain ${drawCardCount(state.variant)} unique cards`);
  }
  const unavailable = unavailableDrawCards(state, seat);
  const conflict = cards.find((card) => unavailable.has(card));
  if (conflict) throw new Error(`Card is already in use: ${conflict}`);
  const players = state.players.map((player) =>
    player.seat === seat ? { ...player, cards: [...cards] } : player,
  );
  assertUniqueKnownCards(players);
  return commit(state, { ...coreOf(state), players });
}

export function setSingleDrawMucked(
  state: SingleDrawState,
  seat: number,
  mucked: boolean,
): SingleDrawState {
  if (state.phase !== "showdown" && state.phase !== "done") {
    throw new Error("Muck decisions belong to showdown");
  }
  assertSeat(state, seat);
  const muckedSeats = new Set(state.muckedSeats);
  if (mucked) muckedSeats.add(seat);
  else muckedSeats.delete(seat);
  return commit(state, {
    ...coreOf(state),
    muckedSeats: [...muckedSeats],
  });
}

export function buildSingleDrawTimeline(
  state: SingleDrawCoreState,
): HandTimelineEvent[] {
  const events: HandTimelineEvent[] = [];
  for (const player of state.players) {
    for (let cardIndex = 0; cardIndex < drawCardCount(state.variant); cardIndex++) {
      events.push({
        id: `deal-initial-seat-${player.seat}-card-${cardIndex}`,
        type: "deal",
        round: "initial-deal",
        seat: player.seat,
        card: player.startingCards?.[cardIndex] ?? undefined,
        cardIndex,
        visibility: "down",
      });
    }
  }
  const blinds = blindSeats(state.playerCount);
  events.push(
    {
      id: "forced-small-blind",
      type: "forced-bet",
      round: "predraw",
      seat: blinds.sb,
      kind: "small-blind",
      amount: state.sb,
    },
    {
      id: "forced-big-blind",
      type: "forced-bet",
      round: "predraw",
      seat: blinds.bb,
      kind: "big-blind",
      amount: state.bb,
    },
  );
  const actionEvent = (action: SingleDrawAction): HandTimelineEvent => ({
    id: action.id,
    type: "action",
    round: action.round,
    seat: action.seat,
    action: action.action,
    ...(action.amount !== undefined ? { amount: action.amount } : {}),
  });
  for (const [index, round] of drawBettingRounds(state).entries()) {
    events.push(...state.actions.filter((action) => action.round === round).map(actionEvent));
    if (index < drawCountForVariant(state.variant)) {
      events.push(...state.draws.filter((draw) => draw.round === index + 1).map(drawDecisionToTimelineEvent));
    }
  }
  const folded = foldedSeats(state);
  for (const player of state.players) {
    if (folded.has(player.seat)) continue;
    if (state.muckedSeats.includes(player.seat)) {
      events.push({
        id: `muck-seat-${player.seat}`,
        type: "muck",
        round: "showdown",
        seat: player.seat,
      });
      continue;
    }
    const cards = completeCards(player.cards, state.variant);
    if (cards) {
      events.push({
        id: `show-seat-${player.seat}`,
        type: "show",
        round: "showdown",
        seat: player.seat,
        cards: [...cards],
      });
    }
  }
  return events;
}
