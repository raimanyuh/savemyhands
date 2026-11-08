import { describe, expect, it } from "vitest";
import { buildDrawmahaHand } from "@/lib/recorder/drawmaha-hand";
import { recordedToHand, potTypeOf, type SavedHand } from "./hand";
import { gameTypeOf, holeCountOf } from "./dashboard-shared";
import {
  initialDrawmahaState, setupDrawmaha, startDrawmaha, deriveDrawmahaBetting,
  recordDrawmahaAction, advanceDrawmaha, dealDrawmahaBoard, declareDrawmahaDraw,
  replaceDrawmahaCards, drawmahaNextSeat, drawmahaResult, showDrawmahaCards,
  muckDrawmahaCards, drawmahaChoices, undoDrawmaha, unavailableDrawmahaCards,
  type DrawmahaState,
} from "./drawmaha-engine";

const HERO = ["K♠", "K♥", "Q♠", "J♥", "T♠"];
const BOARD = ["A♣", "A♦", "8♣", "7♦", "2♠"];
const OPPONENT = ["A♠", "Q♥", "J♣", "T♦", "9♥"];
export function startTestDrawmaha(playerCount = 3, stacks?: number[]) {
  let state = initialDrawmahaState({ playerCount });
  state = setupDrawmaha(state, { cards: HERO, ...(stacks ? { players: state.players.map((player, index) => ({ ...player, stack: stacks[index] })) } : {}) });
  return startDrawmaha(state);
}
export function finishDrawmahaBetting(state: DrawmahaState, bet = false): DrawmahaState {
  if (bet && deriveDrawmahaBetting(state)?.activeSeat !== null && !deriveDrawmahaBetting(state)?.roundClosed) state = recordDrawmahaAction(state, { seat: deriveDrawmahaBetting(state)!.activeSeat!, action: "bet", amount: deriveDrawmahaBetting(state)!.minRaise });
  for (let guard = 0; guard < 100; guard++) {
    const betting = deriveDrawmahaBetting(state);
    if (!betting || betting.roundClosed) return state;
    state = recordDrawmahaAction(state, { seat: betting.activeSeat!, action: betting.canCheck ? "check" : "call" });
  }
  throw new Error("Betting did not finish");
}
export function completeTestDrawmaha({ stacks, bet = true, pat = false, playerCount = 3 }: { stacks?: number[]; bet?: boolean; pat?: boolean; playerCount?: number } = {}) {
  let state = advanceDrawmaha(finishDrawmahaBetting(startTestDrawmaha(playerCount, stacks)));
  state = dealDrawmahaBoard(state, BOARD.slice(0, 3));
  state = advanceDrawmaha(finishDrawmahaBetting(state, bet));
  while (drawmahaNextSeat(state) !== null) {
    const seat = drawmahaNextSeat(state)!;
    state = declareDrawmahaDraw(state, seat === state.heroSeat ? { seat, count: pat ? 0 : 1, discardIndexes: pat ? [] : [4] } : { seat, count: pat ? 0 : seat === 1 ? 5 : 2 });
  }
  state = advanceDrawmaha(state);
  if (!pat) {
    while (drawmahaNextSeat(state) !== null) {
      const seat = drawmahaNextSeat(state)!;
      state = replaceDrawmahaCards(state, { seat, ...(seat === state.heroSeat ? { replacementCards: ["9♦"] } : {}) });
    }
    state = advanceDrawmaha(state);
  }
  state = dealDrawmahaBoard(state, [BOARD[3]]);
  state = advanceDrawmaha(finishDrawmahaBetting(state, bet));
  state = dealDrawmahaBoard(state, [BOARD[4]]);
  state = advanceDrawmaha(finishDrawmahaBetting(state, bet));
  state = showDrawmahaCards(state, 1, OPPONENT);
  for (let seat = 2; seat < playerCount; seat++) state = muckDrawmahaCards(state, seat, true);
  return state;
}
function save(state: DrawmahaState): SavedHand {
  return JSON.parse(JSON.stringify({ ...buildDrawmahaHand({ state, date: "2026-11-07", name: "Drawmaha test" }), id: "drawmaha-test" }));
}
function patShowdown(holdings: string[][], board: string[], heroSeat = 0, blinds = { sb: 1, bb: 2 }) {
  let state = initialDrawmahaState({ playerCount: holdings.length, heroSeat, ...blinds });
  state = startDrawmaha(setupDrawmaha(state, { cards: holdings[heroSeat] }));
  state = dealDrawmahaBoard(advanceDrawmaha(finishDrawmahaBetting(state)), board.slice(0, 3));
  state = advanceDrawmaha(finishDrawmahaBetting(state, true));
  while (drawmahaNextSeat(state) !== null) {
    const seat = drawmahaNextSeat(state)!;
    state = declareDrawmahaDraw(state, { seat, count: 0, ...(seat === heroSeat ? { discardIndexes: [] } : {}) });
  }
  state = dealDrawmahaBoard(advanceDrawmaha(state), [board[3]]);
  state = dealDrawmahaBoard(advanceDrawmaha(finishDrawmahaBetting(state, true)), [board[4]]);
  state = advanceDrawmaha(finishDrawmahaBetting(state, true));
  for (let seat = 0; seat < holdings.length; seat++) state = showDrawmahaCards(state, seat, holdings[seat]);
  return state;
}

describe("fixed-limit Drawmaha Hi", () => {
  it("splits Omaha high and five-card high from the same final holding", () => {
    const state = completeTestDrawmaha();
    const result = drawmahaResult(state);
    expect(result).toMatchObject({ resolved: true, totalPot: 36, committed: { 0: 12, 1: 12, 2: 12 }, winnings: { 0: 18, 1: 18 } });
    expect(result.awards.map((award) => [award.portion, award.amount, award.winners])).toEqual([["omaha", 18, [1]], ["draw", 18, [0]]]);
    const hand = save(state);
    expect(hand.result).toBe(6);
    expect(hand._full?.game).toEqual({ family: "drawmaha", variant: "DRAWMAHA_HIGH", bettingStructure: "FL" });
    expect(recordedToHand(hand)!.steps.at(-1)?.drawmaha?.awards).toEqual(result.awards);
  });
  it("requires all draw choices before replacements, and replacements before the turn", () => {
    let state = advanceDrawmaha(finishDrawmahaBetting(startTestDrawmaha()));
    state = dealDrawmahaBoard(state, BOARD.slice(0, 3));
    state = advanceDrawmaha(finishDrawmahaBetting(state));
    expect(() => replaceDrawmahaCards(state, { seat: 1 })).toThrow("after all draw choices");
    expect(() => dealDrawmahaBoard(state, [BOARD[3]])).toThrow("No board");
    expect(() => declareDrawmahaDraw(state, { seat: 0, count: 0 })).toThrow("order");
    state = declareDrawmahaDraw(state, { seat: 1, count: 5 });
    expect(() => advanceDrawmaha(state)).toThrow("Every live player");
    state = declareDrawmahaDraw(state, { seat: 2, count: 0 });
    state = declareDrawmahaDraw(state, { seat: 0, count: 1, discardIndexes: [4] });
    const drawn = advanceDrawmaha(state);
    expect(() => advanceDrawmaha(drawn)).toThrow("every replacement");
    expect(drawn.players[0].cards?.[4]).toBeNull();
    expect(drawmahaChoices(drawn).map((choice) => choice.count)).toEqual([5, 0, 1]);
  });
  it("uses small bets preflop/flop and big bets on turn/river with no extra draw betting", () => {
    const state = completeTestDrawmaha();
    expect(state.events.filter((event) => event.type === "action" && event.action === "bet").map((event) => event.type === "action" ? [event.round, event.amount] : [])).toEqual([["flop", 2], ["turn", 4], ["river", 4]]);
    const timeline = save(state)._full!.timeline!;
    const choiceEnd = timeline.findLastIndex((event) => event.type === "draw-choice");
    const replacementStart = timeline.findIndex((event) => event.type === "draw");
    const replacementEnd = timeline.findLastIndex((event) => event.type === "draw");
    const turn = timeline.findIndex((event) => event.type === "board" && event.round === "turn");
    expect(choiceEnd).toBeLessThan(replacementStart);
    expect(replacementEnd).toBeLessThan(turn);
    expect(timeline.slice(choiceEnd + 1, turn).every((event) => event.type === "draw")).toBe(true);
  });
  it("does not let discarded hole cards contribute to either showdown evaluation", () => {
    const state = completeTestDrawmaha();
    expect(state.players[0].cards).toEqual(["K♠", "K♥", "Q♠", "J♥", "9♦"]);
    expect(drawmahaResult(state).drawScores[0].category).toBe(1);
    expect(unavailableDrawmahaCards(state).has("T♠")).toBe(true);
  });
  it("validates card identities, board conflicts, draw counts and showdown hand size", () => {
    expect(() => initialDrawmahaState({ playerCount: 8 })).toThrow("2 to 7");
    expect(() => setupDrawmaha(initialDrawmahaState(), { cards: ["Ks", "K♥", "Q♠", "J♥", "T♠"] })).toThrow("valid");
    const boardDue = advanceDrawmaha(finishDrawmahaBetting(startTestDrawmaha()));
    expect(() => dealDrawmahaBoard(boardDue, ["K♠", "A♣", "8♣"])).toThrow("already held");
    expect(() => dealDrawmahaBoard(boardDue, ["A♣", "A♣", "8♣"])).toThrow("unique");
    const discarding = advanceDrawmaha(finishDrawmahaBetting(dealDrawmahaBoard(boardDue, BOARD.slice(0, 3))));
    expect(() => declareDrawmahaDraw(discarding, { seat: 1, count: 6 })).toThrow("0 to 5");
    const finished = completeTestDrawmaha();
    expect(() => showDrawmahaCards(finished, 1, OPPONENT.slice(0, 4))).toThrow("five");
    expect(() => showDrawmahaCards(finished, 1, ["A♣", ...OPPONENT.slice(1)])).toThrow("already held");
  });
  it("allows pat hands and still deals the board/draw when everyone is all-in", () => {
    const pat = completeTestDrawmaha({ pat: true });
    expect(pat.events.some((event) => event.type === "draw")).toBe(false);
    expect(save(pat)._full?.board).toEqual(BOARD);
    const allIn = completeTestDrawmaha({ stacks: [2, 2, 2] });
    expect(drawmahaChoices(allIn)).toHaveLength(3);
    expect(allIn.board).toEqual(BOARD);
    expect(save(allIn).result).toBe(1);
  });
  it("ends on folds without a board, draw or mandatory reveal and refunds unmatched chips", () => {
    let state = recordDrawmahaAction(startTestDrawmaha(), { seat: 0, action: "fold" });
    state = advanceDrawmaha(recordDrawmahaAction(state, { seat: 1, action: "fold" }));
    expect(drawmahaResult(state)).toMatchObject({ totalPot: 2, winnings: { 2: 2 } });
    const hand = save(state);
    expect(hand._full!.timeline!.some((event) => event.type === "board" || event.type === "draw" || event.type === "show")).toBe(false);
    expect(recordedToHand(hand)!.steps.at(-1)?.drawmaha?.resolved).toBe(true);
  });
  it("keeps old card and board snapshots private and independent during backward scrubbing", () => {
    const hand = save(completeTestDrawmaha());
    const replay = recordedToHand(hand)!;
    expect(replay.steps.filter((step) => step.drawmaha?.kind === "deal")).toHaveLength(1);
    expect(replay.steps[0].drawmaha!.cards[0].map((slot) => slot.card)).toEqual(HERO);
    expect(replay.steps[0].drawmaha!.cards[1].every((slot) => slot.present && !slot.card)).toBe(true);
    expect(replay.steps[0].board).toEqual([]);
    const predraw = replay.steps.find((step) => step.street === "flop" && step.drawmaha?.kind === "round-end")!;
    expect(predraw.drawmaha!.cards[0][4].card).toBe("T♠");
    expect(predraw.drawmaha!.cards[1].every((slot) => !slot.card)).toBe(true);
    expect(predraw.board).toHaveLength(3);
    const empty = replay.steps.find((step) => step.drawmaha?.stage === "discard" && step.active === 1)!;
    expect(empty.drawmaha!.cards[1].every((slot) => !slot.present)).toBe(true);
    const replacement = replay.steps.find((step) => step.drawmaha?.stage === "replace" && step.active === 1)!;
    expect(replacement.drawmaha!.cards[1].every((slot) => slot.present && !slot.card)).toBe(true);
    expect(replay.players.every((player) => player.cards === null)).toBe(true);
    replay.steps.at(-1)!.drawmaha!.cards[0][4].card = "2♣";
    expect(predraw.drawmaha!.cards[0][4].card).toBe("T♠");
  });
  it("rejects missing/early board events, identities on opponent draws and unresolved decisions", () => {
    const state = completeTestDrawmaha();
    const hand = save(state);
    const malformed = structuredClone(hand);
    malformed._full!.timeline = malformed._full!.timeline!.filter((event) => event.type !== "board" || event.round !== "flop");
    expect(() => recordedToHand(malformed)).toThrow();
    const unknown = structuredClone(hand);
    const event = unknown._full!.timeline!.find((event) => event.type === "draw" && event.seat === 1)!;
    if (event.type === "draw") event.replacementCards = OPPONENT;
    expect(() => recordedToHand(unknown)).toThrow("remain unknown");
    const original = undoDrawmaha(state);
    expect(() => save(original)).toThrow("show or muck");
  });
  it("quarters a tied draw half and pays Omaha independently, preserving fractional shares", () => {
    const state = patShowdown([
      ["K♠", "K♥", "Q♠", "J♥", "9♦"],
      ["K♣", "K♦", "Q♥", "J♣", "9♥"],
    ], ["A♣", "8♣", "7♣", "2♦", "3♠"]);
    const result = drawmahaResult(state);
    expect(result.awards.map((award) => [award.portion, award.winners])).toEqual([["omaha", [1]], ["draw", [0, 1]]]);
    expect(result).toMatchObject({ totalPot: 24, winnings: { 0: 6, 1: 18 } });
    const fractional = patShowdown(state.players.map((player) => state.shownCards[player.seat]), state.board, 0, { sb: 0.1, bb: 0.2 });
    expect(drawmahaResult(fractional).winnings[0]).toBeCloseTo(0.6);
    expect(save(fractional).result).toBeCloseTo(-0.6);
    expect(recordedToHand(save(state))!.steps.at(-1)?.drawmaha?.winnings).toEqual(result.winnings);
  });
  it("requires exactly two Omaha hole cards even on a board straight flush, and no board cards for draw", () => {
    const state = patShowdown([
      ["A♥", "A♦", "K♥", "Q♦", "9♠"],
      ["8♣", "7♣", "6♥", "5♦", "4♠"],
    ], ["A♣", "K♣", "Q♣", "J♣", "T♣"]);
    const result = drawmahaResult(state);
    expect(result.omahaScores[0].category).toBe(4); // Hole KQ + board AJT, not the board's royal flush.
    expect(result.omahaScores[1].category).toBe(5); // Two club holes + three club board cards.
    expect(result.drawScores[0].category).toBe(1);
    expect(result.drawScores[1].category).toBe(4);
    expect(result.winnings).toEqual({ 1: 24 });
  });
  it("has no qualifier: a high-card draw hand is still awarded its half", () => {
    const state = patShowdown([
      ["K♠", "J♥", "9♦", "6♣", "4♠"],
      ["Q♠", "T♥", "8♦", "5♣", "3♠"],
    ], ["A♣", "A♦", "7♣", "2♦", "2♥"]);
    const result = drawmahaResult(state);
    expect(result.drawScores[0].category).toBe(0);
    expect(result.awards.find((award) => award.portion === "draw")?.winners).toEqual([0]);
    expect(result.resolved).toBe(true);
  });
  it("splits main and side pots independently and excludes the short stack from side awards", () => {
    const state = completeTestDrawmaha({ stacks: [2, 200, 200] });
    const result = drawmahaResult(state);
    expect(result).toMatchObject({ totalPot: 26, winnings: { 0: 3, 1: 23 } });
    expect(result.awards.map((award) => [award.potIndex, award.portion, award.amount, award.eligibleSeats, award.winners])).toEqual([
      [0, "omaha", 3, [0,1,2], [1]], [0, "draw", 3, [0,1,2], [0]],
      [1, "omaha", 10, [1,2], [1]], [1, "draw", 10, [1,2], [1]],
    ]);
    expect(recordedToHand(save(state))!.steps.at(-1)?.drawmaha?.awards).toEqual(result.awards);
    expect(drawmahaResult(muckDrawmahaCards(state, 1, true)).resolved).toBe(false);
  });
  it("allows repeated fixed-limit raises with or without legacy heads-up settings", () => {
    let state = startTestDrawmaha(2);
    for (const amount of [4, 6, 8]) state = recordDrawmahaAction(state, { seat: deriveDrawmahaBetting(state)!.activeSeat!, action: "raise", amount });
    expect(deriveDrawmahaBetting(state)).toMatchObject({ canRaise: true, minRaise: 10 });
    expect(() => recordDrawmahaAction(state, { seat: deriveDrawmahaBetting(state)!.activeSeat!, action: "raise", amount: 10 })).not.toThrow();
    let uncapped = initialDrawmahaState({ playerCount: 2, limitRules: { maxBets: 4, headsUpUncapped: true } });
    uncapped = startDrawmaha(setupDrawmaha(uncapped, { cards: HERO }));
    for (const amount of [4,6,8,10]) uncapped = recordDrawmahaAction(uncapped, { seat: deriveDrawmahaBetting(uncapped)!.activeSeat!, action: "raise", amount });
    expect(deriveDrawmahaBetting(uncapped)?.canRaise).toBe(true);
    expect(() => recordDrawmahaAction(startTestDrawmaha(2), { seat: 0, action: "raise", amount: 5 })).toThrow();
  });
  it("does not reopen an already-acted seat for less than half a limit bet", () => {
    let state = startTestDrawmaha(3, [200, 4.5, 200]);
    state = recordDrawmahaAction(state, { seat: 0, action: "raise", amount: 4 });
    state = recordDrawmahaAction(state, { seat: 1, action: "raise", amount: 4.5 });
    expect(deriveDrawmahaBetting(state)).toMatchObject({ activeSeat: 2, canRaise: true });
    state = recordDrawmahaAction(state, { seat: 2, action: "call" });
    expect(deriveDrawmahaBetting(state)).toMatchObject({ activeSeat: 0, canRaise: false, toCall: 0.5 });
    expect(() => recordDrawmahaAction(state, { seat: 0, action: "raise", amount: 6.5 })).toThrow("not reopened");
    state = recordDrawmahaAction(state, { seat: 0, action: "call" });
    expect(deriveDrawmahaBetting(state)?.roundClosed).toBe(true);
  });
  it("rejects duplicate player seats, initial opponent identities and early turn replacements", () => {
    const hand = save(completeTestDrawmaha());
    const seats = structuredClone(hand);
    seats._full!.players[1].seat = 0;
    expect(() => recordedToHand(seats)).toThrow("one player per seat");
    const initial = structuredClone(hand);
    const deal = initial._full!.timeline!.find((event) => event.type === "deal" && event.seat === 1)!;
    if (deal.type === "deal") deal.card = "A♠";
    expect(() => recordedToHand(initial)).toThrow("initial cards must remain unknown");
    const early = structuredClone(hand);
    const timeline = early._full!.timeline!;
    const turn = timeline.findIndex((event) => event.type === "board" && event.round === "turn");
    const replacements = timeline.findIndex((event) => event.type === "draw");
    [timeline[turn], timeline[replacements]] = [timeline[replacements], timeline[turn]];
    expect(() => recordedToHand(early)).toThrow("every replacement");
  });
  it("records a seven-player hand with hero off the button and a complete five-card draw", () => {
    let state = initialDrawmahaState({ playerCount: 7, heroSeat: 3 });
    state = startDrawmaha(setupDrawmaha(state, { cards: HERO }));
    expect(deriveDrawmahaBetting(state)?.activeSeat).toBe(3);
    state = dealDrawmahaBoard(advanceDrawmaha(finishDrawmahaBetting(state)), BOARD.slice(0,3));
    state = advanceDrawmaha(finishDrawmahaBetting(state));
    while (drawmahaNextSeat(state) !== null) {
      const seat = drawmahaNextSeat(state)!;
      state = declareDrawmahaDraw(state, { seat, count: seat === 3 ? 5 : 0, ...(seat === 3 ? { discardIndexes: [0,1,2,3,4] } : {}) });
    }
    state = advanceDrawmaha(state);
    state = replaceDrawmahaCards(state, { seat: 3, replacementCards: ["K♣", "Q♣", "J♣", "T♣", "9♣"] });
    state = dealDrawmahaBoard(advanceDrawmaha(state), [BOARD[3]]);
    state = dealDrawmahaBoard(advanceDrawmaha(finishDrawmahaBetting(state)), [BOARD[4]]);
    state = advanceDrawmaha(finishDrawmahaBetting(state));
    for (let seat = 0; seat < 7; seat++) if (seat !== 3) state = muckDrawmahaCards(state, seat, true);
    const hand = save(state), replay = recordedToHand(hand)!;
    expect(hand).toMatchObject({ positions: "UTG", multiway: true });
    expect(gameTypeOf(hand)).toBe("DRAWMAHA_HIGH");
    expect(holeCountOf(hand)).toBe(5);
    expect(potTypeOf(hand)).toBe("LP");
    expect(replay.heroPosition).toBe(3);
    expect(replay.steps.at(-1)?.drawmaha?.cards[3].map((card) => card.card)).toEqual(state.players[3].cards);
  });
});
