import { describe, expect, it } from "vitest";
import { groupDealSteps } from "./replay-deals";
import type { ReplayStep } from "./hand";
import type { SingleDrawReplayStep } from "./single-draw-replay";

function deal(present: number, street: SingleDrawReplayStep["street"] = "initial-deal"): SingleDrawReplayStep {
  return { street, label: "BTN dealt a card", active: 0, pot: 0, committedAfter: {}, streetBetsAfter: {},
    draw: { round: street, eventId: `card-${present}`, kind: "deal", foldedSeats: [], muckedSeats: [], shownSeats: [],
      cards: { 0: ["A♠","2♥","3♦","4♣","7♠"].map((card,index) => ({ present: index < present, visibility: "up", ...(index < present ? { card } : {}) })) } } };
}
describe("grouped replay deals", () => {
  it("shows a complete deal in one step without mutating the source snapshots", () => {
    const input = [deal(1),deal(2),deal(5)], before = structuredClone(input);
    const grouped = groupDealSteps(input);
    expect(grouped).toHaveLength(1);
    expect(grouped[0]).toMatchObject({ label: "Starting hands dealt", pot: 0, committedAfter: {}, streetBetsAfter: {} });
    expect(grouped[0].active).toBeUndefined();
    expect(grouped[0].draw.cards[0].every((slot) => slot.present)).toBe(true);
    expect(input).toEqual(before);
  });
  it("never skips betting, round-end, draw or reveal steps, or merges across them", () => {
    const intermediates = ["action", "round-end", "draw", "show", "muck"] as const;
    for (const kind of intermediates) {
      const between: SingleDrawReplayStep = { ...deal(2), label: kind, draw: { ...deal(2).draw, kind } };
      const grouped = groupDealSteps([deal(1),between,deal(5)]);
      expect(grouped).toHaveLength(3);
      expect(grouped[1]).toBe(between);
    }
    expect(groupDealSteps([deal(1,"initial-deal"),deal(5,"draw-1")])).toHaveLength(2);
  });
  it("leaves community replay and its action/annotation indexes untouched", () => {
    const steps: ReplayStep[] = [
      { street: "preflop", label: "Blinds posted", pot: 3 },
      { street: "preflop", label: "BTN raises to $6", pot: 9, active: 0, action: "raise 6", actionIndex: 0, annotation: "Opening" },
      { street: "flop", label: "Flop", pot: 12, board: ["A♣","K♦","7♥"] },
    ];
    const grouped = groupDealSteps(steps);
    expect(grouped).toEqual(steps);
    expect(grouped.every((step,index) => step === steps[index])).toBe(true);
  });
});
