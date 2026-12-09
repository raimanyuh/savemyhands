"use client";

import { useState } from "react";
import { ArrowRight, Check, ChevronRight, GraduationCap, RotateCcw, Shuffle, SlidersHorizontal, X } from "lucide-react";
import AppSectionTabs from "@/components/AppSectionTabs";
import { Header, Shell } from "@/components/Shell";
import { Button } from "@/components/ui/button";
import PlayingCard from "@/components/poker/PlayingCard";
import {
  actionLabels, answerScenario, chartReferences, defaultFilters, displayCard,
  filterOptions, getScenario, legalActions, matchingScenarios, newSession,
  normalizeFilters, pickScenario, positionOrder, revealDiscussion, scenarioPrompt,
  spotLabels, startScenario, type DrillFilters, type Response, type Scenario, type TrainerAction,
} from "@/lib/trainer/predraw";

const primary = "min-h-12 bg-emerald-400 text-zinc-950 hover:bg-emerald-300 font-semibold";
const selectClass = "mt-2 h-11 w-full min-w-0 rounded-lg border border-white/15 bg-zinc-900 px-3 text-sm text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300";

function Feedback({ scenario, response }: { scenario: Scenario; response: Response }) {
  const references = chartReferences(scenario);
  const source = references[0];
  const correct = response.outcome === "correct";
  const discussion = response.outcome === "discussion";
  return <section aria-label="Answer feedback" className={`rounded-xl border p-4 sm:p-5 ${discussion ? "border-amber-300/25 bg-amber-300/5" : correct ? "border-emerald-300/25 bg-emerald-300/5" : "border-rose-300/25 bg-rose-300/5"}`}>
    <div role="status" aria-live="polite">
      <h3 className={`flex items-center gap-2 font-semibold ${discussion ? "text-amber-200" : correct ? "text-emerald-200" : "text-rose-200"}`}>
        {discussion ? <GraduationCap size={19} /> : correct ? <Check size={19} /> : <X size={19} />}
        {discussion ? "Discussion · not scored" : correct ? "Correct" : "Not quite"}
      </h3>
      {response.action && <p className="mt-2 text-sm text-zinc-300">Your choice: <strong className="text-zinc-100">{actionLabels[response.action]}</strong></p>}
      {!discussion && <p className="mt-1 text-sm text-zinc-300">{scenario.acceptedActions.length > 1 ? "Accepted actions" : "Chart action"}: <strong className="text-zinc-100">{scenario.acceptedActions.map((action) => actionLabels[action]).join(" or ")}</strong>{scenario.acceptedActions.length > 1 ? ". Either earns credit." : "."}</p>}
    </div>
    <p className="mt-4 text-sm leading-relaxed text-zinc-200">{scenario.explanation}</p>
    <p className="mt-4 text-xs leading-relaxed text-zinc-400">Source: {source.filename} · page {source.rule.page} · {source.rule.section}</p>
    <details className="mt-4 border-t border-white/10 pt-3">
      <summary className="cursor-pointer text-sm text-emerald-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300">Chart reference</summary>
      <div className="mt-4 flex flex-col gap-5 text-xs leading-relaxed text-zinc-400">
        {references.map(({ id, rule, filename }, index) => <div key={id}>
          <h4 className="font-semibold text-zinc-200">{index ? "Related guidance: " : ""}{rule.section}{rule.section === "MP" ? " (HJ in six-handed play)" : ""}</h4>
          <p className="mt-1 text-zinc-500">{filename} · page {rule.page}</p>
          <dl className="mt-2 flex flex-col gap-2">{Object.entries(rule.guidance).map(([label, guidance]) => <div key={label}><dt className="inline font-medium text-zinc-300">{label.replaceAll("_", " ")}: </dt><dd className="inline">{guidance}</dd></div>)}</dl>
        </div>)}
        <p>d1, d2, d3 and d4 describe the number of cards drawn. (P) means an extra card pairing a kept rank; (PP) means two paired ranks. These are chart notes for the pre-draw decision.</p>
      </div>
    </details>
  </section>;
}

/** One spot has one answer. There are no draw controls or later betting rounds. */
export function PredrawQuestion({ scenario, response, onAnswer, onReveal, onNext }: {
  scenario: Scenario; response: Response | null; onAnswer: (action: TrainerAction) => void; onReveal: () => void; onNext: () => void;
}) {
  const actions = legalActions(scenario);
  return <section aria-label="Pre-draw scenario" className="flex min-w-0 flex-col gap-5">
    <div className="overflow-hidden rounded-2xl border border-white/10 bg-zinc-950/70">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3 sm:px-6">
        <span className="text-xs font-medium text-zinc-400">{spotLabels[scenario.spotType]}</span>
        <span className="rounded-md bg-emerald-300/10 px-2 py-1 text-xs font-semibold text-emerald-200">You: {scenario.heroPosition}</span>
      </div>
      <div className="flex flex-col gap-6 px-3 py-6 sm:px-6 sm:py-8" style={{ background: "radial-gradient(ellipse at 50% 35%, oklch(0.25 0.055 155 / 0.45), transparent 75%)" }}>
        <div aria-label="Table positions" className="mx-auto grid w-full max-w-md grid-cols-6 gap-1 sm:gap-2">
          {positionOrder.map((position) => <div key={position} className={`rounded-lg border py-2 text-center text-[11px] sm:text-xs ${position === scenario.heroPosition ? "border-emerald-300/40 bg-emerald-300/10 font-semibold text-emerald-200" : position === scenario.openerPosition ? "border-amber-200/25 bg-amber-200/5 text-amber-100" : "border-white/5 text-zinc-600"}`}>{position}</div>)}
        </div>
        <div className="mx-auto max-w-lg text-center">
          <h2 className="text-base font-medium leading-relaxed text-zinc-100 sm:text-lg">{scenarioPrompt(scenario)}</h2>
          {scenario.openerProfile === "loose_co" && <p className="mt-3 inline-flex rounded-md border border-amber-200/25 bg-amber-200/10 px-3 py-1.5 text-xs font-semibold text-amber-100">Loose CO opener</p>}
        </div>
        <div role="group" aria-label="Your five cards" className="flex items-center justify-center gap-1.5 [--smh-u:0.85] sm:gap-3 sm:[--smh-u:1.15]">
          {scenario.cards.map((card) => {
            const visible = displayCard(card);
            return <div key={card} role="img" aria-label={visible.label}><PlayingCard rank={visible.rank} suit={visible.suit} /></div>;
          })}
        </div>
        <p className="text-center text-xs text-zinc-500">Six-handed · Fixed limit · Pre-draw</p>
      </div>
      <div className="border-t border-white/10 p-4 sm:p-6">
        <p className="mb-3 text-sm font-medium text-zinc-200">What is your pre-draw action?</p>
        {scenario.grading === "discussion" && <p className="mb-4 text-xs leading-relaxed text-amber-200/80">Unscored discussion. Choose an action or reveal the explanation.</p>}
        <div className={`grid gap-2 ${actions.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
          {actions.map((action) => {
            const selected = response?.action === action;
            const accepted = response && scenario.acceptedActions.includes(action);
            return <Button key={action} type="button" variant="outline" disabled={!!response} aria-pressed={selected} onClick={() => onAnswer(action)}
              className={`min-h-12 text-sm font-semibold disabled:opacity-100 ${selected ? response.outcome === "incorrect" ? "border-rose-300/50 bg-rose-300/10 text-rose-200" : response.outcome === "discussion" ? "border-amber-300/50 bg-amber-300/10 text-amber-200" : "border-emerald-300/50 bg-emerald-300/10 text-emerald-200" : accepted ? "border-emerald-300/30 text-emerald-200" : "border-white/15 text-zinc-200"}`}>
              {actionLabels[action]}
            </Button>;
          })}
        </div>
        {!response && scenario.grading === "discussion" && <Button type="button" variant="ghost" className="mt-3 min-h-11 w-full text-zinc-400" onClick={onReveal}>Reveal explanation</Button>}
      </div>
    </div>
    {response && <>
      <Feedback scenario={scenario} response={response} />
      <Button type="button" className={`${primary} w-full sm:ml-auto sm:w-auto sm:px-8`} onClick={onNext}>Next spot <ArrowRight size={17} /></Button>
    </>}
  </section>;
}

export default function PredrawTrainer() {
  const [mode, setMode] = useState<"random" | "filtered">("random");
  const [filters, setFilters] = useState<DrillFilters>({ ...defaultFilters });
  const [session, setSession] = useState(newSession);
  const [lastScenarioId, setLastScenarioId] = useState<string | null>(null);
  const pool = matchingScenarios(mode === "random" ? defaultFilters : filters);
  const options = filterOptions(filters);
  const scenario = session.currentId ? getScenario(session.currentId) : null;
  function changeMode(next: "random" | "filtered") {
    if (next === mode) return;
    setMode(next);
    setSession((current) => ({ ...current, currentId: null, response: null }));
  }
  function changeFilters(patch: Partial<DrillFilters>) {
    setFilters(normalizeFilters({ ...filters, ...patch }));
    setSession((current) => ({ ...current, currentId: null, response: null }));
  }
  function nextSpot() {
    const next = pickScenario(pool, lastScenarioId);
    if (!next) return;
    setLastScenarioId(next.id);
    setSession((current) => startScenario(current, next.id));
  }
  return <Shell header={<Header back="Dashboard" backHref="/dashboard" />}>
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-3 py-5 sm:px-6 sm:py-8">
      <AppSectionTabs active="trainer" />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-emerald-300">Pre-draw trainer</p>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-100 sm:text-3xl">2–7 Triple Draw</h1>
          <p className="mt-2 max-w-lg text-sm leading-relaxed text-zinc-400">One hand. One pre-draw decision. Choose your action, then review the reasoning.</p>
        </div>
        <div className="flex items-center gap-4 rounded-xl border border-white/10 bg-zinc-950/60 px-4 py-3">
          <div aria-label="Session score"><p className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">This session</p><p className="mt-1 text-sm tabular-nums text-zinc-300"><strong className="text-zinc-100">{session.correct} / {session.answered}</strong> correct{session.answered > 0 ? ` · ${Math.round(session.correct / session.answered * 100)}%` : ""}</p>{session.discussions > 0 && <p className="mt-1 text-xs text-zinc-500">{session.discussions} discussion{session.discussions === 1 ? "" : "s"} reviewed</p>}</div>
          <Button type="button" variant="ghost" size="icon" className="size-11" aria-label="Reset session" title="Reset session" disabled={!session.answered && !session.discussions} onClick={() => { setSession(newSession()); setLastScenarioId(null); }}><RotateCcw size={16} /></Button>
        </div>
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Practice mode">
        <Button type="button" variant="outline" aria-pressed={mode === "random"} className={`min-h-11 ${mode === "random" ? "border-emerald-300/40 bg-emerald-300/10 text-emerald-200" : "text-zinc-400"}`} onClick={() => changeMode("random")}><Shuffle size={16} />Random spot</Button>
        <Button type="button" variant="outline" aria-pressed={mode === "filtered"} className={`min-h-11 ${mode === "filtered" ? "border-emerald-300/40 bg-emerald-300/10 text-emerald-200" : "text-zinc-400"}`} onClick={() => changeMode("filtered")}><SlidersHorizontal size={16} />Filtered drill</Button>
      </div>
      {mode === "filtered" && <details open={!scenario} className="rounded-xl border border-white/10 bg-zinc-950/60">
        <summary className="cursor-pointer rounded-xl p-4 text-sm font-medium text-zinc-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 sm:px-5">Drill settings <span className="ml-2 text-xs font-normal text-zinc-500">{pool.length} {filters.grading === "discussion" ? "discussion" : "scored"} spot{pool.length === 1 ? "" : "s"}</span></summary>
        <section aria-label="Drill filters" className="grid grid-cols-1 gap-4 border-t border-white/10 p-4 min-[400px]:grid-cols-2 sm:p-5">
        <label className="min-w-0 text-xs text-zinc-400">Practice<select aria-label="Practice" className={selectClass} value={filters.grading} onChange={(event) => changeFilters({ grading: event.target.value as DrillFilters["grading"] })}><option value="graded">Scored practice</option><option value="discussion">Discussion review · unscored</option></select></label>
        <label className="min-w-0 text-xs text-zinc-400">Situation<select aria-label="Situation" className={selectClass} value={filters.spotType} onChange={(event) => changeFilters({ spotType: event.target.value as DrillFilters["spotType"] })}><option value="all">All situations</option>{options.spotTypes.map((spot) => <option key={spot} value={spot}>{spotLabels[spot]}</option>)}</select></label>
        <label className="min-w-0 text-xs text-zinc-400">Hero position<select aria-label="Hero position" className={selectClass} value={filters.heroPosition} onChange={(event) => changeFilters({ heroPosition: event.target.value as DrillFilters["heroPosition"] })}><option value="all">All positions</option>{options.heroPositions.map((position) => <option key={position}>{position}</option>)}</select></label>
        {filters.spotType === "facing_rfi" && <label className="min-w-0 text-xs text-zinc-400">Opener position<select aria-label="Opener position" className={selectClass} value={filters.openerPosition} onChange={(event) => changeFilters({ openerPosition: event.target.value as DrillFilters["openerPosition"] })}><option value="all">All openers</option>{options.openerPositions.map((position) => <option key={position}>{position}</option>)}</select></label>}
        <p className="text-xs text-zinc-500 min-[400px]:col-span-2">{pool.length} matching {filters.grading === "discussion" ? "discussion" : "scored"} spot{pool.length === 1 ? "" : "s"}. Changing a filter starts a fresh spot; your session score stays.</p>
        </section>
      </details>}
      {scenario ? <PredrawQuestion scenario={scenario} response={session.response} onAnswer={(action) => setSession((current) => answerScenario(current, action))} onReveal={() => setSession((current) => revealDiscussion(current))} onNext={nextSpot} />
        : <section className="flex flex-col items-center gap-5 rounded-2xl border border-white/10 bg-zinc-950/60 px-5 py-12 text-center sm:py-16">
          <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-300/20 bg-emerald-300/10 text-emerald-200"><GraduationCap size={24} /></span>
          <div><h2 className="text-lg font-semibold text-zinc-100">{mode === "filtered" && filters.grading === "discussion" ? "Explore a discussion spot" : "Ready for your next decision?"}</h2><p className="mt-2 text-sm text-zinc-400">{pool.length} {mode === "filtered" && filters.grading === "discussion" ? "unscored discussion" : "scored"} spot{pool.length === 1 ? "" : "s"} {mode === "random" ? "across all positions and situations" : pool.length === 1 ? "matches your filters" : "match your filters"}.</p></div>
          <Button type="button" className={`${primary} px-6`} onClick={nextSpot} disabled={!pool.length}>{mode === "random" ? "Start random spot" : "Start drill"}<ChevronRight size={17} /></Button>
        </section>}
      <p className="text-center text-xs leading-relaxed text-zinc-500">Based on the supplied opening and facing-open charts. Session scores last until you leave or reload this page.</p>
    </div>
  </Shell>;
}
