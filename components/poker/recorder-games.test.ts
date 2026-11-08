import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import GameSelector from "./GameSelector";
import { initialState } from "./engine";
import { recorderDraftForGame, recorderGameOptions, setupFromNative, type GameAvailability } from "./recorder-games";
import { changeStudSetup } from "./stud-ui";
import { initialStudState, setStudStartingCards, undoStud } from "./stud-engine";

const enabled: GameAvailability = { enableBadugi: true, enableDrawmaha: true, enableStud: true, enableRazz: true, enableStudHilo: true };
describe("Shared game selection", () => {
  it("keeps release flags independent from the family and offers Triple Draw directly", () => {
    expect(recorderGameOptions().map((option) => option.value)).toEqual(["NLHE", "PLO4", "PLO5", "2-7_SINGLE_DRAW", "2-7_TRIPLE_DRAW"]);
    for (const flag of Object.keys(enabled) as (keyof GameAvailability)[]) {
      const options = recorderGameOptions({ [flag]: true });
      expect(options).toHaveLength(6);
      expect(options.filter((option) => option.enabledBy).map((option) => option.enabledBy)).toEqual([flag]);
    }
    const all = recorderGameOptions(enabled);
    expect(new Set(all.map((option) => option.value)).size).toBe(10);
    expect(all.some((option) => /BADUECY|DRAWMAHA_27/.test(option.value))).toBe(false);
    const draft = recorderDraftForGame("2-7_TRIPLE_DRAW", initialState());
    expect(draft).toMatchObject({ family: "draw", draft: { state: { variant: "2-7_TRIPLE_DRAW" } } });
  });
  it("groups accessible choices with the current game selected", () => {
    const html = renderToStaticMarkup(createElement(GameSelector, { value: "BADUGI", options: recorderGameOptions(enabled), onChange: () => {} }));
    expect(html).toContain('aria-label="Game"');
    expect(html.match(/<optgroup/g)).toHaveLength(4);
    expect(html).toContain('<option value="BADUGI" selected="">Badugi');
    const gated = renderToStaticMarkup(createElement(GameSelector, { value: "NLHE", onChange: () => {} }));
    expect(gated).not.toContain('value="BADUGI"');
    expect(gated).not.toContain('value="RAZZ"');
  });
  it("carries current profiles, stacks and metadata through repeated family switches, clearing cards", () => {
    const source = initialState(6);
    source.heroPosition = 2;
    source.sb = 50; source.bb = 75;
    source.handName = "Mixed games"; source.notes = "A read"; source.venue = "Home"; source.date = "2026-11-07";
    source.players = source.players.map((player) => ({ ...player, name: `Seat ${player.seat}`, stack: 10000 + player.seat, cards: ["A♠", "K♥"] }));
    const draw = recorderDraftForGame("BADUGI", source);
    if (draw.family !== "draw") throw new Error("Expected draw");
    expect(draw.draft.state.players[2].cards).toEqual([null,null,null,null]);
    draw.draft.name = "Updated title";
    draw.draft.state.players[1].stack = 12345;
    const stud = recorderDraftForGame("RAZZ", setupFromNative(draw.draft.state, draw.draft));
    if (stud.family !== "stud") throw new Error("Expected Stud");
    expect(stud.draft.state).toMatchObject({ smallBet: 75, heroSeat: 2 });
    const drawmaha = recorderDraftForGame("DRAWMAHA_HIGH", setupFromNative(stud.draft.state, stud.draft));
    if (drawmaha.family !== "drawmaha") throw new Error("Expected Drawmaha");
    expect(drawmaha.draft.state).toMatchObject({ sb: 37.5, bb: 75 });
    const community = recorderDraftForGame("PLO5", setupFromNative(drawmaha.draft.state, drawmaha.draft));
    if (community.family !== "community") throw new Error("Expected community");
    expect(community.state).toMatchObject({ gameType: "PLO5", heroPosition: 2, handName: "Updated title", notes: "A read", venue: "Home", date: "2026-11-07", actions: [], straddleOn: false, bombPotOn: false, doubleBoardOn: false });
    expect(community.state.players.map(({ name, stack }) => ({ name, stack }))).toEqual(source.players.map(({ name, stack }, seat) => ({ name, stack: seat === 1 ? 12345 : stack })));
    expect(community.state.players[2].cards).toEqual([null,null,null,null,null]);
    expect(community.state.board.every((card) => card === null)).toBe(true);
    expect(source.players[2].cards).toEqual(["A♠", "K♥"]);
  });
  it("keeps blind values across blind families and the hero profile when a smaller table is required", () => {
    const source = initialState(9);
    source.heroPosition = 8; source.sb = 50; source.bb = 75;
    source.players[8].name = "Hero at last seat"; source.players[8].stack = 23456;
    const draft = recorderDraftForGame("DRAWMAHA_HIGH", source);
    if (draft.family !== "drawmaha") throw new Error("Expected Drawmaha");
    expect(draft.draft.state.playerCount).toBe(7);
    const setup = setupFromNative(draft.draft.state, draft.draft);
    expect(setup).toMatchObject({ sb: 50, bb: 75, heroPosition: 6 });
    expect(setup.players[6]).toMatchObject({ name: "Hero at last seat", stack: 23456 });
  });
  it("locks family changes after starting play", () => {
    const source = initialState(); source.phase = "preflop";
    expect(() => recorderDraftForGame("BADUGI", source)).toThrow("locked");
    const stud = initialStudState(); stud.phase = "betting";
    expect(() => setupFromNative(stud, { name: "", notes: "", venue: "", date: "" })).toThrow("locked");
  });
});

describe("Stud variant switching", () => {
  it("keeps holdings, stakes and profiles, normalizes variant rules and supports one-step undo", () => {
    const state = setStudStartingCards(initialStudState({ playerCount: 3 }), 0, ["A♠", "K♥", "Q♦"]);
    state.players[1].name = "Other"; state.players[1].stack = 450;
    const low = changeStudSetup(state, { variant: "RAZZ" });
    expect(low).toMatchObject({ variant: "RAZZ", smallBet: state.smallBet, bringIn: state.bringIn, ante: state.ante, limitRules: { fourthStreetBigBet: false } });
    expect(low.players).toEqual(state.players);
    expect(undoStud(low)).toEqual(state);
    expect(changeStudSetup(low, { variant: "RAZZ" })).toBe(low);
    expect(changeStudSetup(low, { variant: "STUD_HILO_8" }).limitRules.fourthStreetBigBet).toBe(false);
    expect(changeStudSetup(low, { variant: "STUD_HIGH" }).limitRules.fourthStreetBigBet).toBe(true);
    low.phase = "betting";
    expect(() => changeStudSetup(low, { variant: "STUD_HIGH" })).toThrow("locked");
  });
});
