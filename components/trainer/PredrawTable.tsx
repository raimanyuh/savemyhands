"use client";

import type { CSSProperties } from "react";
import PlayingCard from "@/components/poker/PlayingCard";
import { BetBubble, DealerButtonChip, TableSurface } from "@/components/poker/table-pieces";
import { seatXY } from "@/components/poker/lib";
import { displayCard, positionOrder, scenarioPrompt, type Scenario } from "@/lib/trainer/predraw";

/** The bank specifies folds before hero, except for the known opener/limper.
 * Seats still to act remain live. This is a picture of the decision, not a
 * simulated hand, and does not assume chip amounts or opponent holdings. */
export function trainerSeats(scenario: Scenario) {
  const heroIndex = positionOrder.indexOf(scenario.heroPosition);
  return positionOrder.map((position, index) => ({
    position,
    visualIndex: (index - heroIndex + 6) % 6,
    state: position === scenario.heroPosition ? "hero" as const
      : position === scenario.openerPosition ? scenario.spotType === "facing_sb_limp" ? "limped" as const : "raised" as const
      : index < heroIndex ? "folded" as const : "waiting" as const,
  }));
}

const phoneSeats = [
  { left: 50, top: 91 }, { left: 15, top: 61 }, { left: 15, top: 31 },
  { left: 50, top: 10 }, { left: 85, top: 31 }, { left: 85, top: 61 },
];

function ChipStack({ amber = false }: { amber?: boolean }) {
  return <span aria-hidden="true" className="relative inline-block h-5 w-6 shrink-0">
    {[0, 1, 2].map((level) => <span key={level} className={`absolute left-0 h-2.5 w-6 rounded-[50%] border border-dashed shadow-sm ${amber ? "border-amber-100/70 bg-amber-600" : "border-emerald-100/70 bg-emerald-700"}`} style={{ bottom: level * 4 }} />)}
  </span>;
}

function OpponentCards({ position }: { position: string }) {
  return <div aria-label={`Five face-down cards at ${position}`} className="absolute bottom-full left-1/2 mb-2 h-[34px] w-[58px] -translate-x-1/2 md:h-12 md:w-20">
    <div aria-hidden="true" className="relative h-full w-full [--smh-u:0.5] md:[--smh-u:0.75]">
      {[0, 1, 2, 3, 4].map((index) => <div key={index} className="absolute top-0" style={{ left: `${index * 15}%`, transform: `rotate(${(index - 2) * 7}deg)`, transformOrigin: "center bottom" }}><PlayingCard faceDown size="sm" /></div>)}
    </div>
  </div>;
}

export default function PredrawTable({ scenario, answered = false }: { scenario: Scenario; answered?: boolean }) {
  const seats = trainerSeats(scenario);
  return <section aria-label="Six-handed poker table" className="px-3 pb-6 pt-12 md:px-10 md:pb-8">
    <h2 className="sr-only">{scenarioPrompt(scenario)}</h2>
    <div className="h-[440px] md:h-[390px] lg:h-[420px]">
      <TableSurface className="h-full" aspectRatio="auto">
        <div className="pointer-events-none absolute left-1/2 top-[45%] flex w-28 -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-2 text-center max-[359px]:w-[94px] md:w-48">
          <p className="text-[9px] font-semibold uppercase tracking-[0.12em] text-emerald-100/50 md:text-xs">2–7 Triple Draw</p>
          <div aria-hidden="true" className="flex items-end justify-center gap-1"><ChipStack /><ChipStack amber={scenario.spotType === "facing_rfi"} /><ChipStack /></div>
          <p className="text-[10px] font-medium text-emerald-50/80 md:text-sm">{scenario.spotType === "unopened" ? "Blinds posted" : scenario.spotType === "facing_rfi" ? "Raised pot" : "SB completed"}</p>
          <p className="text-[8px] uppercase tracking-[0.2em] text-emerald-100/40 md:text-[10px]">Pre-draw</p>
          {scenario.openerProfile === "loose_co" && <p className="rounded-md border border-amber-200/30 bg-zinc-950/75 px-2 py-1 text-[9px] font-semibold leading-relaxed text-amber-100 md:text-xs">Loose CO opener</p>}
        </div>
        {seats.map((seat) => {
          const hero = seat.state === "hero";
          const folded = seat.state === "folded";
          const opener = seat.state === "raised" || seat.state === "limped";
          const desktop = seatXY(seat.visualIndex, 6);
          const phone = phoneSeats[seat.visualIndex];
          const status = hero ? answered ? "Answered" : "Your turn" : folded ? "Folded" : seat.state === "raised" ? "Raised" : seat.state === "limped" ? "Limped" : "Waiting";
          return <div key={seat.position} data-trainer-position={seat.position} data-seat-state={seat.state} aria-label={`${seat.position}${hero ? " · You" : ""} · ${status}`}
            className="absolute z-10 left-[var(--phone-x)] top-[var(--phone-y)] -translate-x-1/2 -translate-y-1/2 md:left-[var(--seat-x)] md:top-[var(--seat-y)]"
            style={{ "--phone-x": `${phone.left}%`, "--phone-y": `${phone.top}%`, "--seat-x": `${desktop.left}%`, "--seat-y": `${desktop.top}%` } as CSSProperties}>
            {hero ? <div role="group" aria-label="Your five cards" className="absolute bottom-full left-1/2 mb-2 flex -translate-x-1/2 items-end gap-1 [--smh-u:0.78] min-[360px]:[--smh-u:0.88] md:gap-2 md:[--smh-u:1.05]">
              {scenario.cards.map((card) => {
                const visible = displayCard(card);
                return <div key={card} role="img" aria-label={visible.label}><PlayingCard rank={visible.rank} suit={visible.suit} /></div>;
              })}
            </div> : !folded ? <OpponentCards position={seat.position} /> : null}
            <div className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-center shadow-xl md:min-h-14 ${hero ? `w-28 border-emerald-300/70 bg-zinc-950 ${!answered ? "ring-2 ring-emerald-300/20 shadow-[0_0_30px_rgba(52,211,153,0.12)]" : ""}` : opener ? "w-20 border-amber-200/60 bg-zinc-950 md:w-28" : folded ? "w-20 border-white/5 bg-zinc-950/65 md:w-28" : "w-20 border-white/20 bg-zinc-950/95 md:w-28"}`}>
              <p className={`flex items-center justify-center gap-1.5 text-xs font-bold md:text-sm ${hero ? "text-emerald-100" : folded ? "text-zinc-500" : "text-zinc-100"}`}>
                {(seat.position === "SB" || seat.position === "BB") && <span aria-label={`${seat.position === "SB" ? "Small" : "Big"} blind posted`} className="size-2.5 rounded-full border border-dashed border-zinc-200 bg-zinc-500 shadow-sm" />}
                {seat.position}{hero && <span className="text-[9px] font-semibold uppercase tracking-wider text-emerald-300 md:text-[10px]">You</span>}
              </p>
              <p className={`flex items-center justify-center gap-1 text-[10px] font-medium md:text-xs ${hero ? "text-emerald-300" : opener ? "text-amber-200" : folded ? "text-zinc-600" : "text-zinc-400"}`}>
                {opener ? seat.state === "raised" ? "Opener" : "Limper" : status}
              </p>
            </div>
            {seat.position === "BTN" && <span aria-label="Dealer button at BTN" className={`absolute top-1.5 size-5 md:size-6 ${phone.left > 50 ? "-left-3" : "-right-3"}`}><DealerButtonChip seatPos={{ left: 50, top: 50 }} position={{ left: 50, top: 50 }} /></span>}
          </div>;
        })}
        {seats.filter((seat) => seat.state === "raised" || seat.state === "limped").map((seat) => {
          const desktop = seatXY(seat.visualIndex, 6);
          const phone = phoneSeats[seat.visualIndex];
          const rightSeat = phone.left > 50;
          const lowerSeat = seat.visualIndex === 1 || seat.visualIndex === 5;
          const action = seat.state === "raised" ? "Raise" : "Limp";
          // Keep the wager just inside its owner's plate, with the chip on
          // the seat-facing edge. Lower wagers stay above hero's card row.
          const phoneY = lowerSeat ? 63 : seat.visualIndex === 3 ? 21 : 27;
          const phoneX = phone.left === 50 ? "50%" : `calc(${phone.left}% ${rightSeat ? "-" : "+"} 81px)`;
          const desktopX = phone.left === 50 ? "50%" : `calc(${desktop.left}% ${rightSeat ? "-" : "+"} 101px)`;
          return <div key={seat.position} data-trainer-action={seat.position} aria-label={`${seat.position}: ${action}`}
            className={`pointer-events-none absolute z-20 left-[var(--action-phone-x)] top-[var(--action-phone-y)] [--smh-u:0.9] md:left-[var(--action-x)] md:top-[var(--action-y)] md:[--smh-u:1] ${rightSeat ? "[&>div]:flex-row-reverse" : ""}`}
            style={{ "--action-phone-x": phoneX, "--action-phone-y": `${phoneY}%`, "--action-x": desktopX, "--action-y": `${lowerSeat ? 55 : seat.visualIndex === 3 ? 22 : desktop.top + (50 - desktop.top) * .4}%` } as CSSProperties}>
            <BetBubble seatPos={{ left: 0, top: 0 }} t={0} label={action} showChip />
          </div>;
        })}
      </TableSurface>
    </div>
  </section>;
}
