# Ticket → Match navigation + bet positions on Trade — findings & task breakdown

Source: *Proposal_Ticket_to_Match_Navigation_+_Bet_Position_Display_on_Trade.docx*
("the proposal"). Checked 2026-09-21 against the goalfi-frontend repo and
updated 2026-09-22 with backend feedback and Tomas's UX decisions.

UI/design owner: **Tomas**. Backend contract confirmations are recorded in
section 4.

Linear tasks:

- [GOA-487 — Ticket-to-Match Navigation](https://linear.app/goalfi/issue/GOA-487/ticket-to-match-navigation)
- [GOA-488 — Bet Indicator on Trade Page](https://linear.app/goalfi/issue/GOA-488/bet-indicator-on-trade-page)

---

## 1. What the proposal actually asks for (and nothing more)

1. Tapping a ticket — in-progress **and** settled — navigates to that match's
   page, where the player can place additional bets (and later, once live
   betting exists, cash out early).
2. The chosen navigation model is direct to Match Detail, initially on its
   **Market** tab. The ticket card tap and the existing **View Detail** action
   have separate destinations: card tap opens Match Detail; **View Detail**
   opens Order Detail.
3. Matches on Trade where the player holds active bets get a "bet indicator"
   bar attached under that match's card, and those matches sort first. Backend
   has confirmed this can be derived and sorted client-side.
4. Polymarket reference: the match page shows (a) an "All Positions" summary at
   the top plus (b) per-market positions under each market section; ticket taps
   in the bet list jump to the match page.

That is the whole scope. Live betting and cash-out are explicitly future
("once live betting is added") — not deliverables here.

---

## 2. Current state (frontend repo)

- Tickets live only in the Betting section (Profile → Bets for active,
  bet-history screen for settled). Tapping one opens the bet-details sheet and
  goes nowhere else. Covers active and settled — matches the proposal's claim.
- There is no deep-linkable match route: the match detail view is driven by
  local state inside the Match tab. Any ticket → match jump needs a navigable
  match destination first — this is the structural prerequisite for everything
  else.
- Trade cards show no position info and the Trade list never reads the
  profile-bets data. Sorting is kickoff order, and the list is pre-match only
  (live fixtures are excluded by design).
- Singles do not yet carry `matchId` through the frontend profile-bets schema,
  types and mapper; parlays carry a `matchIds` array. The backend already
  returns `matchId` on every active and settled single, so this is a
  frontend-only passthrough.
- The frontend currently renders placeholder per-leg odds and a "details
  unavailable" label. The backend now returns `legDetails` for new parlays
  when each leg's pick is sent in `sign-bet`; older parlays will not have these
  details and must retain the existing fallback. The current frontend payload
  sends only `matchId` and `kickoffTime` per leg, plus one ticket-level market
  and selection, so it does **not** yet meet this condition.
- Backend match ids are the same fixture ids used by the matches feed and are
  returned as strings. The frontend should still compare ids consistently as
  strings at the join boundary.
- Backend history rows now include `marketType`, `selectionIndex` and
  `lineValue` for singles and parlay legs. The frontend does not yet consume
  these fields on this path.

---

## 3. Frontend work (outcome-level, no file-level prescriptions)

1. **Make a match navigable** (route or equivalent) so anything outside the
   Match tab can open one; keep the existing list → detail → back behaviour
   working, including deep link / refresh / browser-back.
2. **Carry match id(s) onto tickets** — pass the backend's `matchId` through
   the single-ticket schema, types and mappers for both active and settled
   entries; keep the existing parlay `matchIds` path.
3. **Ticket card taps navigate to Match Detail's Market tab.** For a single,
   navigate directly. For a parlay, open a drawer listing every match in that
   parlay; navigate after the player selects a match. Keep **View Detail** as
   the separate entry point to Order Detail, and prevent its tap from also
   triggering the card-level navigation.
4. **Add secondary navigation from Order Detail:** retain the existing Share
   and Back actions and add a **View match →** text link. The final Figma flow
   should specify how this link behaves for a multi-match parlay.
5. **"All Positions" summary on the match page**, sourced from active profile
   bets; render nothing when empty.
6. **Per-market position rows** under each market section. Group by the
   backend-provided `marketType` + `lineValue` and use `selectionIndex` for the
   selected outcome. New parlays can use `legDetails`; older parlays keep the
   current fallback.
7. **Send each parlay leg's pick when signing** using the backend's supported
   DTO shape, so newly placed parlays receive complete `legDetails` in history.
8. **Trade indicator + silent priority ordering**: flag cards with active
   positions (bar per design), float flagged cards first with no separate
   section header or ordering label, and keep kickoff order within each group.
   The indicator on each card explains the ordering. Must handle
   wallet-disconnected, no-positions, and positions on matches outside the
   Trade window. This is a client-side sort; no new endpoint is needed for v1.
9. **Back navigation uses the standard stack:** Match Detail always returns to
   the actual previous screen, whether entered from a ticket, Order Detail,
   Trade, a parlay match-selection drawer, or another in-app origin.
10. **Tests**: navigable-match deep link; direct single-card navigation to the
   Market tab; View Detail event isolation; Order Detail's View match link;
   parlay drawer and match selection; browser/stack back behaviour; per-leg
   signing data; legacy parlay fallback; market grouping; and stable,
   unlabeled flagged-first ordering on Trade.

---

## 4. Confirmed backend contract

The backend review resolved the implementation questions:

- Every active and settled single-bet history row has `matchId`. It is the same
  fixture id sent by the app during signing and used by the matches feed, and
  it is returned as a string. Carrying it onto frontend tickets is frontend
  work only.
- Singles and parlay legs return `marketType`, `selectionIndex` and
  `lineValue`. Per-market rows can group by `marketType` + `lineValue` without
  parsing display text.
- New parlays return `legDetails` with each leg's match, pick and odds when the
  app sends each leg's pick in `sign-bet`. Older parlays do not have this data,
  so the existing fallback remains required.
- Active bets already identify every match on which the player has a position,
  so Trade priority ordering and indicators can be derived client-side.
- Bet history supports a `matchId` filter for loading the relevant history on
  a match page. No new endpoint is needed for v1.

The current frontend parlay signing payload does not send each leg's pick: its
leg objects contain only `matchId` and `kickoffTime`, while market and selection
are ticket-level fields. It must be extended to the backend's supported DTO
shape or new parlays will continue to miss `legDetails`.

---

## 5. UX decisions and remaining design input (Tomas, Figma)

Confirmed UX decisions:

- Tapping a single ticket card opens Match Detail directly on the Market tab.
- **View Detail** remains the entry point to Order Detail; it is not part of
  the card-tap path.
- Order Detail gains a secondary **View match →** text link alongside its
  existing Share and Back actions.
- Tapping a parlay card opens a drawer listing its matches; selecting one opens
  that match's Match Detail.
- Trade silently floats matches with active bets to the top. There is no
  pinned-section header or reorder label; the card's bet indicator communicates
  why it is prioritized.
- Back always follows standard stack behaviour and returns to the previous
  screen.
- The Figma work will include a Trade **Bet on** state.

Remaining visual/design input:

- Indicator bar: content (count? stake? status?), 1 vs many positions on one
  match, attached-under-card treatment on the 430px shell, dark theme.
- "All Positions" block: placement, collapsed/expanded, row density,
  coexistence with the existing match-page tabs.
- Per-market rows in the tightest space in the app.
- Empty/edge-state presentation (no positions, kicked-off match, out-of-window
  position, wallet disconnected).
- Final drawer, Order Detail link, Market-tab landing and Trade **Bet on**
  state specifications from the completed Figma flows.
- The **View match →** destination behaviour when Order Detail represents a
  parlay containing multiple matches.

Tomas has split the UI work into GOA-487 (ticket navigation) and GOA-488
(Trade indicator and ordering) and will provide final Figma designs and flows.

The current Linear descriptions cover navigation, the visible indicator and
flagged-first ordering. They do not explicitly mention the proposal's "All
Positions" summary or per-market position rows. If those are v1 deliverables,
add them to one of the tasks or track them separately so they are not lost.

---

## 6. Out of scope for this proposal

Live / in-play betting and cash-out / early settle. The proposal names them as
future groundwork the ordering work prepares for — not as deliverables.

---

## 7. Suggested sequence

1. **Figma completion:** Tomas provides the final flows and visual specs for
   the confirmed navigation, drawer, Order Detail link, indicator, compact
   match-page positions and Trade **Bet on** state.
2. **GOA-487:** create the navigable Match Detail destination with Market-tab
   landing; carry match ids onto tickets; implement active + settled single
   ticket navigation, the parlay match-selection drawer, the Order Detail
   **View match →** link, and standard stack back behaviour.
3. **GOA-488:** derive active-position match ids, render the Trade indicator,
   implement the designed **Bet on** state, and silently/stably sort flagged
   matches first while preserving kickoff order within each group.
4. Add the "All Positions" summary and per-market rows if confirmed as v1
   scope. Extend parlay signing with per-leg picks, use the live market fields
   and `legDetails`, and retain the legacy parlay fallback.
5. Test deep links and stack back navigation; card tap vs **View Detail**;
   Order Detail's match link; active and settled ticket taps; parlay selection
   and legacy fallbacks; market grouping; and unlabeled flagged-first ordering.
