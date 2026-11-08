import type { ReplayStep } from "./hand";

function dealFamily(step: ReplayStep) {
  return step.draw?.kind === "deal" ? "draw"
    : step.drawmaha?.kind === "deal" ? "drawmaha"
      : step.stud?.kind === "deal" ? "stud" : null;
}

/** A complete deal is one navigation step. Keep its final validated snapshot;
 * betting, draw choices, replacements and reveals keep their own steps. */
export function groupDealSteps<T extends ReplayStep>(steps: readonly T[]): T[] {
  const grouped: T[] = [];
  for (const step of steps) {
    const family = dealFamily(step);
    if (!family) { grouped.push(step); continue; }
    const label = step.street === "initial-deal" || step.street === "third-street"
      ? "Starting hands dealt"
      : `${step.street[0].toUpperCase()}${step.street.slice(1).replaceAll("-", " ")} dealt`;
    const complete = { ...step, label, active: undefined };
    const previous = grouped.at(-1);
    if (previous && previous.street === step.street && dealFamily(previous) === family) grouped[grouped.length - 1] = complete;
    else grouped.push(complete);
  }
  return grouped;
}
