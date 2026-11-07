import type { SavedHand } from "@/components/poker/hand";
import { derivePotType } from "@/components/poker/hand";
import { buildDrawmahaTimeline, drawmahaFolded, drawmahaResult, type DrawmahaState } from "@/components/poker/drawmaha-engine";
import { drawmahaToReplay } from "@/components/poker/drawmaha-replay";
import { POSITION_NAMES } from "@/components/poker/lib";

export type BuildDrawmahaHandArgs = { state: DrawmahaState; name?: string; date: string; venue?: string; notes?: string };
export function buildDrawmahaHand(args: BuildDrawmahaHandArgs): Omit<SavedHand, "id"> {
  const { state } = args;
  const result = drawmahaResult(state);
  if (!result.resolved) throw new Error("Finish the hand and show or muck every live hand; every pot needs an eligible shown winner");
  const date = new Date(`${args.date}T12:00:00`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(args.date) || !Number.isFinite(date.getTime()) || date.getFullYear() !== Number(args.date.slice(0, 4)) || date.getMonth() + 1 !== Number(args.date.slice(5, 7)) || date.getDate() !== Number(args.date.slice(8, 10))) throw new Error("Hand date must be a valid YYYY-MM-DD date");
  const timeline = buildDrawmahaTimeline(state);
  const actions = timeline.flatMap((event) => event.type === "action" ? [{ street: event.round as "preflop" | "flop" | "turn" | "river", seat: event.seat, action: event.action, amount: event.amount }] : []);
  const folded = drawmahaFolded(state);
  const notes = args.notes?.trim() || undefined, venue = args.venue?.trim() || undefined;
  const payload: Omit<SavedHand, "id"> = { name: args.name?.trim() || "Untitled hand", date: date.toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "2-digit" }),
    stakes: `${state.bb}/${state.bb * 2} FL`, loc: venue || "—", positions: POSITION_NAMES[state.playerCount][state.heroSeat],
    multiway: state.playerCount - state.events.filter((event) => event.type === "action" && event.round === "preflop" && event.action === "fold").length > 2,
    board: Array.from({ length: 5 }, (_, index) => state.board[index] ?? "—"), type: derivePotType(actions), tags: [], fav: false,
    result: (result.winnings[state.heroSeat] ?? 0) - (result.committed[state.heroSeat] ?? 0), notes,
    _full: { schemaVersion: 2, game: { family: "drawmaha", variant: "DRAWMAHA_HIGH", bettingStructure: "FL" }, drawRules: { ...state.limitRules }, timeline,
      players: state.players.map((player) => ({ ...player, cards: player.seat === state.heroSeat ? [...player.cards!] : !folded.includes(player.seat) && !state.muckedSeats.includes(player.seat) && state.shownCards[player.seat] ? [...state.shownCards[player.seat]] : null })),
      // Compatibility containers are not read by the native replay adapter.
      actions: [], board: [...state.board], sb: state.sb, bb: state.bb, playerCount: state.playerCount, heroPosition: state.heroSeat,
      straddleOn: false, straddleAmt: 0, notes, venue, date: args.date, muckedSeats: [...state.muckedSeats] } };
  drawmahaToReplay({ ...payload, id: "pending" });
  return payload;
}
