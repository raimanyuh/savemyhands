import { describe, expect, it, vi } from "vitest";
import { initialDrawmahaState, setupDrawmaha, startDrawmaha, recordDrawmahaAction, advanceDrawmaha } from "@/components/poker/drawmaha-engine";
import { recordedToHand } from "@/components/poker/hand";
import { assertPayloadSize, clampSavedHand } from "@/lib/hands/limits";
import { saveHandAction } from "@/lib/hands/actions";
import { precomputeEquityByStep } from "@/components/poker/equity";
import { buildDrawmahaHand } from "./drawmaha-hand";
import { buildAndSaveDrawmahaHand } from "./save-hand";

vi.mock("@/lib/hands/actions", () => ({ saveHandAction: vi.fn() }));
vi.mock("@/components/poker/equity", () => ({ precomputeEquityByStep: vi.fn() }));

function finished() {
  let state = initialDrawmahaState({ playerCount: 2 });
  state = startDrawmaha(setupDrawmaha(state, { cards: ["A♠", "K♥", "Q♦", "J♣", "9♠"] }));
  state = recordDrawmahaAction(state, { seat: 0, action: "raise", amount: 4 });
  return advanceDrawmaha(recordDrawmahaAction(state, { seat: 1, action: "fold" }));
}
const details = { date: "2026-11-07", name: " Drawmaha Hi ", venue: " Home ", notes: " Folded before the flop " };
describe("Drawmaha save integration", () => {
  it("keeps metadata and refund-adjusted results through clamping and JSON reload", () => {
    const hand = clampSavedHand({ ...buildDrawmahaHand({ state: finished(), ...details }), id: "drawmaha-test" });
    assertPayloadSize(hand);
    expect(hand).toMatchObject({ name: "Drawmaha Hi", loc: "Home", result: 2, type: "SRP", positions: "BTN/SB" });
    expect(hand._full).toMatchObject({ actions: [], notes: "Folded before the flop", venue: "Home", date: "2026-11-07" });
    expect(hand._full).not.toHaveProperty("history");
    expect(hand.isPublic).toBeUndefined();
    expect(recordedToHand(JSON.parse(JSON.stringify(hand)))!.steps.at(-1)).toMatchObject({ pot: 4, drawmaha: { resolved: true, winnings: { 0: 4 } } });
  });
  it("rejects unfinished hands and invalid dates before any save", async () => {
    vi.mocked(saveHandAction).mockClear();
    expect(() => buildDrawmahaHand({ state: finished(), date: "2026-02-30" })).toThrow("valid YYYY-MM-DD");
    await expect(buildAndSaveDrawmahaHand({ state: initialDrawmahaState(), ...details })).rejects.toThrow("Finish the hand");
    expect(saveHandAction).not.toHaveBeenCalled();
  });
  it("preserves the recording on failed save and retries through the private-default action without community equity", async () => {
    vi.mocked(saveHandAction).mockClear();
    vi.mocked(precomputeEquityByStep).mockClear();
    const state = finished(), before = structuredClone(state);
    vi.mocked(saveHandAction).mockRejectedValueOnce(new Error("Connection lost"));
    await expect(buildAndSaveDrawmahaHand({ state, ...details })).rejects.toThrow("Connection lost");
    expect(state).toEqual(before);
    vi.mocked(saveHandAction).mockResolvedValueOnce({ ...buildDrawmahaHand({ state, ...details }), id: "saved-drawmaha" });
    expect(await buildAndSaveDrawmahaHand({ state, ...details })).toEqual({ id: "saved-drawmaha" });
    expect(vi.mocked(saveHandAction).mock.calls[1][0]).toMatchObject({ result: 2, _full: { game: { family: "drawmaha", variant: "DRAWMAHA_HIGH", bettingStructure: "FL" } } });
    expect(precomputeEquityByStep).not.toHaveBeenCalled();
    expect(state).toEqual(before);
  });
});
