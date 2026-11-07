import { describe, expect, it } from "vitest";
import { compareBadugi, determineBadugiWinners, evaluateBadugi } from "./badugi-eval";

describe("Badugi evaluation", () => {
  it("recognizes the wheel and ignores straights", () => {
    expect(evaluateBadugi(["A♠", "2♥", "3♦", "4♣"])).toMatchObject({ count: 4, tiebreak: [4, 3, 2, 1], description: "4-card 4-3-2-A Badugi" });
  });
  it("prefers card count before ranks", () => {
    const four = evaluateBadugi(["K♠", "Q♥", "J♦", "T♣"]);
    const three = evaluateBadugi(["A♠", "2♥", "3♦", "3♣"]);
    const two = evaluateBadugi(["A♠", "2♥", "A♦", "2♣"]);
    const one = evaluateBadugi(["A♠", "2♠", "3♠", "4♠"]);
    expect([four, three, two, one].map((score) => score.count)).toEqual([4, 3, 2, 1]);
    expect(compareBadugi(four, three)).toBeGreaterThan(0);
    expect(compareBadugi(three, two)).toBeGreaterThan(0);
    expect(compareBadugi(two, one)).toBeGreaterThan(0);
  });
  it.each([
    [["6♠", "4♥", "2♦", "A♣"], ["6♥", "4♠", "3♣", "2♦"]],
    [["7♠", "4♥", "2♦", "2♣"], ["7♥", "5♠", "A♣", "A♦"]],
  ])("compares equal-sized hands highest rank downward", (a, b) => {
    expect(compareBadugi(evaluateBadugi(a), evaluateBadugi(b))).toBeGreaterThan(0);
  });
  it("finds the best subset when duplicate ranks and suits interact", () => {
    expect(evaluateBadugi(["A♠", "A♥", "2♠", "3♦"])).toMatchObject({ count: 3, tiebreak: [3, 2, 1], cardIndexes: [1, 2, 3] });
    expect(evaluateBadugi(["A♠", "2♠", "3♥", "3♦"])).toMatchObject({ count: 2, tiebreak: [3, 1] });
  });
  it("does not break a tie with unused cards or suits", () => {
    const a = ["A♠", "2♥", "3♦", "7♠"];
    const b = ["A♥", "2♠", "3♣", "3♥"];
    expect(determineBadugiWinners([{ seat: 0, cards: a }, { seat: 2, cards: b }]).winners).toEqual([0, 2]);
  });
  it("handles all one-suit and all one-rank holdings", () => {
    expect(evaluateBadugi(["K♠", "A♠", "3♠", "8♠"])).toMatchObject({ count: 1, tiebreak: [1] });
    expect(evaluateBadugi(["A♠", "A♥", "A♦", "A♣"])).toMatchObject({ count: 1, tiebreak: [1] });
  });
  it("supports the best four of five and explicit ace-high scoring for future Badeucy", () => {
    const nut = ["2♠", "3♥", "4♦", "5♣", "7♣"];
    const ace = ["A♠", "3♥", "4♦", "5♣", "7♣"];
    expect(evaluateBadugi(nut, "high")).toMatchObject({ count: 4, tiebreak: [5, 4, 3, 2] });
    expect(evaluateBadugi(ace, "high").tiebreak).toEqual([14, 5, 4, 3]);
    expect(compareBadugi(evaluateBadugi(nut, "high"), evaluateBadugi(ace, "high"))).toBeGreaterThan(0);
    expect(compareBadugi(evaluateBadugi(ace), evaluateBadugi(nut))).toBeGreaterThan(0);
  });
  it("is invariant to card order and suit renaming", () => {
    const cards = ["A♠", "A♥", "2♠", "3♦"];
    const score = evaluateBadugi(cards);
    for (const permutation of [cards.slice().reverse(), [cards[2], cards[0], cards[3], cards[1]], ["A♦", "A♣", "2♦", "3♥"]]) {
      expect(compareBadugi(evaluateBadugi(permutation), score)).toBe(0);
    }
  });
  it.each([
    ["A♠", "2♥", "3♦"], ["A♠", "2♥", "3♦", "4♣", "5♣", "6♠"],
    ["A♠", "A♠", "3♦", "4♣"], ["As", "2♥", "3♦", "4♣"], ["1♠", "2♥", "3♦", "4♣"],
  ])("rejects invalid holdings %#", (...cards) => {
    expect(() => evaluateBadugi(cards)).toThrow();
  });
});
