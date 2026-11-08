"use client";

import { isFixedLimitDraw } from "./game-format";
import type { SingleDrawState } from "./single-draw-engine";
import type { changeSingleDrawSetup } from "./single-draw-ui";

export default function DrawFormatSettings({ state, onChange, enableBadugi = false }: {
  state: SingleDrawState; enableBadugi?: boolean; onChange: (patch: Parameters<typeof changeSingleDrawSetup>[1]) => void;
}) {
  return <div className="flex flex-col gap-3">
    <label className="text-xs text-zinc-400">Format<select aria-label="Draw format" value={state.variant} onChange={(event) => onChange({ variant: event.target.value as SingleDrawState["variant"] })} className="mt-1 h-11 w-full rounded-md border border-white/15 bg-zinc-900 px-2 text-zinc-100">
      <option value="2-7_SINGLE_DRAW">No-limit 2–7 Single Draw</option>
      <option value="2-7_TRIPLE_DRAW">Fixed-limit 2–7 Triple Draw</option>
      {(enableBadugi || state.variant === "BADUGI") && <option value="BADUGI">Fixed-limit Badugi</option>}
    </select></label>
    {state.variant === "BADUGI" && <p className="text-xs text-zinc-400">Four cards · three draws · aces low. More usable cards win first, then compare highest cards downward. No repeated rank or suit.</p>}
    {isFixedLimitDraw(state.variant) && <div className="rounded-lg border border-white/10 p-3 flex flex-col gap-3">
      <p className="text-xs text-emerald-200">${state.bb} bets before/after draw 1 · ${state.bb * 2} after draws 2 and 3</p>
    </div>}
  </div>;
}
