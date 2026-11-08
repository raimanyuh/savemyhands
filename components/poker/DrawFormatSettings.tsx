"use client";

import { isFixedLimitDraw } from "./game-format";
import type { SingleDrawState } from "./single-draw-engine";

export default function DrawFormatSettings({ state }: { state: SingleDrawState }) {
  return <div className="flex flex-col gap-3">
    {state.variant === "BADUGI" && <p className="text-xs text-zinc-400">Four cards · three draws · aces low. More usable cards win first, then compare highest cards downward. No repeated rank or suit.</p>}
    {isFixedLimitDraw(state.variant) && <div className="rounded-lg border border-white/10 p-3 flex flex-col gap-3">
      <p className="text-xs text-emerald-200">${state.bb} bets before/after draw 1 · ${state.bb * 2} after draws 2 and 3</p>
    </div>}
  </div>;
}
