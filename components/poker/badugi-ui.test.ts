import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import DrawTable from "./DrawTable";
import VerticalDrawFelt from "@/components/mobile/VerticalDrawFelt";
import DrawFormatSettings from "./DrawFormatSettings";
import { initialSingleDrawState } from "./single-draw-engine";
import { drawRankLabel } from "./single-draw-ui";
import type { DrawReplayCard } from "./single-draw-replay";

const holding = ["A♠", "A♥", "2♠", "3♦"];
const visible: DrawReplayCard[] = holding.map((card) => ({ present: true, visibility: "up", card }));
describe("Badugi responsive presentation", () => {
  it.each([DrawTable, VerticalDrawFelt])("renders four stable hero slots and anonymous four-card opponents", (Component) => {
    const players = initialSingleDrawState({ variant: "BADUGI", playerCount: 8 }).players;
    const cards = Object.fromEntries(players.map((player) => [player.seat, player.seat === 0 ? visible : Array.from({ length: 4 }, (): DrawReplayCard => ({ present: true, visibility: "down" }))]));
    const html = renderToStaticMarkup(createElement(Component, { variant: "BADUGI", players, heroSeat: 0, cards, pot: 0, round: "Draw 1", selected: [1] }));
    expect(html).toContain("Fixed-limit");
    expect(html).toContain("Badugi");
    expect(html).not.toContain("2–7");
    expect(html).toContain("3-card 3-2-A");
    expect((html.match(/aria-label="Hidden card"/g) ?? []).length).toBe(28);
  });
  it("never derives an opponent rank label from downcards or incomplete slots", () => {
    expect(drawRankLabel("BADUGI", visible)).toBe("3-card 3-2-A");
    expect(drawRankLabel("BADUGI", visible.map((slot) => ({ ...slot, visibility: "down" })))).toBeUndefined();
    expect(drawRankLabel("BADUGI", visible.map((slot, index) => index === 2 ? { ...slot, present: false } : slot))).toBeUndefined();
    expect(drawRankLabel("2-7_TRIPLE_DRAW", visible)).toBeUndefined();
  });
  it("only offers Badugi when enabled and explains the fixed-limit four-card rules", () => {
    const state = initialSingleDrawState();
    const hidden = renderToStaticMarkup(createElement(DrawFormatSettings, { state, onChange: () => {} }));
    expect(hidden).not.toContain('value="BADUGI"');
    const enabled = renderToStaticMarkup(createElement(DrawFormatSettings, { state: initialSingleDrawState({ variant: "BADUGI" }), enableBadugi: true, onChange: () => {} }));
    expect(enabled).toContain("Four cards");
    expect(enabled).toContain("three draws");
    expect(enabled).not.toContain('aria-label="Bet cap"');
    expect(enabled).not.toContain("Uncapped when a round starts heads-up");
  });
});
