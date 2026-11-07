import type { DrawmahaAward } from "./drawmaha-engine";
import { formatStudAmount as amount } from "./stud-ui";

export default function DrawmahaAwards({ awards, positions }: { awards?: DrawmahaAward[]; positions?: string[] }) {
  if (!awards?.length) return null;
  const indexes = [...new Set(awards.map((award) => award.potIndex))];
  return <section aria-label="Omaha and draw payouts" className="rounded-xl border border-emerald-400/20 bg-emerald-500/5 p-3 text-xs flex flex-col gap-3">
    <h3 className="text-sm font-semibold text-emerald-200">Omaha / Draw payouts</h3>
    {indexes.map((index) => {
      const portions = awards.filter((award) => award.potIndex === index);
      return <div key={index} className="flex flex-col gap-2">
        <p className="text-zinc-400">{indexes.length === 1 ? "Pot" : index === 0 ? "Main pot" : `Side pot ${index}`} · ${amount(portions.reduce((sum, award) => sum + award.amount, 0))}</p>
        {portions.map((award) => <div key={award.portion} className="flex flex-wrap justify-between gap-x-4 gap-y-1">
          <span className="text-zinc-300">{award.portion === "omaha" ? "Omaha high" : award.portion === "draw" ? "Five-card high" : "Uncontested"} · ${amount(award.amount)}</span>
          <span className="text-emerald-200 tabular-nums">{award.winners.map((seat) => `${positions?.[seat] ?? `S${seat + 1}`} +$${amount(award.amount / award.winners.length)}`).join(" · ")}</span>
        </div>)}
      </div>;
    })}
  </section>;
}
