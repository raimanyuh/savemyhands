"use client";

import { useId } from "react";
import { recorderGameOptions, type RecorderGame, type RecorderGameOption } from "./recorder-games";

export default function GameSelector({ value, options = recorderGameOptions(), onChange, disabled = false }: {
  value: RecorderGame; options?: readonly RecorderGameOption[]; onChange: (game: RecorderGame) => void; disabled?: boolean;
}) {
  const id = useId();
  const groups = [...new Set(options.map((game) => game.group))];
  return <div className="flex flex-col gap-1.5 min-w-0">
    <label htmlFor={id} className="text-xs font-medium text-zinc-300">Game</label>
    <select id={id} aria-label="Game" className="h-11 w-full min-w-0 rounded-lg border border-emerald-400/35 bg-zinc-900 px-3 text-sm text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/50 disabled:opacity-50" value={value} disabled={disabled} onChange={(event) => onChange(event.target.value as RecorderGame)}>
      {groups.map((group) => <optgroup key={group} label={group}>{options.filter((game) => game.group === group).map((game) => <option key={game.value} value={game.value}>{game.label}</option>)}</optgroup>)}
    </select>
    <p className="text-[11px] leading-relaxed text-zinc-500">Seats, stacks and details carry over. Starting cards reset between game families.</p>
  </div>;
}
