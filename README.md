This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Pre-draw trainer

The **Hands / Trainer** tabs on the desktop and phone dashboards open the
six-handed fixed-limit 2-7 Triple Draw pre-draw trainer at
`/dashboard/trainer`. Each scenario asks for exactly one betting decision,
then reveals its explanation and source chart reference.

The spot is shown on a six-seat poker table, with hero at the bottom,
the dealer button at BTN, blind markers, live opponents' face-down cards,
folded seats, and the known opener's raise or limp. The table adapts to
portrait screens while the same question and session score stay in place.

The supplied JSON bank contains 217 scenarios: 212 scored questions and five
unscored discussion cases. Random practice uses scored questions only;
filtered drills support situation, hero position, opener position, and
discussion review. All listed accepted answers earn credit. The trainer uses
the curated answers directly, rather than deriving a strategy for unseen
hands. Session scores reset when leaving or reloading the page.

The trainer uses the existing dashboard sign-in boundary and bundled data.
It needs no new environment variables, database migration, Docker container,
or local Supabase server. For local development, run
`npm run dev -- --port 3001` and visit `http://localhost:3001/dashboard/trainer`.

## Choosing a game

Every recorder setup uses the same Game dropdown on desktop and phone.
Choices are grouped into Community cards, Draw, Board + draw and Stud;
Single Draw and Triple Draw are separate entries. Release flags still
control which games appear.

Switch directly between games before starting a hand. Current player names,
stacks and hand details carry over, subject to the target game's seat limit.
Cross-family switches clear cards and unsupported table options. Stud stakes
map to a small blind of half the small bet and a big blind equal to the small
bet when switching to a blind game. The community recorder also retains the
current hand when crossing the phone/desktop breakpoint.

## Replay navigation

Replay navigation shows the complete starting deal in one step. Stud High,
Razz and Stud Hi/Lo then deal each later street in one step for the table.
Cards do not create individual navigation steps. Draw choices, complete
replacement batches and betting actions retain their meaningful steps.
Existing saved hands use this presentation automatically when loaded.

## Fixed-limit recording

In blind-game setup, edit small and big blinds in either order. The recorder
validates the pair when you start the hand and retains the draft if correction
is needed. Starting requires positive blinds with the big blind at least as
large as the small blind; bomb pots use their ante instead.

Draw and Stud setup menus include a **Starting stack → Apply to all** control
on desktop and phone. Set the common stack once, then adjust individual
players as needed. Applying the common stack preserves names and cards and
can be undone as one change before play starts.

Badugi, Triple Draw, Drawmaha Hi, Stud High, Razz and Stud Hi/Lo have no
software limit on the number of raises. Players manage table rules themselves.
Older saves with cap settings still load; those obsolete settings are ignored.

Starting stacks still determine all-ins. With 50/75 blinds, the small bet is
75 and full predraw raises are to 150, 225, 300 and so on when chips are
available. If a player has a recorded 200-chip stack, a raise over 150 is a
200 all-in. The controls label it explicitly and show the full 225 target.
Enter the actual starting stacks in setup before recording.

## Drawmaha Hi release flag

`ENABLE_DRAWMAHA_HIGH=true` independently enables fixed-limit five-card
Drawmaha Hi on desktop/mobile, dashboard filters, replay routes and social
previews. It defaults off. Set it in the target server environment and
restart/redeploy after verification. It uses schema-v2 native board, draw-choice
and replacement events with the existing numeric result column; no new
database migration is needed.

The sequence is preflop betting → flop/betting → all live players declare
0–5 discards → replacements in button order → turn/betting → river/betting.
All-in players still draw. Small bets apply preflop/flop, big bets turn/river.
The software does not limit raise counts. Each pot splits
equally between Omaha high (exactly two final hole cards plus three board cards)
and five-card draw high (all five final hole cards, no board). Both halves always
pay, including ties, scoops and side pots. Fractional shares remain exact under
the existing policy; chip denominations and odd-chip rules are not modeled.

This follows the agreed [BARGE Drawmaha procedure](https://www.barge.org/rulebook/dramaha.html):
0–5 discards with replacements before the turn, without Sviten Special's
face-up redraw option. Opponent draws store public counts; only showdown
reveals store their final identities. Replay uses historical snapshots.
The board/draw sequence and independent draw ranking provide a foundation
for future 2–7 Drawmaha; it and Badeucy are not selectable yet.

## Badugi release flag

`ENABLE_BADUGI=true` enables fixed-limit Badugi recording on desktop/mobile,
its dashboard filter, replay routes and social previews. It defaults off.
Set it in the target server environment and restart/redeploy after verification.
Badugi uses the existing schema-v2 draw payload and numeric result column;
no new database migration is needed. Existing 2–7 saves retain five cards.

Badugi deals four cards and has three draws (0–4 cards each), with small bets
before/after draw one and big bets after draws two/three. The largest subset
with unique ranks and suits wins; equal-sized hands compare highest rank down,
aces low. Unused cards and suit identity never break ties. The evaluator also
supports ace-high scoring from five cards for future Badeucy; that game is not
selectable yet. Sources: [PokerStars](https://www.pokerstars.com/poker/games/badugi/)
and [BARGE](https://www.barge.org/rulebook/badugi.html).

## Stud release flags

`ENABLE_STUD_HIGH=true` enables Seven-Card Stud High on the server, including
desktop/mobile recorder entry points, dashboard filters, replay routes and
social previews. `ENABLE_RAZZ=true` independently enables Razz, and
`ENABLE_STUD_HILO_8=true` independently enables Stud Hi/Lo 8, including the
desktop/mobile recorder, replayer, high/low payouts, filters and social previews.
All three flags default off. Set each flag only after verifying that format
in the target environment; local QA flags do not enable a deployed release.

New Stud recordings deal an individual seventh downcard to each live seat.
The recorder assumes the dealer can supply those cards and does not infer
deck exhaustion or simulate reshuffles from anonymous card counts. Known
card identities still cannot be duplicated. Previously saved shared-seventh
histories retain their original replay and payouts for compatibility.

Apply `supabase/migrations/0005_fractional_hand_results.sql` before enabling
Stud in an environment. It widens `hands.result` to `numeric` for fractional
antes and split awards while retaining ownership policies and private defaults.
Set the flag in the server environment, then restart/redeploy that environment.

Before release, verify signed-in save → dashboard → reload → replay for
Single Draw, Triple Draw, Stud High, Razz and Stud/8, including fractional
high/low and side-pot results. Confirm
new hands are private, anonymous private URLs show the not-found page without
hand data, public URLs replay without a session, and making the test hand
private again removes anonymous
access. Check game filters on desktop and mobile. Run `npm test`,
`npx tsc --noEmit --incremental false`, `npm run lint` and `npm run build`.

The existing hand loading boundary streams responses: Next.js can return
HTTP 200 for a not-found page after streaming starts. Check the not-found UI,
`noindex`, absence of hand data, and an empty anonymous database query as well
as the status code when verifying privacy.
