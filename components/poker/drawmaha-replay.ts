import { groupDealSteps } from "./replay-deals";
import type { Street } from "./engine";
import type { HandTimelineEvent } from "./game-format";
import type { ReplayHand, ReplayStep, SavedHand } from "./hand";
import { POSITION_NAMES } from "./lib";
import type { DrawReplayCard, SingleDrawReplayState } from "./single-draw-replay";
import {
  advanceDrawmaha, declareDrawmahaDraw, dealDrawmahaBoard, deriveDrawmahaBetting,
  drawmahaCards, drawmahaChoices, drawmahaCommitted, drawmahaFolded, drawmahaResult,
  initialDrawmahaState, muckDrawmahaCards, recordDrawmahaAction, replaceDrawmahaCards,
  setupDrawmaha, showDrawmahaCards, startDrawmaha, type DrawmahaAward, type DrawmahaPhase,
} from "./drawmaha-engine";

export type DrawmahaRound = "initial-deal" | Street | "flop-draw" | "showdown";
export type DrawmahaReplayState = Omit<SingleDrawReplayState, "round" | "awards"> & {
  round: DrawmahaRound;
  board: string[];
  awards?: DrawmahaAward[];
};

/** Rebuild through the same legal state transitions as recording. The final
 * stored players/board never supply historical card identities. */
export function drawmahaToReplay(rec: SavedHand): ReplayHand | null {
  const full = rec._full;
  if (!full || full.schemaVersion !== 2 || full.game?.family !== "drawmaha" || full.game.variant !== "DRAWMAHA_HIGH" || full.game.bettingStructure !== "FL" || !full.timeline) return null;
  const events = full.timeline;
  if (new Set(events.map((event) => event.id)).size !== events.length) throw new Error("Duplicate Drawmaha timeline ids");
  if (full.players.length !== full.playerCount || full.players.some((player, index) => player.seat !== index)) throw new Error("Drawmaha needs one player per seat in order");
  const heroSeat = full.heroPosition ?? 0;
  let state = initialDrawmahaState({ playerCount: full.playerCount, heroSeat, sb: full.sb, bb: full.bb, limitRules: full.drawRules });
  const prefixLength = full.playerCount * 5 + 2;
  if (events.length < prefixLength) throw new Error("Incomplete initial Drawmaha deal");
  const heroCards: string[] = [];
  for (let index = 0; index < full.playerCount * 5; index++) {
    const event = events[index];
    if (event.type !== "deal" || event.round !== "initial-deal" || event.seat !== Math.floor(index / 5) || event.cardIndex !== index % 5 || event.visibility !== "down") throw new Error("Invalid initial Drawmaha deal");
    if (event.seat === heroSeat) {
      if (!event.card) throw new Error("Hero needs exact initial cards");
      heroCards.push(event.card);
    } else if (event.card) throw new Error("Opponent initial cards must remain unknown");
  }
  state = setupDrawmaha(state, { cards: heroCards, players: full.players });
  const positions = POSITION_NAMES[full.playerCount];
  const nameOf = (seat: number) => positions[seat];
  const steps: ReplayStep[] = [];
  const shown = new Set<number>();
  const fmt = (amount: number) => amount.toLocaleString("en-US", { maximumFractionDigits: 8 });
  const emit = (label: string, detail: Partial<DrawmahaReplayState> & Pick<DrawmahaReplayState, "kind">, extra: Partial<ReplayStep> = {}, committedOverride?: Record<number, number>, cardsOverride?: Record<number, DrawReplayCard[]>) => {
    const committed = committedOverride ?? drawmahaCommitted(state);
    const round: DrawmahaRound = detail.round ?? (state.phase === "discard" || state.phase === "draw" ? "flop-draw" : state.phase === "showdown" || state.phase === "done" ? "showdown" : state.street);
    const betting = deriveDrawmahaBetting(state);
    steps.push({ street: round, label, pot: Object.values(committed).reduce((sum, amount) => sum + amount, 0),
      committedAfter: { ...committed }, streetBetsAfter: { ...betting?.bets }, board: [...state.board], ...extra,
      drawmaha: { ...structuredClone(detail), round, board: [...state.board], cards: structuredClone(cardsOverride ?? drawmahaCards(state)), foldedSeats: drawmahaFolded(state), muckedSeats: [...state.muckedSeats], shownSeats: [...shown] } });
  };
  const initialSlots: Record<number, DrawReplayCard[]> = Object.fromEntries(state.players.map((player) => [player.seat, Array.from({ length: 5 }, (): DrawReplayCard => ({ present: false, visibility: "down" }))]));
  for (let index = 0; index < full.playerCount * 5; index++) {
    const event = events[index] as Extract<HandTimelineEvent, { type: "deal" }>;
    initialSlots[event.seat][event.cardIndex] = { present: true, visibility: event.seat === heroSeat ? "up" : "down", ...(event.seat === heroSeat ? { card: event.card } : {}) };
    emit(`${nameOf(event.seat)} dealt a card`, { kind: "deal", eventId: event.id, round: "initial-deal" }, { active: event.seat }, {}, initialSlots);
  }
  const blindSeats = full.playerCount === 2 ? [0, 1] : [1, 2];
  const blindAmounts = [full.sb, full.bb];
  const blindCommitted: Record<number, number> = {};
  for (let index = 0; index < 2; index++) {
    const event = events[full.playerCount * 5 + index];
    if (event.type !== "forced-bet" || event.round !== "preflop" || event.seat !== blindSeats[index] || event.kind !== (index === 0 ? "small-blind" : "big-blind") || event.amount !== blindAmounts[index]) throw new Error("Invalid Drawmaha blinds");
    blindCommitted[event.seat] = Math.min(event.amount, state.players[event.seat].stack);
    emit(`${nameOf(event.seat)} posts ${index === 0 ? "small" : "big"} blind $${fmt(blindCommitted[event.seat])}`, { kind: "forced-bet", eventId: event.id, round: "preflop" }, { active: event.seat, streetBetsAfter: { ...blindCommitted } }, blindCommitted, initialSlots);
  }
  state = startDrawmaha(state);

  const advance = () => {
    if (state.phase === "betting") {
      const betting = deriveDrawmahaBetting(state)!;
      if (!betting.roundClosed) throw new Error("Drawmaha timeline skipped an open betting round");
      const final = drawmahaCommitted(state, true), current = drawmahaCommitted(state);
      const refunds = Object.fromEntries(Object.entries(current).flatMap(([seat, amount]) => amount - (final[Number(seat)] ?? 0) > 1e-8 ? [[seat, amount - (final[Number(seat)] ?? 0)]] : []));
      const bets = Object.fromEntries(Object.entries(betting.bets).map(([seat, amount]) => [seat, amount - (refunds[Number(seat)] ?? 0)]));
      emit(Object.keys(refunds).length ? Object.entries(refunds).map(([seat, amount]) => `${nameOf(Number(seat))} refunded $${fmt(amount)}`).join(" · ") : `${state.street} betting complete`, { kind: "round-end", refunds }, { streetBetsAfter: bets }, final);
    }
    state = advanceDrawmaha(state);
  };
  const align = (phase: DrawmahaPhase, street?: Street) => {
    for (let guard = 0; guard < 8; guard++) {
      if (state.phase === phase && (!street || state.street === street)) return;
      advance();
    }
    throw new Error("Invalid Drawmaha event order");
  };
  for (const event of events.slice(prefixLength)) {
    if ("seat" in event && (!Number.isInteger(event.seat) || event.seat < 0 || event.seat >= state.playerCount)) throw new Error("Invalid Drawmaha seat");
    if (event.type === "board") {
      if (!["flop", "turn", "river"].includes(event.round)) throw new Error("Invalid Drawmaha board round");
      align("board", event.round as Street);
      state = dealDrawmahaBoard(state, event.cards);
      emit(`${event.round} ${event.cards.join(" ")}`, { kind: "board", eventId: event.id });
    } else if (event.type === "action") {
      if (!["preflop", "flop", "turn", "river"].includes(event.round)) throw new Error("Invalid Drawmaha betting round");
      align("betting", event.round as Street);
      const previous = deriveDrawmahaBetting(state)!;
      state = recordDrawmahaAction(state, event);
      const current = deriveDrawmahaBetting(state)!;
      const paid = (current.bets[event.seat] ?? 0) - (previous.bets[event.seat] ?? 0);
      const label = event.action === "fold" ? `${nameOf(event.seat)} folds` : event.action === "check" ? `${nameOf(event.seat)} checks` : event.action === "call" ? `${nameOf(event.seat)} calls $${fmt(paid)}` : `${nameOf(event.seat)} ${event.action === "bet" ? "bets" : "raises to"} $${fmt(current.bets[event.seat])}`;
      emit(label, { kind: "action", eventId: event.id }, { active: event.seat, action: event.action === "bet" || event.action === "raise" ? `${event.action} ${current.bets[event.seat]}` : event.action });
    } else if (event.type === "draw-choice") {
      if (event.round !== "flop-draw") throw new Error("Draw choices belong after flop betting");
      align("discard");
      if (event.seat !== heroSeat && (event.discardIndexes || event.discardedCards)) throw new Error("Opponent draw identities must remain unknown");
      state = declareDrawmahaDraw(state, event);
      const recorded = drawmahaChoices(state).at(-1)!;
      if (event.discardedCards && event.discardedCards.join() !== recorded.discardedCards?.join()) throw new Error("Discards do not match hero's slots");
      emit(`${nameOf(event.seat)} ${event.count ? `discards ${event.count}` : "stands pat"}`, { kind: "draw-choice", eventId: event.id, stage: event.count ? "discard" : "pat", count: event.count }, { active: event.seat });
    } else if (event.type === "draw") {
      if (event.round !== "flop-draw") throw new Error("Replacements belong before the turn");
      align("draw");
      const choice = drawmahaChoices(state).find((candidate) => candidate.seat === event.seat);
      if (!choice || event.count !== choice.count || event.count === 0) throw new Error("Replacement count does not match the draw choice");
      if (event.seat !== heroSeat && (event.replacementCards || event.discardIndexes || event.discardedCards)) throw new Error("Opponent draw identities must remain unknown");
      if (event.seat === heroSeat && (event.discardIndexes?.join() !== choice.discardIndexes?.join() || event.discardedCards?.join() !== choice.discardedCards?.join())) throw new Error("Replacement slots differ from declared discards");
      if (event.reshuffleBefore) emit("Deck reshuffled before replacements", { kind: "draw", eventId: event.id, stage: "reshuffle" });
      state = replaceDrawmahaCards(state, event);
      emit(`${nameOf(event.seat)} draws ${event.count}`, { kind: "draw", eventId: event.id, stage: "replace", count: event.count }, { active: event.seat });
    } else if (event.type === "show" || event.type === "muck") {
      if (event.round !== "showdown" || shown.has(event.seat) || state.muckedSeats.includes(event.seat)) throw new Error("Invalid or duplicate showdown decision");
      align("showdown");
      if (event.type === "show") { state = showDrawmahaCards(state, event.seat, event.cards); shown.add(event.seat); }
      else state = muckDrawmahaCards(state, event.seat, true);
      emit(`${nameOf(event.seat)} ${event.type === "show" ? "shows" : "mucks"}`, { kind: event.type, eventId: event.id }, { active: event.seat });
    } else throw new Error("Unexpected event in Drawmaha timeline");
  }
  if (state.phase === "betting" && deriveDrawmahaBetting(state)?.handOver) advance();
  if (state.phase !== "done") align("showdown");
  const survivors = state.players.filter((player) => !drawmahaFolded(state).includes(player.seat));
  if (survivors.length > 1 && survivors.some((player) => !shown.has(player.seat) && !state.muckedSeats.includes(player.seat))) throw new Error("Missing Drawmaha showdown decision");
  const result = drawmahaResult(state);
  if (!result.resolved) throw new Error("Every Drawmaha pot needs an eligible shown winner");
  emit(Object.entries(result.winnings).map(([seat, amount]) => `${nameOf(Number(seat))} wins $${fmt(amount)}`).join(" · "), { kind: "result", resolved: true, awards: result.awards, winnings: result.winnings }, {}, result.committed);
  return { id: rec.id, schemaVersion: 2, game: full.game, stakes: { sb: full.sb, bb: full.bb }, playerCount: full.playerCount, heroPosition: heroSeat,
    notes: full.notes ?? rec.notes, venue: full.venue ?? rec.loc, date: full.date ?? rec.date, muckedSeats: [...state.muckedSeats],
    players: state.players.map((player) => ({ seat: player.seat, name: player.name || `Seat ${player.seat + 1}`, pos: nameOf(player.seat), stack: player.stack, cards: null })), steps: groupDealSteps(steps) };
}
