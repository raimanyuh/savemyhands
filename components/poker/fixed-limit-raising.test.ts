import { describe, expect, it } from "vitest";
import {
  initialSingleDrawState, setSingleDrawStartingCards, startSingleDrawHand,
  recordSingleDrawAction, deriveSingleDrawBetting, advanceSingleDrawPhase,
  recordSingleDrawDecision, type SingleDrawState,
} from "./single-draw-engine";
import {
  initialDrawmahaState, setupDrawmaha, startDrawmaha, recordDrawmahaAction,
  deriveDrawmahaBetting, advanceDrawmaha, dealDrawmahaBoard, declareDrawmahaDraw,
  drawmahaNextSeat, type DrawmahaState,
} from "./drawmaha-engine";
import {
  initialStudState, setStudStartingCards, startStudHand, recordStudAction,
  deriveStudBetting, advanceStudPhase, recordStudDeal, pendingStudDealSeat, type StudState,
} from "./stud-engine";
import { singleDrawSizing } from "./single-draw-ui";
import { fixedLimitWagerLabel, fixedLimitAllInHint } from "./fixed-limit-ui";
import { buildSingleDrawHand } from "@/lib/recorder/single-draw-hand";
import { recordedToHand } from "./hand";

const holding = ["A♠", "2♥", "3♦", "4♣", "7♠"];
const legacyCaps = { maxBets: 4 as const, headsUpUncapped: false };
function closeDraw(state: SingleDrawState) {
  for (let i = 0; i < 30; i++) {
    const betting = deriveSingleDrawBetting(state)!;
    if (betting.roundClosed) return state;
    state = recordSingleDrawAction(state, { seat: betting.activeSeat!, action: betting.canCheck ? "check" : "call" });
  }
  throw new Error("Draw betting did not close");
}
function closeDrawmaha(state: DrawmahaState) {
  for (let i = 0; i < 30; i++) {
    const betting = deriveDrawmahaBetting(state)!;
    if (betting.roundClosed) return state;
    state = recordDrawmahaAction(state, { seat: betting.activeSeat!, action: betting.canCheck ? "check" : "call" });
  }
  throw new Error("Drawmaha betting did not close");
}
function closeStud(state: StudState) {
  for (let i = 0; i < 30; i++) {
    const betting = deriveStudBetting(state)!;
    if (betting.roundClosed) return state;
    state = recordStudAction(state, { seat: betting.activeSeat!, action: betting.canCheck ? "check" : "call" });
  }
  throw new Error("Stud betting did not close");
}
describe("unrestricted fixed-limit raise counts", () => {
  it.each(["BADUGI", "2-7_TRIPLE_DRAW"] as const)("uses 75-chip increases beyond the old cap in %s with 50/75 blinds", (variant) => {
    let state = initialSingleDrawState({ variant, playerCount: 7, heroSeat: 6, sb: 50, bb: 75, stack: 10000, limitRules: legacyCaps });
    state = startSingleDrawHand(setSingleDrawStartingCards(state, 6, holding.slice(0, variant === "BADUGI" ? 4 : 5)));
    for (const target of [150,225,300,375,450,525,600,675,750,825,900,975]) {
      const betting = deriveSingleDrawBetting(state)!;
      const sizing = singleDrawSizing(state, betting);
      expect(betting).toMatchObject({ minRaise: target, limitBet: 75, canRaise: true });
      expect(sizing).toMatchObject({ minimum: target, isAllIn: false, canRaise: true });
      state = recordSingleDrawAction(state, { seat: betting.activeSeat!, action: "raise", amount: target });
    }
    state = advanceSingleDrawPhase(closeDraw(state));
    for (let draw = 1; draw <= 3; draw++) {
      for (const seat of state.exchange!.order) state = recordSingleDrawDecision(state, seat === state.heroSeat ? { seat, count: 0, discardIndexes: [], replacementCards: [] } : { seat, count: 0 });
      state = advanceSingleDrawPhase(state);
      const unit = draw === 1 ? 75 : 150;
      expect(deriveSingleDrawBetting(state)).toMatchObject({ minRaise: unit, limitBet: unit, canRaise: true });
      state = closeDraw(state);
      if (draw < 3) state = advanceSingleDrawPhase(state);
    }
  });
  it("identifies the reported 200-stack wager as all-in while retaining the full 225 raise", () => {
    let state = initialSingleDrawState({ variant: "BADUGI", sb: 50, bb: 75, playerCount: 3, stack: 200 });
    state = startSingleDrawHand(setSingleDrawStartingCards(state, 0, holding.slice(0,4)));
    state = recordSingleDrawAction(state, { seat: 0, action: "raise", amount: 150 });
    const betting = deriveSingleDrawBetting(state)!;
    const sizing = singleDrawSizing(state, betting);
    expect(betting.minRaise).toBe(225);
    expect(sizing).toMatchObject({ minimum: 200, isAllIn: true, canRaise: true });
    expect(fixedLimitWagerLabel("Raise", sizing.minimum, sizing.isAllIn)).toBe("Raise all-in to $200");
    expect(fixedLimitAllInHint(betting.minRaise, sizing.minimum)).toContain("full raise is to $225");
    state = recordSingleDrawAction(state, { seat: 1, action: "raise", amount: sizing.minimum });
    expect(deriveSingleDrawBetting(state)?.allIn.has(1)).toBe(true);
  });
  it("uses the same 75-chip increases without a raise-count limit in Drawmaha", () => {
    let state = initialDrawmahaState({ playerCount: 3, sb: 50, bb: 75, stack: 10000, limitRules: legacyCaps });
    state = startDrawmaha(setupDrawmaha(state, { cards: holding }));
    for (const target of [150,225,300,375,450,525,600,675]) {
      const betting = deriveDrawmahaBetting(state)!;
      expect(betting).toMatchObject({ minRaise: target, canRaise: true });
      state = recordDrawmahaAction(state, { seat: betting.activeSeat!, action: "raise", amount: target });
    }
    state = dealDrawmahaBoard(advanceDrawmaha(closeDrawmaha(state)), ["K♣", "Q♦", "J♥"]);
    expect(deriveDrawmahaBetting(state)?.limitBet).toBe(75);
    state = advanceDrawmaha(closeDrawmaha(state));
    while (drawmahaNextSeat(state) !== null) {
      const seat = drawmahaNextSeat(state)!;
      state = declareDrawmahaDraw(state, { seat, count: 0, ...(seat === 0 ? { discardIndexes: [] } : {}) });
    }
    state = dealDrawmahaBoard(advanceDrawmaha(state), ["T♣"]);
    expect(deriveDrawmahaBetting(state)).toMatchObject({ minRaise: 150, limitBet: 150 });
    state = dealDrawmahaBoard(advanceDrawmaha(closeDrawmaha(state)), ["9♦"]);
    expect(deriveDrawmahaBetting(state)?.limitBet).toBe(150);
  });
  it.each(["STUD_HIGH", "RAZZ", "STUD_HILO_8"] as const)("permits repeated 75-chip raises in %s and doubles on fifth street", (variant) => {
    let state = initialStudState({ variant, playerCount: 3, ante: 0, bringIn: 25, smallBet: 75, stack: 10000, limitRules: { ...legacyCaps, fourthStreetBigBet: false } });
    for (const [seat,cards] of [[0,["A♠","K♥","2♣"]],[1,[null,null,"Q♦"]],[2,[null,null,"J♠"]]] as const) state = setStudStartingCards(state, seat, [...cards]);
    state = startStudHand(state);
    for (const target of [75,150,225,300,375,450,525,600,675]) {
      const betting = deriveStudBetting(state)!;
      expect(betting).toMatchObject({ minRaise: target, limitBet: 75, canRaise: true });
      state = recordStudAction(state, { seat: betting.activeSeat!, action: "raise", amount: target });
    }
    const nextCards = [["3♣","4♦","5♥"],["6♠","7♣","8♦"]];
    for (let street = 0; street < 2; street++) {
      state = advanceStudPhase(closeStud(state));
      while (pendingStudDealSeat(state) !== null) {
        const seat = pendingStudDealSeat(state)!;
        state = recordStudDeal(state, { seat, card: nextCards[street][seat] });
      }
      state = advanceStudPhase(state);
      expect(deriveStudBetting(state)?.limitBet).toBe(street === 0 ? 75 : 150);
    }
  });
  it("replays a saved hand with more raises than its obsolete cap metadata", () => {
    let state = initialSingleDrawState({ variant: "BADUGI", playerCount: 3, limitRules: legacyCaps });
    state = startSingleDrawHand(setSingleDrawStartingCards(state, 0, holding.slice(0,4)));
    for (const amount of [4,6,8,10,12,14,16,18]) state = recordSingleDrawAction(state, { seat: deriveSingleDrawBetting(state)!.activeSeat!, action: "raise", amount });
    while (!deriveSingleDrawBetting(state)!.handOver) state = recordSingleDrawAction(state, { seat: deriveSingleDrawBetting(state)!.activeSeat!, action: "fold" });
    state = advanceSingleDrawPhase(state);
    const hand = { ...buildSingleDrawHand({ state, date: "2026-11-07" }), id: "legacy-uncapped" };
    expect(hand._full!.drawRules).toEqual(legacyCaps);
    expect(recordedToHand(JSON.parse(JSON.stringify(hand)))!.steps.at(-1)?.draw?.resolved).toBe(true);
  });
});
