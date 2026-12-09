import rawData from "./data/triple-draw-predraw.json";

export type Position = "UTG" | "HJ" | "CO" | "BTN" | "SB" | "BB";
export type SpotType = "unopened" | "facing_rfi" | "facing_sb_limp";
export type TrainerAction = "fold" | "raise" | "limp" | "call" | "three_bet" | "check";
export type Grading = "graded" | "discussion";
export type Scenario = {
  id: string;
  spotType: SpotType;
  heroPosition: Position;
  openerPosition: Position | null;
  openerProfile: "chart_baseline" | "loose_co" | null;
  cards: string[];
  grading: Grading;
  acceptedActions: TrainerAction[];
  keepRanks: string[] | null;
  drawCount: number | null;
  explanation: string;
  sourceRuleId: string;
};
export type ChartRule = { sourceId: string; page: number; section: string; guidance: Record<string, string>; referencedRuleIds: string[] };
type Dataset = {
  schemaVersion: number;
  positionOrder: Position[];
  legalActionsBySpot: Record<SpotType, TrainerAction[]>;
  legalActionOverrides: { spotType: SpotType; heroPosition: Position; actions: TrainerAction[] }[];
  scenarios: Scenario[];
  rules: Record<string, ChartRule>;
  sources: Record<string, { filename: string; sha256: string }>;
  notation: Record<string, string>;
  referenceNotes: string[];
};

// The supplied, curated bank is the answer key. Chart shorthand is not a
// strategy evaluator for arbitrary hands. Its integrity is checked in tests.
export const predrawData = rawData as Dataset;
export const positionOrder = predrawData.positionOrder;
export const spotTypes: SpotType[] = ["unopened", "facing_rfi", "facing_sb_limp"];
export const actionLabels: Record<TrainerAction, string> = { fold: "Fold", raise: "Raise", limp: "Limp", call: "Call", three_bet: "3-bet", check: "Check" };
export const spotLabels: Record<SpotType, string> = { unopened: "Unopened pot", facing_rfi: "Facing an opening raise", facing_sb_limp: "BB versus SB limp" };
const byId = new Map(predrawData.scenarios.map((scenario) => [scenario.id, scenario]));

export function getScenario(id: string): Scenario {
  const scenario = byId.get(id);
  if (!scenario) throw new Error("Unknown trainer scenario");
  return scenario;
}

export function legalActions(scenario: Scenario): TrainerAction[] {
  return predrawData.legalActionOverrides.find((override) => override.spotType === scenario.spotType && override.heroPosition === scenario.heroPosition)?.actions
    ?? predrawData.legalActionsBySpot[scenario.spotType];
}

export type DrillFilters = { grading: Grading; spotType: SpotType | "all"; heroPosition: Position | "all"; openerPosition: Position | "all" };
export const defaultFilters: DrillFilters = { grading: "graded", spotType: "all", heroPosition: "all", openerPosition: "all" };

/** Hierarchical choices prevent impossible matchups when a parent filter changes. */
export function normalizeFilters(filters: DrillFilters): DrillFilters {
  const next = { ...filters };
  const graded = predrawData.scenarios.filter((scenario) => scenario.grading === next.grading);
  if (next.spotType !== "all" && !graded.some((scenario) => scenario.spotType === next.spotType)) next.spotType = "all";
  const spots = graded.filter((scenario) => next.spotType === "all" || scenario.spotType === next.spotType);
  if (next.heroPosition !== "all" && !spots.some((scenario) => scenario.heroPosition === next.heroPosition)) next.heroPosition = "all";
  const heroes = spots.filter((scenario) => next.heroPosition === "all" || scenario.heroPosition === next.heroPosition);
  if (next.spotType !== "facing_rfi" || !heroes.some((scenario) => scenario.openerPosition === next.openerPosition)) next.openerPosition = "all";
  return next;
}

export function filterOptions(filters: DrillFilters) {
  const graded = predrawData.scenarios.filter((scenario) => scenario.grading === filters.grading);
  const spots = graded.filter((scenario) => filters.spotType === "all" || scenario.spotType === filters.spotType);
  const heroes = spots.filter((scenario) => filters.heroPosition === "all" || scenario.heroPosition === filters.heroPosition);
  return {
    spotTypes: spotTypes.filter((spot) => graded.some((scenario) => scenario.spotType === spot)),
    heroPositions: positionOrder.filter((position) => spots.some((scenario) => scenario.heroPosition === position)),
    openerPositions: filters.spotType === "facing_rfi" ? positionOrder.filter((position) => heroes.some((scenario) => scenario.openerPosition === position)) : [],
  };
}

export function matchingScenarios(filters: DrillFilters): Scenario[] {
  return predrawData.scenarios.filter((scenario) => scenario.grading === filters.grading
    && (filters.spotType === "all" || scenario.spotType === filters.spotType)
    && (filters.heroPosition === "all" || scenario.heroPosition === filters.heroPosition)
    && (filters.spotType !== "facing_rfi" || filters.openerPosition === "all" || scenario.openerPosition === filters.openerPosition));
}

/** Choose only from the supplied pool, with no immediate repeat if possible. */
export function pickScenario(pool: readonly Scenario[], previousId: string | null, random: () => number = Math.random): Scenario | null {
  if (!pool.length) return null;
  const choices = pool.length > 1 ? pool.filter((scenario) => scenario.id !== previousId) : pool;
  return choices[Math.min(choices.length - 1, Math.max(0, Math.floor(random() * choices.length)))];
}

export type Response = { action: TrainerAction | null; outcome: "correct" | "incorrect" | "discussion" };
export type Session = { currentId: string | null; response: Response | null; answered: number; correct: number; discussions: number };
export function newSession(): Session { return { currentId: null, response: null, answered: 0, correct: 0, discussions: 0 }; }
export function startScenario(session: Session, id: string): Session {
  getScenario(id);
  return { ...session, currentId: id, response: null };
}
export function answerScenario(session: Session, action: TrainerAction): Session {
  if (!session.currentId || session.response) return session;
  const scenario = getScenario(session.currentId);
  if (!legalActions(scenario).includes(action)) throw new Error("Action is unavailable in this spot");
  const outcome = scenario.grading === "discussion" ? "discussion" : scenario.acceptedActions.includes(action) ? "correct" : "incorrect";
  return { ...session, response: { action, outcome },
    answered: session.answered + (outcome === "discussion" ? 0 : 1),
    correct: session.correct + (outcome === "correct" ? 1 : 0),
    discussions: session.discussions + (outcome === "discussion" ? 1 : 0) };
}
export function revealDiscussion(session: Session): Session {
  if (!session.currentId || session.response) return session;
  if (getScenario(session.currentId).grading !== "discussion") return session;
  return { ...session, response: { action: null, outcome: "discussion" }, discussions: session.discussions + 1 };
}

export function scenarioPrompt(scenario: Scenario): string {
  if (scenario.spotType === "unopened") return `Everyone folds to you in the ${scenario.heroPosition}.`;
  if (scenario.spotType === "facing_sb_limp") return "Everyone folds to the SB, who completes. You’re in the BB.";
  return `${scenario.openerPosition} opens with a raise. Action folds to you in the ${scenario.heroPosition}.`;
}

export function displayCard(card: string) {
  const suits: Record<string, string> = { c: "♣", d: "♦", h: "♥", s: "♠" };
  if (!/^[2-9TJQKA][cdhs]$/.test(card)) throw new Error("Invalid trainer card");
  return { rank: card[0], suit: suits[card[1]], label: card[0] + suits[card[1]] };
}

export function chartReferences(scenario: Scenario): { id: string; rule: ChartRule; filename: string }[] {
  const seen = new Set<string>();
  const references: { id: string; rule: ChartRule; filename: string }[] = [];
  function add(id: string) {
    if (seen.has(id)) return;
    seen.add(id);
    const rule = predrawData.rules[id];
    references.push({ id, rule, filename: predrawData.sources[rule.sourceId].filename });
    rule.referencedRuleIds.forEach(add);
  }
  add(scenario.sourceRuleId);
  return references;
}
