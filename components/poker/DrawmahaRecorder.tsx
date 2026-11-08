"use client";

import GameSelector from "./GameSelector";
import { setupFromNative, type RecorderGameNavigation } from "./recorder-games";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, FileText, RotateCcw, Settings } from "lucide-react";
import { Shell, Header } from "@/components/Shell";
import { Button } from "@/components/ui/button";
import { fixedLimitWagerLabel, fixedLimitAllInHint } from "./fixed-limit-ui";
import { Input } from "@/components/ui/input";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { useIsMobile } from "@/lib/use-is-mobile";
import { useIsSideLayout } from "@/lib/use-is-side-layout";
import { startRouteProgress } from "@/lib/route-progress";
import { buildAndSaveDrawmahaHand } from "@/lib/recorder/save-hand";
import { buildDrawmahaHand } from "@/lib/recorder/drawmaha-hand";
import VerticalDrawFelt, { MobileDrawCards } from "@/components/mobile/VerticalDrawFelt";
import { CardPickerSheet } from "@/components/mobile/CardPickerSheet";
import DrawTable from "./DrawTable";
import DrawmahaAwards from "./DrawmahaAwards";
import StartingStacks from "./StartingStacks";
import NumericInput from "./NumericInput";
import { CardRow } from "./CardPicker";
import { POSITION_NAMES } from "./lib";
import { formatStudAmount as money } from "./stud-ui";
import { singleDrawSizing } from "./single-draw-ui";
import { drawmahaPhaseLabel, type DrawmahaDraft } from "./drawmaha-ui";
import {
  advanceDrawmaha, setAllDrawmahaStacks, declareDrawmahaDraw, dealDrawmahaBoard, deriveDrawmahaBetting,
  drawmahaCards, drawmahaChoices, drawmahaCommitted, drawmahaFolded, drawmahaLimitView,
  drawmahaNextSeat, drawmahaResult, muckDrawmahaCards, recordDrawmahaAction,
  replaceDrawmahaCards, setupDrawmaha, showDrawmahaCards, startDrawmaha,
  undoDrawmaha, unavailableDrawmahaCards, type DrawmahaState,
} from "./drawmaha-engine";

const primary = "h-11 bg-emerald-500 text-zinc-950 hover:bg-emerald-400 font-semibold";
const blank = (count: number) => Array<string | null>(count).fill(null);

/** Staged input: cancelling never commits part of a board, reveal or draw. */
function CardsEditor({ initial, used, title, mobile, confirmLabel, onConfirm, onCancel }: {
  initial: (string | null)[]; used: Set<string>; title: string; mobile: boolean; confirmLabel: string;
  onConfirm: (cards: string[]) => void; onCancel?: () => void;
}) {
  const [cards, setCards] = useState(initial);
  const [slot, setSlot] = useState<number | null>(null);
  const unavailable = new Set(used);
  cards.forEach((card, index) => { if (card && (mobile ? index !== slot : true)) unavailable.add(card); });
  return <div className="flex flex-col gap-3">
    <p className="text-sm text-zinc-300">{title}</p>
    <div className="flex justify-center py-2">{mobile
      ? <MobileDrawCards slots={cards.map((card) => ({ present: !!card, visibility: "up", ...(card ? { card } : {}) }))} labelPrefix="Entered card" onSlot={setSlot} />
      : <CardRow cards={cards} size="sm" used={unavailable} autoAdvanceCount={cards.length} ariaLabelPrefix="Entered card" highlight
        onPick={(index, card) => setCards((current) => current.map((value, i) => i === index ? card : value))}
        onClear={(card) => setCards((current) => current.map((value) => value === card ? null : value))} />}</div>
    <div className="flex gap-2">{onCancel && <Button variant="outline" onClick={onCancel}>Cancel</Button>}<Button className={`flex-1 ${primary}`} disabled={cards.some((card) => !card)} onClick={() => onConfirm(cards as string[])}>{confirmLabel}</Button></div>
    {mobile && <CardPickerSheet open={slot !== null} title={`${title} · card ${(slot ?? 0) + 1} of ${cards.length}`} used={unavailable} onClose={() => setSlot(null)} onPick={(card) => {
      if (slot === null) return;
      const next = cards.map((value, index) => index === slot ? card : value);
      setCards(next);
      const empty = next.findIndex((value) => !value);
      setSlot(cards[slot] || empty < 0 ? null : empty);
    }} />}
  </div>;
}

export default function DrawmahaRecorder({ initialDraft, gameOptions, onSelectGame, initialSetupOpen = false }: { initialDraft: DrawmahaDraft } & RecorderGameNavigation) {
  const { isMobile } = useIsMobile();
  const side = useIsSideLayout();
  const router = useRouter(), toast = useToast(), confirm = useConfirm();
  const [state, setState] = useState(initialDraft.state);
  const [name, setName] = useState(initialDraft.name), [notes, setNotes] = useState(initialDraft.notes);
  const [venue, setVenue] = useState(initialDraft.venue), [date, setDate] = useState(initialDraft.date);
  const [selected, setSelected] = useState<number[]>([]), [editingSeat, setEditingSeat] = useState<number | null>(null);
  const [playerSeat, setPlayerSeat] = useState<number | null>(null);
  const [heroSlot, setHeroSlot] = useState<number | null>(null), [reshuffle, setReshuffle] = useState(false);
  const [setupOpen, setSetupOpen] = useState(initialSetupOpen), [detailsOpen, setDetailsOpen] = useState(false), [logOpen, setLogOpen] = useState(false);
  const [saving, startSave] = useTransition();
  const setup = state.phase === "setup", finished = state.phase === "showdown" || state.phase === "done";
  const editedPlayer = playerSeat === null ? undefined : state.players[playerSeat];
  const betting = deriveDrawmahaBetting(state), drawSeat = drawmahaNextSeat(state);
  const active = betting?.activeSeat ?? drawSeat;
  const positions = POSITION_NAMES[state.playerCount], folded = drawmahaFolded(state);
  const committed = drawmahaCommitted(state), pot = Object.values(committed).reduce((sum, amount) => sum + amount, 0);
  const cards = drawmahaCards(state), result = drawmahaResult(state);
  const heroCards = state.players[state.heroSeat].cards!;
  const heroDiscarding = state.phase === "discard" && drawSeat === state.heroSeat;
  const label = drawmahaPhaseLabel(state);
  const sizing = betting ? singleDrawSizing({ ...drawmahaLimitView(state), history: [] }, betting) : null;
  const resolution = useMemo(() => {
    if (!finished) return { payload: null, reason: "Finish the hand before saving." };
    try { return { payload: buildDrawmahaHand({ state, name, notes, venue, date }), reason: "" }; }
    catch (error) { return { payload: null, reason: error instanceof Error ? error.message : "Resolve every pot." }; }
  }, [finished, state, name, notes, venue, date]);
  const apply = (update: (current: DrawmahaState) => DrawmahaState) => {
    if (saving) return false;
    try { setState(update(state)); setSelected([]); setEditingSeat(null); setHeroSlot(null); setReshuffle(false); return true; }
    catch (error) { toast.error(error instanceof Error ? error.message : "Could not record that action."); return false; }
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z" && !(event.target as HTMLElement | null)?.closest("input, textarea, [contenteditable='true']")) {
        event.preventDefault();
        if (!saving) { setState((current) => undoDrawmaha(current)); setSelected([]); setEditingSeat(null); setHeroSlot(null); setReshuffle(false); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [saving]);
  const save = () => {
    if (!resolution.payload || editingSeat !== null || saving) return;
    startSave(async () => {
      try { const saved = await buildAndSaveDrawmahaHand({ state, name, notes, venue, date }); startRouteProgress(); router.push(`/hand/${saved.id}`); }
      catch (error) { toast.error(error instanceof Error ? error.message : "Could not save the hand. Try again."); }
    });
  };
  const leave = () => confirm({ title: "Leave without saving?", message: "Your in-progress recording will be lost.", confirmLabel: "Leave", destructive: true });
  const changeSetup = (patch: Parameters<typeof setupDrawmaha>[1]) => apply((current) => setupDrawmaha(current, patch));
  const toggleCard = (index: number) => setSelected((current) => current.includes(index) ? current.filter((value) => value !== index) : [...current, index].sort((a, b) => a - b));
  const labels = Object.fromEntries((state.phase === "discard" || state.phase === "draw" ? drawmahaChoices(state) : []).map((choice) => [choice.seat, choice.count ? `Draw ${choice.count}` : "Pat"]));
  if (betting) for (const event of state.events.filter((event) => event.type === "action" && event.round === state.street)) {
    if (event.type === "action" && event.action === "check") labels[event.seat] = "check";
    else if ("seat" in event) delete labels[event.seat];
  }
  const setupBody = <div className="flex flex-col gap-4">
    <GameSelector value="DRAWMAHA_HIGH" options={gameOptions} onChange={(game) => onSelectGame?.(game, setupFromNative(state, { name, notes, venue, date }))} />
    <p className="text-xs text-emerald-200">Fixed-limit Drawmaha Hi · five hole cards · one draw after flop betting.</p>
    <p className="text-xs text-zinc-400">Half the pot: Omaha high, using exactly two final hole cards and three board cards. Half: five-card high, using your entire final hand.</p>
    <div className="grid grid-cols-2 gap-3">
      <label className="text-xs text-zinc-400">Players<select aria-label="Players" value={state.playerCount} onChange={(event) => changeSetup({ playerCount: Number(event.target.value), heroSeat: Math.min(state.heroSeat, Number(event.target.value) - 1) })} className="mt-1 h-11 w-full rounded-md border border-white/15 bg-zinc-900 px-2">{[2,3,4,5,6,7].map((count) => <option key={count}>{count}</option>)}</select></label>
      <label className="text-xs text-zinc-400">Hero position<select aria-label="Hero position" value={state.heroSeat} onChange={(event) => changeSetup({ heroSeat: Number(event.target.value) })} className="mt-1 h-11 w-full rounded-md border border-white/15 bg-zinc-900 px-2">{positions.map((position, seat) => <option key={seat} value={seat}>{position}</option>)}</select></label>
      <label className="text-xs text-zinc-400">Small blind<NumericInput aria-label="Small blind" value={state.sb} min={0.01} step="any" onCommit={(sb) => changeSetup({ sb })} /></label>
      <label className="text-xs text-zinc-400">Big blind<NumericInput aria-label="Big blind" value={state.bb} min={0.01} step="any" onCommit={(bb) => changeSetup({ bb })} /></label>
    </div>
    <p className="text-xs text-zinc-400">${money(state.bb)} bets preflop/flop · ${money(state.bb * 2)} turn/river.</p>
    <StartingStacks value={state.players[state.heroSeat].stack} onApply={(stack) => apply((current) => setAllDrawmahaStacks(current, stack))} />
    <p className="text-xs text-zinc-500">{isMobile ? "Tap" : "Click"} a player on the table to edit their name or stack.</p>
  </div>;
  const details = <div className="flex flex-col gap-3">
    <label className="text-xs text-zinc-400">Name<Input aria-label="Hand name" value={name} disabled={saving} onChange={(event) => setName(event.target.value)} /></label>
    <label className="text-xs text-zinc-400">Notes<textarea aria-label="Notes" className="w-full rounded-md border border-white/15 p-3 mt-1 text-sm" rows={3} value={notes} disabled={saving} onChange={(event) => setNotes(event.target.value)} /></label>
    <label className="text-xs text-zinc-400">Venue<Input aria-label="Venue" value={venue} disabled={saving} onChange={(event) => setVenue(event.target.value)} /></label>
    <label className="text-xs text-zinc-400">Date<Input aria-label="Hand date" type="date" value={date} disabled={saving} onChange={(event) => setDate(event.target.value)} /></label>
  </div>;
  const phaseControls = setup ? <><p className="text-sm text-zinc-400">Enter your five starting cards, then start the hand.</p><Button className={primary} disabled={heroCards.some((card) => !card)} onClick={() => apply(startDrawmaha)}>Start hand</Button></>
    : betting ? !betting.roundClosed ? <>
      <p className="text-xs text-zinc-400">${money(betting.limitBet!)} fixed bets</p>
      <div className="grid grid-cols-2 gap-2"><Button variant="outline" className="h-11 text-rose-300" onClick={() => apply((current) => recordDrawmahaAction(current, { seat: betting.activeSeat!, action: "fold" }))}>Fold</Button><Button variant="outline" className="h-11" onClick={() => apply((current) => recordDrawmahaAction(current, { seat: betting.activeSeat!, action: betting.canCheck ? "check" : "call" }))}>{betting.canCheck ? "Check" : `Call $${money(sizing!.call)}`}</Button></div>
      <Button className={primary} disabled={!sizing!.canRaise} onClick={() => apply((current) => recordDrawmahaAction(current, { seat: betting.activeSeat!, action: betting.lastBet ? "raise" : "bet", amount: sizing!.minimum }))}>{fixedLimitWagerLabel(betting.lastBet ? "Raise" : "Bet", sizing!.minimum, sizing!.isAllIn)}</Button>
      {sizing!.canRaise && sizing!.minimum < betting.minRaise && <p className="text-xs text-amber-200">{fixedLimitAllInHint(betting.minRaise, sizing!.minimum)}</p>}
    </> : <Button className={primary} onClick={() => apply(advanceDrawmaha)}>{betting.handOver ? "Confirm result" : state.street === "preflop" ? "Deal flop" : state.street === "flop" ? "Choose discards" : state.street === "turn" ? "Deal river" : "Go to showdown"}</Button>
    : state.phase === "board" ? <CardsEditor key={`board-${state.street}-${state.history.length}`} mobile={isMobile} initial={blank(state.street === "flop" ? 3 : 1)} title={`Deal ${state.street}`} used={unavailableDrawmahaCards(state)} confirmLabel={`Confirm ${state.street}`} onConfirm={(cards) => apply((current) => dealDrawmahaBoard(current, cards))} />
    : state.phase === "discard" ? drawSeat === null ? <Button className={primary} onClick={() => apply(advanceDrawmaha)}>{drawmahaChoices(state).some((choice) => choice.count > 0) ? "Deal replacements" : "Deal turn"}</Button>
      : drawSeat === state.heroSeat ? <><p className="text-sm text-zinc-300">{isMobile ? "Tap" : "Click"} your cards to discard. Keep {5 - selected.length} · draw {selected.length}.</p><Button className={primary} onClick={() => apply((current) => declareDrawmahaDraw(current, { seat: current.heroSeat, count: selected.length, discardIndexes: selected }))}>{selected.length ? `Discard ${selected.length}` : "Stand pat"}</Button></>
        : <><p className="text-xs text-zinc-400">How many cards did this player discard?</p><div className="grid grid-cols-3 gap-2">{[0,1,2,3,4,5].map((count) => <Button className="h-11" variant="outline" key={count} onClick={() => apply((current) => declareDrawmahaDraw(current, { seat: drawSeat, count }))}>{count ? `Draw ${count}` : "Stand pat"}</Button>)}</div><p className="text-xs text-zinc-500">Only the public count is recorded. Replacements follow all draw choices.</p></>
    : state.phase === "draw" ? drawSeat === null ? <Button className={primary} onClick={() => apply(advanceDrawmaha)}>Deal turn</Button>
      : <><Button className="h-11" variant="outline" aria-pressed={reshuffle} onClick={() => setReshuffle(!reshuffle)}>{reshuffle ? "Reshuffle recorded" : "Deck was reshuffled"}</Button><p className="text-[11px] text-zinc-500">Only if observed before these replacements. Held/board cards and this player’s discards stay out.</p>
        {drawSeat === state.heroSeat ? <CardsEditor key={`replace-${state.history.length}-${reshuffle}`} mobile={isMobile} initial={blank(drawmahaChoices(state).find((choice) => choice.seat === state.heroSeat)!.count)} title="Hero replacements" used={unavailableDrawmahaCards(state, undefined, reshuffle)} confirmLabel="Confirm replacements" onConfirm={(replacementCards) => apply((current) => replaceDrawmahaCards(current, { seat: current.heroSeat, replacementCards, reshuffleBefore: reshuffle }))} />
          : <Button className={primary} onClick={() => apply((current) => replaceDrawmahaCards(current, { seat: drawSeat, reshuffleBefore: reshuffle }))}>Deal {drawmahaChoices(state).find((choice) => choice.seat === drawSeat)!.count} replacements</Button>}</>
    : finished ? <>
      {editingSeat !== null ? <CardsEditor key={`show-${editingSeat}-${state.history.length}`} mobile={isMobile} initial={state.shownCards[editingSeat] ?? blank(5)} title={`${positions[editingSeat]} shows five cards`} used={unavailableDrawmahaCards(state, editingSeat)} confirmLabel="Confirm show" onCancel={() => setEditingSeat(null)} onConfirm={(cards) => apply((current) => showDrawmahaCards(current, editingSeat, cards))} />
        : state.phase === "showdown" && state.players.filter((player) => !folded.includes(player.seat)).map((player) => <div key={player.seat} className="flex items-center gap-2 text-xs"><div className="flex-1"><p>{positions[player.seat]}</p><p className="text-zinc-500">{state.muckedSeats.includes(player.seat) ? "Mucked" : player.seat === state.heroSeat || state.shownCards[player.seat] ? "Shown" : "Undecided"}</p></div>{player.seat !== state.heroSeat && <Button className="h-11" variant="outline" onClick={() => setEditingSeat(player.seat)}>Show cards</Button>}<Button className="h-11" variant="ghost" onClick={() => apply((current) => muckDrawmahaCards(current, player.seat, !current.muckedSeats.includes(player.seat)))}>{state.muckedSeats.includes(player.seat) ? "Undo muck" : "Muck"}</Button></div>)}
      {resolution.payload && editingSeat === null ? <><p className="text-sm text-emerald-300">Hero result: {resolution.payload.result >= 0 ? "+" : "−"}${money(Math.abs(resolution.payload.result))}</p><DrawmahaAwards awards={result.awards} positions={positions} /></> : <p className="text-xs text-zinc-500">{editingSeat !== null ? "Confirm or cancel the shown hand before saving." : resolution.reason}</p>}
      <Button className={primary} disabled={!resolution.payload || editingSeat !== null} onClick={save}>{saving ? "Saving…" : "Save & replay"}</Button>
    </> : null;
  const heroUsed = unavailableDrawmahaCards(state);
  if (heroSlot !== null && heroCards[heroSlot]) heroUsed.delete(heroCards[heroSlot]!);
  const content = <div className={`w-full mx-auto flex flex-col ${isMobile ? "gap-2" : "max-w-[1600px] p-6 gap-4"}`}>
    {!isMobile && <Input aria-label="Hand name" className="text-xl font-semibold border-transparent px-0 max-w-lg" value={name} disabled={saving} onChange={(event) => setName(event.target.value)} />}
    <div className={`flex items-center gap-2 relative z-30 ${isMobile ? "px-3 py-2" : "flex-wrap"}`}>
      {setup && <Button variant="outline" className="h-9" onClick={() => setSetupOpen(!setupOpen)} disabled={saving}><Settings size={14} />{isMobile ? "Setup" : "Stakes & seats"}</Button>}
      <span className="text-xs text-emerald-300">{isMobile ? label : `Drawmaha Hi · $${money(state.bb)}/$${money(state.bb * 2)} FL · ${state.playerCount}-handed · ${label}`}</span>
      <div className="flex-1" /><Button variant="ghost" className="h-9" onClick={() => setLogOpen(!logOpen)}>Log {state.events.filter((event) => event.type === "action" || event.type === "draw-choice").length}</Button>
      {setupOpen && setup && !isMobile && <div role="dialog" aria-label="Drawmaha setup" className="absolute left-0 top-full mt-2 w-[430px] max-w-[90vw] max-h-[75vh] overflow-y-auto p-4 rounded-xl border border-white/15 bg-zinc-950 shadow-2xl"><Button variant="ghost" className="mb-3" onClick={() => setSetupOpen(false)}>Close setup</Button>{setupBody}</div>}
    </div>
    <fieldset disabled={saving} className={`flex gap-5 items-start min-w-0 ${!isMobile && side ? "flex-row" : "flex-col"}`}>
      <div className={isMobile ? "px-2 w-full" : "flex-1 min-w-0 w-full pt-7 pb-4"} style={isMobile ? { height: Math.max(state.playerCount >= 6 ? 500 : 440, 0), minHeight: "calc(100dvh - 300px)" } : undefined}>
        {isMobile ? <VerticalDrawFelt gameLabel="Fixed-limit Drawmaha Hi" board={state.board} players={state.players} heroSeat={state.heroSeat} cards={cards} pot={pot} round={label} active={active} committed={committed} bets={betting?.bets} folded={folded} mucked={state.muckedSeats} labels={state.phase === "discard" || state.phase === "draw" ? labels : undefined} selected={selected} discarding={heroDiscarding} onHeroCardSlot={setup ? setHeroSlot : heroDiscarding ? toggleCard : undefined} onEditSeat={setup ? setPlayerSeat : undefined} />
          : <DrawTable gameLabel="Fixed-limit Drawmaha Hi" board={state.board} players={state.players} heroSeat={state.heroSeat} cards={cards} pot={pot} round={label} active={active} committed={committed} bets={betting?.bets} folded={folded} mucked={state.muckedSeats} labels={labels} selected={selected} onToggleHero={heroDiscarding ? toggleCard : undefined}
            onEditPlayer={setup ? (seat, patch) => changeSetup({ players: state.players.map((player) => player.seat === seat ? { ...player, ...patch } : player) }) : undefined}
            heroCards={setup ? <CardRow cards={heroCards} used={unavailableDrawmahaCards(state)} autoAdvanceCount={5} ariaLabelPrefix="Hero card" highlight onPick={(index, card) => changeSetup({ cards: heroCards.map((value, i) => i === index ? card : value) })} onClear={(card) => changeSetup({ cards: heroCards.map((value) => value === card ? null : value) })} /> : undefined} />}
      </div>
      <div className={`flex flex-col gap-4 ${isMobile ? "w-full px-3 pb-6" : side ? "w-[360px] shrink-0" : "w-full max-w-3xl self-center"}`}>
        <section aria-label="Hand controls" className={`flex flex-col gap-3 ${isMobile ? "" : "p-4 rounded-xl border border-white/10 bg-zinc-950/40"}`}>
          <div className="flex justify-between items-center"><h2 className="text-sm font-semibold">{active !== null ? `${positions[active]}${state.players[active].name ? ` · ${state.players[active].name}` : ""} ${state.phase === "discard" ? "to discard" : state.phase === "draw" ? "to draw" : "to act"}` : label}</h2><Button variant="ghost" className="h-11" disabled={!state.history.length} onClick={() => apply(undoDrawmaha)}><RotateCcw size={14} />Undo</Button></div>
          {phaseControls}
        </section>
        {!isMobile && <section className="rounded-xl border border-white/10 p-4">{details}</section>}
      </div>
    </fieldset>
    {logOpen && <section aria-label="Hand log" className="p-4 rounded-xl border border-white/10 text-xs flex flex-col gap-2">{state.events.filter((event) => event.type !== "deal").map((event) => <p key={event.id} className="text-zinc-400">{event.round} · {"seat" in event ? positions[event.seat] : "Board"} {event.type === "action" ? `${event.action}${event.amount !== undefined ? ` to $${money(event.amount)}` : ""}` : event.type === "draw-choice" ? event.count ? `discards ${event.count}` : "stands pat" : event.type === "draw" ? `draws ${event.count}` : event.type === "board" ? event.cards.join(" ") : "posts blind"}</p>)}</section>}
    {isMobile && <><BottomSheet open={setupOpen && setup} onOpenChange={setSetupOpen} title="Drawmaha setup" cancelLabel="Done"><div className="p-4">{setupBody}</div></BottomSheet><BottomSheet open={detailsOpen} onOpenChange={setDetailsOpen} title="Hand details" cancelLabel="Done"><div className="p-4">{details}</div></BottomSheet>
      <BottomSheet open={!!editedPlayer && setup} onOpenChange={(open) => { if (!open) setPlayerSeat(null); }} title={`${positions[playerSeat ?? 0]} player`} cancelLabel="Done">
        {editedPlayer && <div className="p-4 flex flex-col gap-4">
          <label className="text-xs text-zinc-400">Name<Input aria-label="Player name" className="h-11" value={editedPlayer.name} disabled={saving} onChange={(event) => changeSetup({ players: state.players.map((player) => player.seat === playerSeat ? { ...player, name: event.target.value } : player) })} /></label>
          <label className="text-xs text-zinc-400">Starting stack<NumericInput aria-label="Player starting stack" className="h-11" value={editedPlayer.stack} disabled={saving} min={0.01} step="any" onCommit={(stack) => changeSetup({ players: state.players.map((player) => player.seat === playerSeat ? { ...player, stack } : player) })} /></label>
        </div>}
      </BottomSheet>
      <CardPickerSheet open={heroSlot !== null && setup} title={`Hero card ${(heroSlot ?? 0) + 1} of 5`} used={heroUsed} onClose={() => setHeroSlot(null)} onPick={(card) => {
        if (heroSlot === null) return;
        const next = heroCards.map((value, index) => index === heroSlot ? card : value);
        if (apply((current) => setupDrawmaha(current, { cards: next }))) setHeroSlot(heroCards[heroSlot] || next.every(Boolean) ? null : next.findIndex((value) => !value));
      }} /></>}
  </div>;
  return isMobile ? <div className="min-h-[100dvh] bg-background text-zinc-100"><header className="h-14 px-2 flex items-center gap-2 border-b border-white/10"><Button variant="ghost" size="icon" aria-label="Back to dashboard" onClick={async () => { if (await leave()) { startRouteProgress(); router.push("/dashboard"); } }}><ChevronLeft size={22} /></Button><button className="flex-1 min-w-0 text-left" aria-label="Edit hand details" onClick={() => setDetailsOpen(true)}><p className="text-sm font-semibold truncate">{name || "Untitled hand"}</p><p className="text-[10px] text-emerald-300">Drawmaha Hi · ${money(state.bb)}/${money(state.bb * 2)} FL</p></button><Button variant="ghost" size="icon" aria-label="Notes and hand details" onClick={() => setDetailsOpen(true)}><FileText size={18} /></Button></header>{content}</div>
    : <Shell header={<Header title="" back="Dashboard" backHref="/dashboard" onBack={leave} right={<><span className="text-xs text-zinc-500">draft · {label}</span><Button className={primary} disabled={!resolution.payload || editingSeat !== null || saving} onClick={save}>{saving ? "Saving…" : "Save hand"}</Button></>} />}>{content}</Shell>;
}
