import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import AppSectionTabs from "@/components/AppSectionTabs";
import { getScenario, predrawData, type Response } from "@/lib/trainer/predraw";
import PredrawTrainer, { PredrawQuestion } from "./PredrawTrainer";
import PredrawTable, { trainerSeats } from "./PredrawTable";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

function question(id: string, response: Response | null = null) {
  return renderToStaticMarkup(createElement(PredrawQuestion, { scenario: getScenario(id), response, onAnswer: () => {}, onReveal: () => {}, onNext: () => {} }));
}
describe("Pre-draw trainer presentation", () => {
  it("shows the five visible cards and betting context while withholding feedback", () => {
    const scenario = getScenario("facing_rfi-hj-utg-742-unpaired");
    const html = question(scenario.id);
    expect(html.match(/role="img"/g)).toHaveLength(5);
    expect(html).toContain("UTG opens with a raise");
    expect(html).toContain("You: ");
    expect(html).toContain("3-bet");
    expect(html).not.toContain(scenario.explanation);
    expect(html).not.toContain("Answer feedback");
    expect(html).not.toContain("Triple Draw Facing Open Ranges.pdf");
    expect(html).not.toContain("Chart action");
    expect(html).not.toContain("Discard");
    expect(html).not.toContain("Deal replacements");
    expect(html).not.toContain("Next spot");
  });
  it("exposes the loose-CO condition before the learner answers", () => {
    const html = question("facing_rfi-bb-co-loose-654");
    expect(html).toContain("Loose CO opener");
    expect(html).not.toContain("Chart reference");
  });
  it("only offers Check and Raise in the BB versus an SB limp", () => {
    const html = question("facing_sb_limp-bb-sb-63-unpaired");
    expect(html.match(/<button/g)).toHaveLength(2);
    expect(html).toContain("Check");
    expect(html).toContain("Raise");
    expect(html).not.toContain(">Fold<");
    expect(html).not.toContain(">Call<");
  });
  it("reveals multiple accepted actions and the real source citation only after an answer", () => {
    const html = question("facing_rfi-bb-sb-bare-4", { action: "fold", outcome: "correct" });
    expect(html).toContain("Correct");
    expect(html).toContain("Fold or Call");
    expect(html).toContain("Either earns credit");
    expect(html).toContain("Triple Draw Facing Open Ranges.pdf");
    expect(html).toContain("page 2");
    expect(html).toContain("BB versus SB raise");
    expect(html).toContain("Next spot");
    expect(html.match(/disabled=""/g)).toHaveLength(3);
  });
  it("keeps discussion feedback unscored and supports revealing without choosing", () => {
    const id = "facing_rfi-sb-utg-pat-7-mix";
    const pending = question(id);
    expect(pending).toContain("Unscored discussion");
    expect(pending).toContain("Reveal explanation");
    expect(pending).not.toContain(getScenario(id).explanation);
    const revealed = question(id, { action: null, outcome: "discussion" });
    expect(revealed).toContain("Discussion · not scored");
    expect(revealed).toContain(getScenario(id).explanation);
    expect(revealed).not.toContain("Not quite");
    expect(revealed).not.toContain("Chart action");
  });
  it("has a deterministic server render with a separate trainer tab and session score", () => {
    const html = renderToStaticMarkup(createElement(PredrawTrainer));
    expect(html).toContain("Start random spot");
    expect(html).toContain("212");
    expect(html).toContain("0 / 0");
    expect(html).not.toContain("Answer feedback");
    expect(html.match(/<a\b[^>]*aria-current="page"[^>]*>/)?.[0]).toContain('href="/dashboard/trainer"');
    const hands = renderToStaticMarkup(createElement(AppSectionTabs, { active: "hands" }));
    expect(hands.match(/<a\b[^>]*aria-current="page"[^>]*>/)?.[0]).toContain('href="/dashboard"');
  });
});

describe("Trainer table context", () => {
  it("folds only seats that acted before hero and keeps later players live", () => {
    const seats = trainerSeats(getScenario("unopened-co-632"));
    expect(Object.fromEntries(seats.map((seat) => [seat.position, seat.state]))).toEqual({ UTG: "folded", HJ: "folded", CO: "hero", BTN: "waiting", SB: "waiting", BB: "waiting" });
    const html = renderToStaticMarkup(createElement(PredrawTable, { scenario: getScenario("unopened-co-632") }));
    expect(html).not.toContain('aria-label="Five face-down cards at UTG"');
    expect(html).toContain('aria-label="Five face-down cards at BTN"');
    expect(html).toContain('aria-label="Small blind posted"');
    expect(html).toContain('aria-label="Big blind posted"');
  });
  it("shows the opener or limper with folds around them, rather than folding future seats", () => {
    const raise = predrawData.scenarios.find((scenario) => scenario.heroPosition === "SB" && scenario.openerPosition === "CO")!;
    expect(Object.fromEntries(trainerSeats(raise).map((seat) => [seat.position, seat.state]))).toEqual({ UTG: "folded", HJ: "folded", CO: "raised", BTN: "folded", SB: "hero", BB: "waiting" });
    const limp = getScenario("facing_sb_limp-bb-sb-63-unpaired");
    expect(Object.fromEntries(trainerSeats(limp).map((seat) => [seat.position, seat.state]))).toEqual({ UTG: "folded", HJ: "folded", CO: "folded", BTN: "folded", SB: "limped", BB: "hero" });
  });
  it("rotates every hero to the bottom while the dealer stays at BTN and cards remain reviewable", () => {
    for (const scenario of predrawData.scenarios) {
      const seats = trainerSeats(scenario);
      expect(seats).toHaveLength(6);
      expect(new Set(seats.map((seat) => seat.visualIndex)).size).toBe(6);
      expect(seats.find((seat) => seat.position === scenario.heroPosition)).toMatchObject({ visualIndex: 0, state: "hero" });
    }
    for (const position of predrawData.positionOrder) {
      const scenario = predrawData.scenarios.find((spot) => spot.heroPosition === position)!;
      const html = renderToStaticMarkup(createElement(PredrawTable, { scenario, answered: true }));
      expect(html.match(/aria-label="Dealer button at BTN"/g)).toHaveLength(1);
      expect(html.match(/role="img"/g)).toHaveLength(5);
      expect(html).toContain(`aria-label="${position} · You · Answered"`);
      expect(html).not.toContain("Your turn");
    }
  });
});
