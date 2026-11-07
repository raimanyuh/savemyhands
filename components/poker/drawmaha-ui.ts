import type { RecorderState } from "./engine";
import { initialDrawmahaState, setupDrawmaha, type DrawmahaState } from "./drawmaha-engine";

export type DrawmahaDraft = { state: DrawmahaState; name: string; date: string; venue: string; notes: string };
export function drawmahaDraftFromCommunity(source: RecorderState): DrawmahaDraft {
  const state = initialDrawmahaState({ playerCount: Math.min(7, source.playerCount), heroSeat: Math.min(source.heroPosition, 6), sb: source.sb, bb: source.bb });
  const players = state.players.map((player) => ({ ...player, name: source.players[player.seat === state.heroSeat ? source.heroPosition : player.seat]?.name ?? player.name, stack: source.players[player.seat === state.heroSeat ? source.heroPosition : player.seat]?.stack ?? player.stack }));
  return { state: { ...setupDrawmaha(state, { players }), history: [] }, name: source.handName, date: source.date, venue: source.venue, notes: source.notes };
}
export function drawmahaPhaseLabel(state: Pick<DrawmahaState, "phase" | "street">): string {
  if (state.phase === "discard") return "Draw choices";
  if (state.phase === "draw") return "Replacements";
  if (state.phase === "board") return `Deal ${state.street}`;
  if (state.phase === "betting") return state.street[0].toUpperCase() + state.street.slice(1);
  return state.phase[0].toUpperCase() + state.phase.slice(1);
}
