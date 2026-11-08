"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import NumericInput from "./NumericInput";

/** Keep the entered amount local until the user explicitly applies it to the table. */
export default function StartingStacks({ value, onApply }: { value: number; onApply: (stack: number) => boolean | void }) {
  const [amount, setAmount] = useState(value);
  const [applied, setApplied] = useState(false);
  const valid = Number.isFinite(amount) && amount > 0;
  return <div className="flex flex-col gap-2">
    <label className="text-xs text-zinc-400" htmlFor="table-starting-stack">Starting stack</label>
    <div className="flex items-center gap-2">
      <NumericInput id="table-starting-stack" aria-label="Starting stack for all players" className="h-11 min-w-0 flex-1" value={amount} min={0.01} step="any" onCommit={(stack) => { setAmount(stack); setApplied(false); }} />
      <Button type="button" variant="outline" className="h-11 shrink-0" disabled={!valid} onClick={() => { if (onApply(amount) !== false) setApplied(true); }}>{applied ? "Applied to all" : "Apply to all"}</Button>
    </div>
    {!valid && <p className="text-xs text-amber-200">Enter a positive starting stack.</p>}
  </div>;
}
