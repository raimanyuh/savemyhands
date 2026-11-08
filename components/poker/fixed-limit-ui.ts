const money = (amount: number) => amount.toLocaleString("en-US", { maximumFractionDigits: 8 });

/** Distinguish a full fixed-limit wager from an all-in constrained by recorded chips. */
export function fixedLimitWagerLabel(verb: string, target: number, allIn: boolean): string {
  return `${verb}${allIn ? " all-in" : ""} to $${money(target)}`;
}
export function fixedLimitAllInHint(fullTarget: number, allInTarget: number): string {
  return `A full raise is to $${money(fullTarget)}. The recorded stack allows $${money(allInTarget)} all-in.`;
}
