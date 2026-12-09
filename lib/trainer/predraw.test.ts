import { describe, expect, it } from "vitest";
import {
  actionLabels, answerScenario, chartReferences, defaultFilters, displayCard,
  filterOptions, getScenario, legalActions, matchingScenarios, newSession,
  normalizeFilters, pickScenario, positionOrder, predrawData, revealDiscussion,
  scenarioPrompt, spotTypes, startScenario,
} from "./predraw";

describe("Imported pre-draw scenario bank", () => {
  it("retains all 217 source scenarios and complete grading/reference contracts", () => {
    expect(predrawData.schemaVersion).toBe(1);
    expect(predrawData.scenarios).toHaveLength(217);
    expect(new Set(predrawData.scenarios.map((scenario) => scenario.id)).size).toBe(217);
    expect(predrawData.scenarios.filter((scenario) => scenario.grading === "graded")).toHaveLength(212);
    expect(predrawData.scenarios.filter((scenario) => scenario.grading === "discussion")).toHaveLength(5);
    expect(predrawData.scenarios.filter((scenario) => scenario.acceptedActions.length === 1 && scenario.acceptedActions[0] === "fold")).toHaveLength(53);
    for (const scenario of predrawData.scenarios) {
      expect(scenario.cards).toHaveLength(5);
      expect(new Set(scenario.cards).size).toBe(5);
      for (const card of scenario.cards) expect(displayCard(card).label).toMatch(/^[2-9TJQKA][♣♦♥♠]$/);
      expect(scenario.explanation.trim().length).toBeGreaterThan(0);
      const legal = legalActions(scenario);
      expect(scenario.acceptedActions.every((action) => legal.includes(action))).toBe(true);
      expect(scenario.acceptedActions.length > 0).toBe(scenario.grading === "graded");
      const references = chartReferences(scenario);
      expect(new Set(references.map((ref) => ref.id)).size).toBe(references.length);
      for (const { rule, filename } of references) {
        expect(filename).toMatch(/\.pdf$/);
        expect([1, 2]).toContain(rule.page);
      }
    }
  });
  it.each([
    ["unopened-utg-632-no-dead-2", "fold"],
    ["unopened-co-632", "raise"],
    ["unopened-sb-pair-55", "limp"],
    ["facing_rfi-hj-utg-742-unpaired", "call"],
    ["facing_rfi-hj-utg-742-paired", "three_bet"],
    ["facing_rfi-bb-co-loose-654", "call"],
    ["facing_sb_limp-bb-sb-63-unpaired", "check"],
  ] as const)("preserves the supplied betting answer for %s", (id, action) => {
    const response = answerScenario(startScenario(newSession(), id), action);
    expect(response).toMatchObject({ answered: 1, correct: 1, response: { action, outcome: "correct" } });
  });
  it("provides seat-specific legal actions without inventing an unopened BB or UTG facing a raise", () => {
    expect(legalActions(getScenario("unopened-sb-pair-55"))).toEqual(["fold", "limp", "raise"]);
    expect(legalActions(getScenario("unopened-co-632"))).toEqual(["fold", "raise"]);
    expect(legalActions(getScenario("facing_sb_limp-bb-sb-63-unpaired"))).toEqual(["check", "raise"]);
    expect(filterOptions({ ...defaultFilters, spotType: "unopened" }).heroPositions).not.toContain("BB");
    expect(filterOptions({ ...defaultFilters, spotType: "facing_rfi" }).heroPositions).not.toContain("UTG");
    expect(displayCard("Ts")).toEqual({ rank: "T", suit: "♠", label: "T♠" });
    expect(() => displayCard("10s")).toThrow("Invalid");
  });
});

describe("One-decision scoring", () => {
  it("grades every legal action against the curated accepted answers", () => {
    for (const scenario of predrawData.scenarios) {
      for (const action of legalActions(scenario)) {
        expect(actionLabels[action]).toBeTruthy();
        const result = answerScenario(startScenario(newSession(), scenario.id), action);
        if (scenario.grading === "discussion") {
          expect(result).toMatchObject({ answered: 0, correct: 0, discussions: 1, response: { outcome: "discussion" } });
        } else {
          const correct = scenario.acceptedActions.includes(action);
          expect(result).toMatchObject({ answered: 1, correct: correct ? 1 : 0, discussions: 0, response: { outcome: correct ? "correct" : "incorrect" } });
        }
      }
    }
  });
  it("awards credit for either accepted answer and cannot score one spot twice", () => {
    const id = "facing_rfi-bb-sb-bare-4";
    for (const action of ["call", "fold"] as const) {
      const first = answerScenario(startScenario(newSession(), id), action);
      expect(first.correct).toBe(1);
      expect(answerScenario(first, "three_bet")).toBe(first);
      const next = startScenario(first, "unopened-co-632");
      expect(answerScenario(next, "raise")).toMatchObject({ correct: 2, answered: 2 });
    }
  });
  it("allows discussion reveals without treating missing frequencies as mistakes", () => {
    const pending = startScenario(newSession(), "facing_rfi-sb-utg-pat-7-mix");
    const review = revealDiscussion(pending);
    expect(review).toMatchObject({ response: { action: null, outcome: "discussion" }, correct: 0, answered: 0, discussions: 1 });
    expect(revealDiscussion(review)).toBe(review);
    expect(answerScenario(review, "call")).toBe(review);
    const scored = startScenario(review, "unopened-co-632");
    expect(revealDiscussion(scored)).toBe(scored);
    expect(() => answerScenario(scored, "check")).toThrow("unavailable");
    expect(answerScenario(newSession(), "fold")).toEqual(newSession());
  });
});

describe("Drill selection", () => {
  it("keeps random practice graded and excludes the current spot without a retry loop", () => {
    const pool = matchingScenarios(defaultFilters);
    expect(pool).toHaveLength(212);
    expect(pool.every((scenario) => scenario.grading === "graded")).toBe(true);
    const a = pool[0], b = pool[1];
    expect(pickScenario([a, b], a.id, () => 0)?.id).toBe(b.id);
    expect(pickScenario([a, b], b.id, () => .999)?.id).toBe(a.id);
    expect(pickScenario([a], a.id)?.id).toBe(a.id);
    expect(pickScenario([], null)).toBeNull();
    expect(pool[0]).toBe(a);
  });
  it("offers only legal opener matchups and retains the loose-CO condition", () => {
    const filters = { ...defaultFilters, spotType: "facing_rfi" as const, heroPosition: "BB" as const, openerPosition: "CO" as const };
    const pool = matchingScenarios(filters);
    expect(pool).toHaveLength(15);
    expect(pool.filter((scenario) => scenario.openerProfile === "loose_co")).toHaveLength(7);
    expect(filterOptions({ ...filters, heroPosition: "HJ" }).openerPositions).toEqual(["UTG"]);
    expect(normalizeFilters({ ...filters, heroPosition: "HJ" })).toMatchObject({ heroPosition: "HJ", openerPosition: "all" });
    expect(scenarioPrompt(getScenario("facing_rfi-bb-co-loose-654"))).toContain("CO opens with a raise");
  });
  it("normalizes parent filter changes to a non-empty drill, including discussion-only practice", () => {
    expect(normalizeFilters({ ...defaultFilters, spotType: "facing_rfi", heroPosition: "UTG" })).toMatchObject({ heroPosition: "all" });
    const review = normalizeFilters({ ...defaultFilters, grading: "discussion", spotType: "facing_sb_limp", heroPosition: "BB", openerPosition: "SB" });
    expect(review).toEqual({ grading: "discussion", spotType: "all", heroPosition: "all", openerPosition: "all" });
    expect(matchingScenarios(review)).toHaveLength(5);
    for (const grading of ["graded", "discussion"] as const) {
      for (const spotType of ["all", ...spotTypes] as const) for (const heroPosition of ["all", ...positionOrder] as const) for (const openerPosition of ["all", ...positionOrder] as const) {
        const filters = normalizeFilters({ grading, spotType, heroPosition, openerPosition });
        expect(matchingScenarios(filters).length).toBeGreaterThan(0);
        const options = filterOptions(filters);
        if (filters.spotType !== "all") expect(options.spotTypes).toContain(filters.spotType);
        if (filters.heroPosition !== "all") expect(options.heroPositions).toContain(filters.heroPosition);
        if (filters.openerPosition !== "all") expect(options.openerPositions).toContain(filters.openerPosition);
      }
    }
  });
});
