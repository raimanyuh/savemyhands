import { describe, expect, it } from "vitest";
import { initialState, reducer } from "./engine";
import { blindSetupError } from "./setup-validation";
import {
  initialSingleDrawState, setSingleDrawStartingCards, startSingleDrawHand,
  setAllSingleDrawStacks, updateSingleDrawPlayer, undoSingleDraw,
} from "./single-draw-engine";
import { changeSingleDrawSetup } from "./single-draw-ui";
import {
  initialDrawmahaState, setupDrawmaha, startDrawmaha, setAllDrawmahaStacks, undoDrawmaha,
} from "./drawmaha-engine";
import {
  initialStudState, setStudStartingCards, startStudHand, updateStudPlayer, setAllStudStacks, undoStud,
} from "./stud-engine";

const cards = ["A♠", "2♥", "3♦", "4♣", "7♠"];
describe("recorder setup edits", () => {
  it.each(["BADUGI", "2-7_SINGLE_DRAW", "2-7_TRIPLE_DRAW"] as const)("allows small-blind-first edits in %s and checks the pair on start", (variant) => {
    let state = setSingleDrawStartingCards(initialSingleDrawState({ variant }), 0, cards.slice(0, variant === "BADUGI" ? 4 : 5));
    state = changeSingleDrawSetup(state, { sb: 50 });
    expect(state).toMatchObject({ phase: "setup", sb: 50, bb: 2 });
    const before = structuredClone(state);
    expect(() => startSingleDrawHand(state)).toThrow("Big blind must be at least the small blind");
    expect(state).toEqual(before);
    state = changeSingleDrawSetup(state, { bb: 75 });
    expect(startSingleDrawHand(state)).toMatchObject({ phase: "predraw", sb: 50, bb: 75 });
    // Lowering the big blind first is equally safe during setup.
    state = changeSingleDrawSetup(state, { bb: 2 });
    state = changeSingleDrawSetup(state, { sb: 1 });
    expect(startSingleDrawHand(state).phase).toBe("predraw");
  });
  it("allows temporary invalid Drawmaha blinds, retains the draft on a rejected start, then starts after correction", () => {
    let state = setupDrawmaha(initialDrawmahaState(), { cards, sb: 50 });
    expect(state).toMatchObject({ phase: "setup", sb: 50, bb: 2 });
    const before = structuredClone(state);
    expect(() => startDrawmaha(state)).toThrow("Big blind must be at least the small blind");
    expect(state).toEqual(before);
    state = setupDrawmaha(state, { bb: 75 });
    expect(startDrawmaha(state)).toMatchObject({ phase: "betting", sb: 50, bb: 75 });
  });
  it.each(["NLHE", "PLO4", "PLO5"] as const)("prevents %s from starting with mismatched blinds, without blocking setup edits", (gameType) => {
    let state = reducer(initialState(), { type: "setGameType", gameType });
    state = reducer(state, { type: "setBlinds", sb: 50, bb: 2 });
    expect(reducer(state, { type: "startPlay" })).toBe(state);
    state = reducer(state, { type: "setBlinds", sb: 50, bb: 75 });
    expect(reducer(state, { type: "startPlay" }).phase).toBe("preflop");
  });
  it("does not require blinds for a bomb pot", () => {
    let state = reducer(initialState(), { type: "setBlinds", sb: 50, bb: 2 });
    state = reducer(state, { type: "setBombPot", on: true });
    expect(reducer(state, { type: "startPlay" }).phase).toBe("preflop");
  });
  it.each([[0,2],[-1,2],[1,0],[1,NaN],[Infinity,2]])("rejects invalid blinds %s/%s at the start boundary", (sb, bb) => {
    expect(blindSetupError(sb,bb)).toContain("positive");
    const draw = setSingleDrawStartingCards(initialSingleDrawState(), 0, cards);
    expect(() => startSingleDrawHand({ ...draw, sb, bb })).toThrow("positive");
    const drawmaha = setupDrawmaha(initialDrawmahaState(), { cards });
    expect(() => startDrawmaha({ ...drawmaha, sb, bb })).toThrow("positive");
    expect(reducer({ ...initialState(), sb, bb }, { type: "startPlay" }).phase).toBe("setup");
  });
  it("applies all draw stacks in one undo step while keeping each name and holding", () => {
    let state = setSingleDrawStartingCards(initialSingleDrawState({ variant: "BADUGI", heroSeat: 2 }), 2, cards.slice(0,4));
    state = updateSingleDrawPlayer(state, 0, { name: "Button", stack: 600 });
    const before = structuredClone(state);
    const changed = setAllSingleDrawStacks(state, 10000);
    expect(changed.players.every((player) => player.stack === 10000)).toBe(true);
    expect(changed.players[0].name).toBe("Button");
    expect(changed.players[2].cards).toEqual(cards.slice(0,4));
    expect(changed.history).toHaveLength(state.history.length + 1);
    expect(undoSingleDraw(changed)).toEqual(state);
    expect(state).toEqual(before);
    expect(() => setAllSingleDrawStacks(startSingleDrawHand(changed), 500)).toThrow("locked");
  });
  it("applies all Drawmaha stacks in one undo step and locks them during play", () => {
    const state = setupDrawmaha(initialDrawmahaState(), { cards });
    const changed = setAllDrawmahaStacks(state, 7500.5);
    expect(changed.players.every((player) => player.stack === 7500.5)).toBe(true);
    expect(changed.players[0].cards).toEqual(cards);
    expect(undoDrawmaha(changed)).toEqual(state);
    expect(() => setAllDrawmahaStacks(startDrawmaha(changed), 500)).toThrow("locked");
  });
  it.each(["STUD_HIGH", "RAZZ", "STUD_HILO_8"] as const)("applies all %s stacks together without changing cards or profiles", (variant) => {
    let state = initialStudState({ variant, playerCount: 2 });
    state = setStudStartingCards(state, 0, ["A♠", "K♥", "2♣"]);
    state = setStudStartingCards(state, 1, [null,null,"Q♦"]);
    state = updateStudPlayer(state, 1, { name: "Opponent", stack: 300 });
    const changed = setAllStudStacks(state, 12000);
    expect(changed.players.every((player) => player.stack === 12000)).toBe(true);
    expect(changed.players[1].name).toBe("Opponent");
    expect(changed.players[0].cards).toEqual(state.players[0].cards);
    expect(undoStud(changed)).toEqual(state);
    expect(() => setAllStudStacks(startStudHand(changed), 500)).toThrow("locked");
  });
  it.each([0,-1,NaN,Infinity])("rejects invalid bulk stack %s without mutating any setup", (stack) => {
    const draw = initialSingleDrawState(), drawmaha = initialDrawmahaState(), stud = initialStudState();
    expect(() => setAllSingleDrawStacks(draw,stack)).toThrow("positive");
    expect(() => setAllDrawmahaStacks(drawmaha,stack)).toThrow("positive");
    expect(() => setAllStudStacks(stud,stack)).toThrow("positive");
    expect([draw,drawmaha,stud].every((state) => state.players.every((player) => player.stack === 200))).toBe(true);
  });
});
