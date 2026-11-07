import type { GameDefinition } from "@/components/poker/game-format";

/** Server-controlled release gate. Enable after applying migration 0005
 * and verifying authenticated save/reload/sharing in that environment. */
export function isStudHighEnabled(): boolean {
  return process.env.ENABLE_STUD_HIGH === "true";
}

export function isRazzEnabled(): boolean {
  return process.env.ENABLE_RAZZ === "true";
}

export function isStudHiloEnabled(): boolean {
  return process.env.ENABLE_STUD_HILO_8 === "true";
}

export function isStudVariantEnabled(variant: string): boolean {
  return variant === "STUD_HIGH" ? isStudHighEnabled() : variant === "RAZZ" ? isRazzEnabled() : variant === "STUD_HILO_8" ? isStudHiloEnabled() : false;
}

/** Badugi uses the existing schema and numeric results migration. */
export function isBadugiEnabled(): boolean {
  return process.env.ENABLE_BADUGI === "true";
}

export function isDrawmahaEnabled(): boolean {
  return process.env.ENABLE_DRAWMAHA_HIGH === "true";
}

export function isGameEnabled(game?: GameDefinition): boolean {
  if (game?.family === "draw" && game.variant === "BADUGI") return isBadugiEnabled();
  if (game?.family === "drawmaha") return isDrawmahaEnabled();
  return game?.family !== "stud" || isStudVariantEnabled(game.variant);
}
