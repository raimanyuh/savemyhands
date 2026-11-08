/** Cross-field setup checks run when recording starts, so fields can be edited in either order. */
export function blindSetupError(sb: number, bb: number): string | null {
  if (![sb, bb].every(Number.isFinite) || sb <= 0 || bb <= 0) return "Small and big blinds must be positive numbers.";
  if (bb < sb) return "Big blind must be at least the small blind.";
  return null;
}

export function playersWithStartingStack<P extends { stack: number }>(players: readonly P[], stack: number): P[] {
  if (!Number.isFinite(stack) || stack <= 0) throw new Error("Starting stack must be positive");
  return players.map((player) => ({ ...player, stack }));
}
