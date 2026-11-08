import { describe, expect, it } from "vitest";
import {
  initialSingleDrawState, setSingleDrawStartingCards, startSingleDrawHand,
  advanceSingleDrawPhase as advance, deriveSingleDrawBetting as betting,
  recordSingleDrawAction as act, recordSingleDrawDecision as draw,
  setSingleDrawShownCards, setSingleDrawMucked, updateSingleDrawPlayer,
  undoSingleDraw, type SingleDrawState,
} from "./single-draw-engine";
import { buildSingleDrawHand } from "@/lib/recorder/single-draw-hand";
import { recordedToHand, type SavedHand } from "./hand";
import { changeSingleDrawSetup } from "./single-draw-ui";

const hero = ["A♠", "2♥", "3♦", "K♣"];
function start(options: Parameters<typeof initialSingleDrawState>[0] = {}, stacks?: number[]) {
  let state = initialSingleDrawState({ variant: "BADUGI", playerCount: 3, ...options });
  if (stacks) for (const [seat, stack] of stacks.entries()) state = updateSingleDrawPlayer(state, seat, { stack });
  return startSingleDrawHand(setSingleDrawStartingCards(state, state.heroSeat, hero));
}
function close(state: SingleDrawState, bet = false) {
  if (bet && betting(state)?.activeSeat !== null && !betting(state)?.roundClosed) {
    state = act(state, { seat: betting(state)!.activeSeat!, action: "bet", amount: betting(state)!.minRaise });
  }
  for (let guard = 0; guard < 100; guard++) {
    const next = betting(state);
    if (!next || next.activeSeat === null) return state;
    state = act(state, { seat: next.activeSeat, action: next.canCheck ? "check" : "call" });
  }
  throw new Error("Betting did not finish");
}
function complete(options: Parameters<typeof initialSingleDrawState>[0] = {}, withBets = false, stacks?: number[]) {
  let state = advance(close(start(options, stacks)));
  for (let number = 1; number <= 3; number++) {
    for (const seat of state.exchange!.order) state = draw(state, seat === state.heroSeat
      ? { seat, count: number === 1 ? 1 : 0, discardIndexes: number === 1 ? [3] : [], replacementCards: number === 1 ? ["4♣"] : [] }
      : { seat, count: seat === 1 ? 4 : 0 });
    state = advance(state);
    if (betting(state)) state = advance(close(state, withBets));
  }
  return state;
}
function save(state: SingleDrawState): SavedHand {
  return JSON.parse(JSON.stringify({ ...buildSingleDrawHand({ state, date: "2026-11-07" }), id: "badugi-test" }));
}

describe("fixed-limit Badugi record/save/replay", () => {
  it("awards a three-card hand when nobody makes a four-card Badugi", () => {
    let state = initialSingleDrawState({ variant: "BADUGI", playerCount: 2 });
    state = startSingleDrawHand(setSingleDrawStartingCards(state, 0, ["A♠", "A♥", "2♠", "3♦"]));
    state = advance(close(state));
    for (let number = 1; number <= 3; number++) {
      for (const seat of state.exchange!.order) state = draw(state, seat === 0 ? { seat, count: 0, discardIndexes: [], replacementCards: [] } : { seat, count: 0 });
      state = advance(state);
      if (betting(state)) state = advance(close(state));
    }
    state = setSingleDrawShownCards(state, 1, ["2♣", "2♦", "K♠", "K♥"]);
    const hand = save(state);
    expect(hand.result).toBe(2);
    expect(recordedToHand(hand)!.steps.at(-1)?.draw?.winnings).toEqual({ 0: 4 });
  });
  it.each([{ playerCount: 2, heroSeat: 1 }, { playerCount: 8, heroSeat: 7 }])("completes three draws with $playerCount seats and hero at seat $heroSeat", (options) => {
    let state = complete(options);
    for (const player of state.players) if (player.seat !== state.heroSeat) state = setSingleDrawMucked(state, player.seat, true);
    const hand = save(state);
    expect(state.draws).toHaveLength(options.playerCount * 3);
    const deal = recordedToHand(hand)!.steps.filter((step) => step.draw?.kind === "deal");
    expect(deal).toHaveLength(1);
    expect(deal[0].draw!.cards[options.heroSeat].map((slot) => slot.card)).toEqual(hero);
    expect(Object.values(deal[0].draw!.cards).every((slots) => slots.length === 4 && slots.every((slot) => slot.present))).toBe(true);
    expect(recordedToHand(hand)!.steps.at(-1)?.draw?.resolved).toBe(true);
    expect(hand.result).toBe(2 * (options.playerCount - 1));
  });
  it("splits ties by usable ranks without suit or unused-card kickers", () => {
    let state = setSingleDrawShownCards(complete(), 1, ["A♥", "2♠", "3♣", "4♦"]);
    state = setSingleDrawMucked(state, 2, true);
    const hand = save(state);
    expect(hand.result).toBe(1);
    expect(recordedToHand(hand)!.steps.at(-1)?.draw?.awards).toEqual([{ amount: 6, eligibleSeats: [0, 1, 2], winners: [0, 1] }]);
  });
  it("awards main and side pots only to their own eligible shown hands", () => {
    let state = complete({}, true, [2, 6, 10]);
    state = setSingleDrawShownCards(state, 1, ["5♠", "6♥", "7♦", "8♣"]);
    state = setSingleDrawShownCards(state, 2, ["A♥", "2♠", "3♣", "3♥"]);
    const hand = save(state);
    expect(hand.result).toBe(4);
    expect(recordedToHand(hand)!.steps.at(-1)?.draw).toMatchObject({
      winnings: { 0: 6, 1: 8 }, awards: [
        { amount: 6, winners: [0], eligibleSeats: [0, 1, 2] },
        { amount: 8, winners: [1], eligibleSeats: [1, 2] },
      ],
    });
    expect(() => save(setSingleDrawMucked(setSingleDrawMucked(state, 1, true), 2, true))).toThrow("eligible winner");
  });
  it("supports observed reshuffles without recycling the current draw's cards", () => {
    let state = advance(close(start()));
    for (const seat of state.exchange!.order) state = draw(state, seat === 0
      ? { seat, count: 1, discardIndexes: [3], replacementCards: ["4♣"] } : { seat, count: 0 });
    state = advance(close(advance(state)));
    for (const seat of state.exchange!.order.filter((seat) => seat !== 0)) state = draw(state, { seat, count: 0 });
    expect(() => draw(state, { seat: 0, count: 1, discardIndexes: [3], replacementCards: ["K♣"] })).toThrow("unavailable");
    expect(() => draw(state, { seat: 0, count: 1, discardIndexes: [3], replacementCards: ["4♣"], reshuffleBefore: true })).toThrow("unavailable");
    const redrawn = draw(state, { seat: 0, count: 1, discardIndexes: [3], replacementCards: ["K♣"], reshuffleBefore: true });
    expect(redrawn.players[0].cards).toEqual(hero);
    expect(undoSingleDraw(redrawn).players[0].cards?.[3]).toBe("4♣");
  });
  it("rejects wrong-sized showdown cards and a no-limit Badugi replay descriptor", () => {
    let state = complete();
    expect(() => setSingleDrawShownCards(state, 1, ["5♠", "6♥", "7♦", "8♣", "9♠"])).toThrow("4 unique");
    state = setSingleDrawMucked(setSingleDrawMucked(state, 1, true), 2, true);
    const hand = save(state);
    hand._full!.game = { family: "draw", variant: "BADUGI", bettingStructure: "NL" };
    expect(recordedToHand(hand)).toBeNull();
  });
  it("requires four starting cards and rejects a five-card opponent draw", () => {
    const blank = initialSingleDrawState({ variant: "BADUGI" });
    expect(blank.players[0].cards).toHaveLength(4);
    expect(() => startSingleDrawHand(blank)).toThrow("4 starting cards");
    expect(() => setSingleDrawStartingCards(blank, 0, [...hero, "5♣"])).toThrow("4 cards");
    const state = advance(close(start()));
    expect(() => draw(state, { seat: state.exchange!.order[0], count: 5 })).toThrow("0 to 4");
  });
  it("uses four limit rounds, three four-card exchanges and the correct high/low-independent evaluator", () => {
    let state = complete({}, true);
    expect(state.phase).toBe("showdown");
    expect(state.draws).toHaveLength(9);
    expect(state.actions.filter((action) => action.action === "bet").map((action) => action.amount)).toEqual([2, 4, 4]);
    state = setSingleDrawShownCards(state, 1, ["5♠", "6♥", "7♦", "8♣"]);
    state = setSingleDrawShownCards(state, 2, ["A♥", "2♠", "3♣", "3♥"]);
    const hand = save(state);
    expect(hand._full?.game).toEqual({ family: "draw", variant: "BADUGI", bettingStructure: "FL" });
    expect(hand.stakes).toBe("2/4 FL");
    expect(hand.result).toBe(24);
    const replay = recordedToHand(hand)!;
    expect(replay.steps.at(-1)?.draw).toMatchObject({ resolved: true, winnings: { 0: 36 } });
    expect(replay.steps.every((step) => Object.values(step.draw!.cards).every((slots) => slots.length === 4))).toBe(true);
    expect(hand._full?.timeline?.filter((event) => event.type === "deal")).toHaveLength(12);
  });
  it("does not reveal replacements early or invent opponent draw identities", () => {
    let state = setSingleDrawShownCards(complete(), 1, ["5♠", "6♥", "7♦", "8♣"]);
    state = setSingleDrawMucked(state, 2, true);
    const replay = recordedToHand(save(state))!;
    const before = replay.steps.filter((step) => step.draw?.round === "predraw");
    expect(before.every((step) => step.draw?.cards[0][3].card === "K♣")).toBe(true);
    expect(before.every((step) => step.draw?.cards[1].every((slot) => !slot.card))).toBe(true);
    const discard = replay.steps.find((step) => step.draw?.stage === "discard" && step.active === 1)!;
    expect(discard.draw!.cards[1].every((slot) => !slot.present)).toBe(true);
    const replace = replay.steps.find((step) => step.draw?.stage === "replace" && step.active === 1)!;
    expect(replace.draw!.cards[1].every((slot) => slot.present && !slot.card)).toBe(true);
    expect(replay.players.every((player) => player.cards === null)).toBe(true);
  });
  it("requires all live decisions and an eligible shown winner in every side pot", () => {
    const state = complete();
    expect(() => save(state)).toThrow("show or muck");
    const mucked = setSingleDrawMucked(setSingleDrawMucked(state, 1, true), 2, true);
    expect(save(mucked).result).toBe(4);
  });
  it("runs all three draws when everyone is all-in before draw one", () => {
    const state = complete({ stack: 2 });
    expect(state.draws).toHaveLength(9);
    expect(state.drawNumber).toBe(3);
    expect(state.phase).toBe("showdown");
  });
  it("ends on folds without requiring a draw or revealing the winner", () => {
    let state = act(start(), { seat: 0, action: "fold" });
    state = act(state, { seat: 1, action: "fold" });
    const hand = save(advance(state));
    expect(hand._full?.timeline?.some((event) => event.type === "show")).toBe(false);
    expect(recordedToHand(hand)!.steps.at(-1)?.draw).toMatchObject({ resolved: true, winnings: { 2: 2 } });
  });
  it("allows repeated raises and supports undo without changing earlier four-card snapshots", () => {
    let state = start();
    for (const [seat, amount] of [[0,4], [1,6], [2,8]]) state = act(state, { seat, action: "raise", amount });
    expect(betting(state)?.canRaise).toBe(true);
    state = act(state, { seat: 0, action: "raise", amount: 10 });
    expect(betting(state)?.minRaise).toBe(12);
    expect(betting(undoSingleDraw(state))?.minRaise).toBe(10);
    expect(() => act(start(), { seat: 0, action: "raise", amount: 5 })).toThrow("Fixed-limit");
  });
  it("resets incompatible holdings when changing between Badugi and five-card games", () => {
    let state = setSingleDrawStartingCards(initialSingleDrawState({ variant: "BADUGI" }), 0, hero);
    state = updateSingleDrawPlayer(state, 0, { name: "Hero", stack: 123 });
    const five = changeSingleDrawSetup(state, { variant: "2-7_TRIPLE_DRAW" });
    expect(five.players[0]).toMatchObject({ name: "Hero", stack: 123, cards: [null, null, null, null, null] });
    expect(changeSingleDrawSetup(five, { variant: "BADUGI" }).players[0].cards).toEqual([null, null, null, null]);
  });
});
