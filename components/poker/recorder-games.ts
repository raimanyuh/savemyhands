import { initialState, reducer, type GameType, type RecorderState } from "./engine";
import type { DrawVariant, StudVariant } from "./game-format";
import type { SingleDrawState } from "./single-draw-engine";
import type { StudState } from "./stud-engine";
import type { DrawmahaState } from "./drawmaha-engine";
import { singleDrawDraftFromCommunity, type SingleDrawDraft } from "./single-draw-ui";
import { studDraftFromCommunity, type StudDraft } from "./stud-ui";
import { drawmahaDraftFromCommunity, type DrawmahaDraft } from "./drawmaha-ui";

export type RecorderGame = GameType | DrawVariant | StudVariant | "DRAWMAHA_HIGH";
export type GameAvailability = { enableBadugi?: boolean; enableDrawmaha?: boolean; enableStud?: boolean; enableRazz?: boolean; enableStudHilo?: boolean };
export type RecorderGameOption = { value: RecorderGame; label: string; group: string; enabledBy?: keyof GameAvailability };
const games: readonly RecorderGameOption[] = [
  { value: "NLHE", label: "Hold’em · No limit", group: "Community cards" },
  { value: "PLO4", label: "4-Card Omaha · Pot limit", group: "Community cards" },
  { value: "PLO5", label: "5-Card Omaha · Pot limit", group: "Community cards" },
  { value: "2-7_SINGLE_DRAW", label: "2–7 Single Draw · No limit", group: "Draw" },
  { value: "2-7_TRIPLE_DRAW", label: "2–7 Triple Draw · Fixed limit", group: "Draw" },
  { value: "BADUGI", label: "Badugi · Fixed limit", group: "Draw", enabledBy: "enableBadugi" },
  { value: "DRAWMAHA_HIGH", label: "5-Card Drawmaha Hi · Fixed limit", group: "Board + draw", enabledBy: "enableDrawmaha" },
  { value: "STUD_HIGH", label: "Seven-Card Stud High · Fixed limit", group: "Stud", enabledBy: "enableStud" },
  { value: "RAZZ", label: "Razz · Fixed limit", group: "Stud", enabledBy: "enableRazz" },
  { value: "STUD_HILO_8", label: "Stud Hi/Lo 8 · Fixed limit", group: "Stud", enabledBy: "enableStudHilo" },
];
export function recorderGameOptions(availability: GameAvailability = {}): RecorderGameOption[] {
  return games.filter((game) => !game.enabledBy || availability[game.enabledBy]);
}
export function isCommunityGame(game: RecorderGame): game is GameType { return game === "NLHE" || game === "PLO4" || game === "PLO5"; }
export function isDrawGame(game: RecorderGame): game is DrawVariant { return game === "BADUGI" || game === "2-7_SINGLE_DRAW" || game === "2-7_TRIPLE_DRAW"; }
export function isStudGame(game: RecorderGame): game is StudVariant { return game === "STUD_HIGH" || game === "RAZZ" || game === "STUD_HILO_8"; }
export type RecorderGameNavigation = {
  gameOptions?: readonly RecorderGameOption[];
  onSelectGame?: (game: RecorderGame, setup: RecorderState) => void;
  initialSetupOpen?: boolean;
};
export type RecorderDraft =
  | { family: "community"; state: RecorderState }
  | { family: "draw"; draft: SingleDrawDraft }
  | { family: "stud"; draft: StudDraft }
  | { family: "drawmaha"; draft: DrawmahaDraft };

/** Cross-family switches share setup data, never a previous game's cards or action history. */
export function setupFromNative(state: SingleDrawState | StudState | DrawmahaState, details: { name: string; notes: string; venue: string; date: string }): RecorderState {
  if (state.phase !== "setup") throw new Error("Game selection is locked during play");
  const base = initialState(state.playerCount);
  const sb = "smallBet" in state ? state.smallBet / 2 : state.sb;
  const bb = "smallBet" in state ? state.smallBet : state.bb;
  return { ...base, heroPosition: state.heroSeat, sb, bb,
    handName: details.name, notes: details.notes, venue: details.venue, date: details.date,
    players: state.players.map((player) => ({ seat: player.seat, name: player.name, stack: player.stack, cards: player.seat === state.heroSeat ? [null,null] : null })) };
}
export function recorderDraftForGame(game: RecorderGame, setup: RecorderState): RecorderDraft {
  if (setup.phase !== "setup") throw new Error("Game selection is locked during play");
  if (isCommunityGame(game)) return { family: "community", state: reducer(setup, { type: "setGameType", gameType: game }) };
  if (isDrawGame(game)) return { family: "draw", draft: singleDrawDraftFromCommunity(setup, game) };
  if (isStudGame(game)) return { family: "stud", draft: studDraftFromCommunity(setup, game) };
  return { family: "drawmaha", draft: drawmahaDraftFromCommunity(setup) };
}
