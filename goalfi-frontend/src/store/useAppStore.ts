import { loadParlayCart, saveParlayCart } from "@/lib/parlayCartStorage";
import { create } from "zustand";
import { type Match, type ParlayLeg } from "@/types/domain";
import { getParlayStatus, canAddLeg, maxParlayLegs } from "@/lib/parlayUtils";
import { toggleParlayPick } from "@/lib/parlayPickState";
import type { BetMarketContext } from "@/lib/betMarketEncoding";
import { type ScaledOdds } from "@/lib/odds";
import type { AuthUser } from "@/lib/auth";

function getTodayDateParam() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export type MatchFilterKey = "all" | "live" | "favorites" | "hot";

export interface SearchParams {
  query: string;
}

export interface ToastState {
  message: string;
  variant?: "confirm" | "error" | "warning" | "info" | "leg-removed" | "auth";
  ctaLabel?: string;
  ctaTab?: number;
  restoreLeg?: ParlayLeg | null;
  durationMs?: number;
  /**
   * Explanations opened from an info (i) button. They never time out — a paragraph can't be
   * read in 2.5s — and close only when the user taps outside the toast.
   */
  sticky?: boolean;
}

interface BetFlowData {
  matchLabel?: string;
  matchId?: string;
  kickoffTime?: number;
  selection?: string;
  /** Quoted price, scaled x1000 (2780 = 2.78). The binding number — see `src/lib/odds.ts`. */
  odds?: ScaledOdds;
  /** Stake in USDC base units. Parsed from the user's raw input, never via a float. */
  stake?: bigint;
  /** Potential payout in USDC base units. Derived from `stake` and `odds` when absent. */
  potentialPayout?: bigint;
  ticketId?: string;
  legs?: ParlayLeg[];
  /** Settlement status of the bet (details view); drives the win-card share ticket. */
  status?: string;
}

interface AppState {
  // Active tab
  activeTab: number;
  setActiveTab: (tab: number) => void;

  // Portfolio
  usdcBalance: number;
  /** False until the on-chain balance read has answered, so "0" can't be mistaken for "unknown". */
  usdcBalanceLoaded: boolean;
  openBetsValue: number;
  markToMarketPnl: number;
  setPortfolioValues: (usdc: number, open: number, pnl: number, balanceLoaded?: boolean) => void;
  /** Bumped when something outside the poll (a bet just indexed) wants the tiles re-derived now. */
  portfolioRefreshNonce: number;
  bumpPortfolioRefresh: () => void;

  // Parlay cart
  parlayCart: ParlayLeg[];
  setParlayCart: (legs: ParlayLeg[]) => void;
  addToParlayCart: (leg: ParlayLeg) => void;
  /**
   * Parlay-shelf tap (spec §3/§8): the same pick again removes it, a second pick on a
   * match already in the cart is refused, anything else is added. See `toggleParlayPick`.
   */
  toggleParlayPick: (leg: ParlayLeg, context?: BetMarketContext) => void;
  /**
   * Spec F-P1 "Copy Bet": put a ready-made bundle (e.g. the Feed's AI parlay) in the cart
   * — replacing what was there — and land on Trade's Parlay segment, where the legs can be
   * edited before staking. Not wired to a button yet: the Feed card's one-click purchase
   * stays until the Smart Receipt frame lands.
   */
  copyParlayToCart: (legs: ParlayLeg[]) => void;
  /** A Trade segment another screen asked for; Trade applies it once and clears it. */
  requestedTradeSegment: "Singles" | "Parlay" | "Outrights" | null;
  clearRequestedTradeSegment: () => void;
  /** A match another screen wants opened (the Match tab applies it once and clears it). */
  requestedMatchDetail: { matchId: string; subTab: "Market" } | null;
  requestMatchDetail: (matchId: string, subTab: "Market") => void;
  clearRequestedMatchDetail: () => void;
  /**
   * A Profile sub-tab another screen wants shown (Profile applies it once and clears it). A bare
   * `setActiveTab(PROFILE)` lands on the signed-in default, the Liquidity Provider tab.
   */
  requestedProfileTab: "Bets" | null;
  requestProfileTab: (tab: "Bets") => void;
  clearRequestedProfileTab: () => void;
  removeParlayLeg: (id: string, silent?: boolean) => void;
  clearParlayCart: () => void;

  // Auth
  isAuthenticated: boolean;
  authUser: AuthUser | null;
  accessToken: string | null;
  isSigningIn: boolean;
  setAuth: (user: AuthUser, accessToken: string, refreshToken: string) => void;
  clearAuth: () => void;
  setIsSigningIn: (isSigningIn: boolean) => void;

  // Follows (legacy compat)
  followedTeams: string[];
  followedKols: string[];
  followedTopics: string[];
  hydrateFollows: (teams: string[], kols: string[], topics?: string[]) => void;
  hydrateSocialFollows: (kols: string[], topics?: string[]) => void;
  toggleFollowTeam: (team: string) => void;
  toggleFollowKol: (kol: string) => void;
  toggleFollowTopic: (topic: string) => void;

  // Favorites (backend-backed)
  favoritedMatchIds: string[];
  favoritedTeamIds: string[];
  favoritedLeagueIds: string[];
  favoriteNames: Record<string, string>; // id → display name
  hydrateFavorites: (fav: { matches?: Array<{ id: number; name: string }>; teams?: Array<{ id: number; name: string }>; leagues?: Array<{ id: number; name: string }> }) => void;
  addFavoriteMatch: (id: string) => void;
  removeFavoriteMatch: (id: string) => void;
  addFavoriteTeam: (id: string) => void;
  removeFavoriteTeam: (id: string) => void;
  addFavoriteLeague: (id: string) => void;
  removeFavoriteLeague: (id: string) => void;

  // Live matches
  matches: Match[];
  matchesDate: string;
  matchesFilter: MatchFilterKey;
  matchesLoading: boolean;
  matchesError: string | null;
  setMatches: (matches: Match[]) => void;
  setMatchesDate: (date: string) => void;
  setMatchesFilter: (filter: MatchFilterKey) => void;
  setMatchesLoading: (loading: boolean) => void;
  setMatchesError: (error: string | null) => void;
  /** Bumped by the Retry button to force an immediate matches refetch. */
  matchesReloadNonce: number;
  reloadMatches: () => void;

  // Keyboard drawer
  drawerOpen: boolean;
  drawerMatch: string;
  drawerMatchId: string | undefined;
  drawerKickoffTime: number | undefined;
  drawerMarket: string;
  /** Quoted price of the selection in the drawer, scaled x1000. */
  drawerOdds: ScaledOdds;
  /** True when the open stake sheet is for a market where the player already holds a single: parlay only. */
  drawerSingleBlocked: boolean;
  openDrawer: (
    match: string,
    market: string,
    odds: ScaledOdds,
    matchId?: string,
    kickoffTime?: number,
    options?: { singleBlocked?: boolean },
  ) => void;
  closeDrawer: () => void;

  // Parlay stake drawer
  parlayStakeDrawerOpen: boolean;
  /**
   * Legs the stake drawer is pricing when they are not the user's cart — an AI smart
   * parlay bought in one click. Null means the drawer is staking `parlayCart`.
   */
  parlayStakeDrawerLegs: ParlayLeg[] | null;
  openParlayStakeDrawer: (legs?: ParlayLeg[]) => void;
  closeParlayStakeDrawer: () => void;

  // Coming soon modal
  modalOpen: boolean;
  modalTitle: string;
  modalSubtitle: string;
  modalEmoji: string;
  openModal: (emoji: string, title: string, subtitle: string) => void;
  closeModal: () => void;

  // Rules modal
  rulesModalOpen: boolean;
  setRulesModalOpen: (open: boolean) => void;

  // Toast
  toastMessage: ToastState | null;
  showToast: (msg: string, options?: Omit<ToastState, "message">) => void;
  pauseToastDismiss: () => void;
  clearToast: () => void;

  // Betting paused state
  bettingPaused: boolean;
  setBettingPaused: (paused: boolean) => void;

  // Timezone preference
  preferredTimezone: string;
  setPreferredTimezone: (tz: string) => void;

  // Bet confirmation flow
  betFlowOpen: boolean;
  betFlowMode: "place" | "details";
  betFlowType: "single" | "parlay";
  betFlowPhase: "confirm" | "securing" | "odds-changed" | "submitted" | "error";
  betFlowMatchLabel: string;
  betFlowMatchId: string;
  betFlowKickoffTime: number | undefined;
  betFlowSelection: string;
  /** Quoted price the ticket is being placed at, scaled x1000. */
  betFlowOdds: ScaledOdds;
  /** Stake in USDC base units — the only stake representation the flow carries. */
  betFlowStake: bigint;
  /** Potential payout in USDC base units, when the source already computed one. */
  betFlowPotentialPayout: bigint | null;
  betFlowTicketId: string | null;
  betFlowParlayLegs: ParlayLeg[];
  betFlowNewOdds: ScaledOdds | null;
  betFlowError: string | null;
  betFlowStatus: string | null;
  openBetFlow: (type: "single" | "parlay", data: BetFlowData) => void;
  openBetDetails: (type: "single" | "parlay", data: BetFlowData) => void;
  closeBetFlow: () => void;
  setBetFlowPhase: (phase: "confirm" | "securing" | "odds-changed" | "submitted" | "error") => void;
  setBetFlowNewOdds: (odds: ScaledOdds | null) => void;
  /** The engine re-quoted or capped the ticket: the slip carries the figures the player confirmed. */
  applyBetFlowQuote: (quote: { stake?: bigint; odds?: ScaledOdds; legs?: ParlayLeg[]; potentialPayout?: bigint | null }) => void;
  setBetFlowError: (error: string | null) => void;
  /** The ticket id of the order just signed. Lives in the store, not a ref: the post-submit tab switch remounts the flow. */
  setBetFlowTicketId: (ticketId: string | null) => void;
}

/** Bottom-nav index of Trade — the same tab the parlay toasts' "Go to Trade" opens. */
const MATCH_TAB_INDEX = 1;
const PROFILE_TAB_INDEX = 4;
const TRADE_TAB_INDEX = 2;

/** Structural equality over plain objects, arrays and primitives — match payloads. */
function isDeepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;

  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, index) => isDeepEqual(item, b[index]));
  }

  const aKeys = Object.keys(a);
  if (aKeys.length !== Object.keys(b).length) return false;
  return aKeys.every(
    (key) =>
      Object.prototype.hasOwnProperty.call(b, key) &&
      isDeepEqual((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]),
  );
}

let toastDismissTimer: ReturnType<typeof setTimeout> | null = null;

export const useAppStore = create<AppState>((set, get) => ({
  activeTab: 0,
  setActiveTab: (tab) => set({ activeTab: tab }),

  // Zero, not a demo figure: until the read answers `usdcBalanceLoaded` is false, and a fake
  // balance here leaked into the Wallet tab whenever the wallet API was down.
  usdcBalance: 0,
  usdcBalanceLoaded: false,
  portfolioRefreshNonce: 0,
  bumpPortfolioRefresh: () => set((s) => ({ portfolioRefreshNonce: s.portfolioRefreshNonce + 1 })),
  openBetsValue: 0.00,
  markToMarketPnl: 0.00,
  setPortfolioValues: (usdc, open, pnl, balanceLoaded = true) =>
    // The 15s poll usually re-reports the same numbers. Writing them again
    // would notify every portfolio subscriber for an unchanged view.
    set((s) =>
      s.usdcBalance === usdc &&
      s.openBetsValue === open &&
      s.markToMarketPnl === pnl &&
      s.usdcBalanceLoaded === balanceLoaded
        ? s
        : { usdcBalance: usdc, openBetsValue: open, markToMarketPnl: pnl, usdcBalanceLoaded: balanceLoaded },
    ),

  parlayCart: loadParlayCart(),
  setParlayCart: (legs) => set({ parlayCart: [...legs] }),
  addToParlayCart: (leg) => {
    const currentLegs = get().parlayCart;
    const duplicateMatch = currentLegs.find((l) => l.matchId === leg.matchId);
    if (duplicateMatch) {
      get().showToast("Already picked this match", { variant: "warning" });
      return;
    }
    if (!canAddLeg(currentLegs.length)) {
      get().showToast(getParlayStatus(currentLegs.length + 1).message, {
        variant: "warning",
        ctaLabel: "Go to Trade",
        ctaTab: 2,
      });
      return;
    }
    const nextLegs = [...currentLegs, leg];
    set({ parlayCart: nextLegs });
    const status = getParlayStatus(nextLegs.length);
    // Figma 3361:9403: a leg that does not yet complete a parlay is acknowledged, and the
    // "Add N more" guidance lives in the cart itself. A ready parlay keeps its Go to Trade prompt.
    get().showToast(status.shouldNavigateToTrade ? status.message : "Successfully Added to Parlay", {
      variant: "confirm",
      ctaLabel: status.shouldNavigateToTrade ? "Go to Trade" : "View Parlay",
      ctaTab: 2,
    });
  },

  requestedTradeSegment: null,
  clearRequestedTradeSegment: () => set({ requestedTradeSegment: null }),
  requestedMatchDetail: null,
  requestMatchDetail: (matchId, subTab) =>
    set({ requestedMatchDetail: { matchId: String(matchId), subTab }, activeTab: MATCH_TAB_INDEX }),
  clearRequestedMatchDetail: () => set({ requestedMatchDetail: null }),
  requestedProfileTab: null,
  requestProfileTab: (tab) => set({ requestedProfileTab: tab, activeTab: PROFILE_TAB_INDEX }),
  clearRequestedProfileTab: () => set({ requestedProfileTab: null }),

  copyParlayToCart: (legs) => {
    // One pick per match and no more than the largest allowed count — a bundle that breaks
    // either would be a cart the user cannot stake.
    const seen = new Set<string>();
    const unique = legs.filter((leg) => {
      const key = String(leg.matchId);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const cart = unique.slice(0, maxParlayLegs());
    set({ parlayCart: cart, activeTab: TRADE_TAB_INDEX, requestedTradeSegment: "Parlay" });
    get().showToast(getParlayStatus(cart.length).message, { variant: "info" });
  },

  toggleParlayPick: (leg, context) => {
    const result = toggleParlayPick(get().parlayCart, leg, context);
    if (result.kind === "conflict") {
      get().showToast("Already picked this match", { variant: "warning" });
      return;
    }
    if (result.kind === "removed") {
      set({ parlayCart: result.legs });
      get().showToast("Leg removed from your parlay", { variant: "leg-removed", restoreLeg: result.removed });
      return;
    }
    // A new pick goes through the same count limits and toasts as every other add.
    get().addToParlayCart(leg);
  },

  removeParlayLeg: (id, silent) => {
    const removed = get().parlayCart.find((l) => l.id === id);
    set((s) => ({ parlayCart: s.parlayCart.filter((l) => l.id !== id) }));
    if (removed && !silent) get().showToast("Leg removed from your parlay", { variant: "leg-removed", restoreLeg: removed });
  },
  clearParlayCart: () => set({ parlayCart: [] }),

  // Auth
  isAuthenticated: false,
  authUser: null,
  accessToken: null,
  isSigningIn: false,
  setAuth: (user, accessToken) =>
    set({ isAuthenticated: true, authUser: user, accessToken, isSigningIn: false }),
  clearAuth: () =>
    set({
      isAuthenticated: false,
      authUser: null,
      accessToken: null,
      isSigningIn: false,
      favoritedMatchIds: [],
      favoritedTeamIds: [],
      favoritedLeagueIds: [],
      followedTeams: [],
      followedKols: [],
      followedTopics: [],
    }),
  setIsSigningIn: (isSigningIn) => set({ isSigningIn }),

  followedTeams: [],
  followedKols: [],
  followedTopics: [],
  hydrateFollows: (teams, kols, topics = []) => set({ followedTeams: [...teams], followedKols: [...kols], followedTopics: [...topics] }),
  hydrateSocialFollows: (kols, topics = []) => set({ followedKols: [...kols], followedTopics: [...topics] }),
  toggleFollowTeam: (team) =>
    set((s) => ({
      followedTeams: s.followedTeams.includes(team)
        ? s.followedTeams.filter((t) => t !== team)
        : [...s.followedTeams, team],
    })),
  toggleFollowKol: (kol) =>
    set((s) => ({
      followedKols: s.followedKols.includes(kol)
        ? s.followedKols.filter((k) => k !== kol)
        : [...s.followedKols, kol],
    })),
  toggleFollowTopic: (topic) =>
    set((s) => ({
      followedTopics: s.followedTopics.includes(topic)
        ? s.followedTopics.filter((t) => t !== topic)
        : [...s.followedTopics, topic],
    })),

  // Favorites
  favoritedMatchIds: [],
  favoritedTeamIds: [],
  favoritedLeagueIds: [],
  favoriteNames: {} as Record<string, string>,
  hydrateFavorites: (fav) => {
    const names: Record<string, string> = {};
    for (const m of fav.matches ?? []) names[String(m.id)] = m.name;
    for (const t of fav.teams ?? []) names[String(t.id)] = t.name;
    for (const l of fav.leagues ?? []) names[String(l.id)] = l.name;
    set({
      favoritedMatchIds: (fav.matches ?? []).map((m) => String(m.id)),
      favoritedTeamIds: (fav.teams ?? []).map((t) => String(t.id)),
      favoritedLeagueIds: (fav.leagues ?? []).map((l) => String(l.id)),
      favoriteNames: names,
      // Also sync followedTeams for backward compat with feed/match filters
      followedTeams: (fav.teams ?? []).map((t) => String(t.id)),
    });
  },
  addFavoriteMatch: (id) =>
    set((s) => ({ favoritedMatchIds: s.favoritedMatchIds.includes(id) ? s.favoritedMatchIds : [...s.favoritedMatchIds, id] })),
  removeFavoriteMatch: (id) =>
    set((s) => ({ favoritedMatchIds: s.favoritedMatchIds.filter((x) => x !== id) })),
  addFavoriteTeam: (id) =>
    set((s) => ({
      favoritedTeamIds: s.favoritedTeamIds.includes(id) ? s.favoritedTeamIds : [...s.favoritedTeamIds, id],
      followedTeams: s.followedTeams.includes(String(id)) ? s.followedTeams : [...s.followedTeams, String(id)],
    })),
  removeFavoriteTeam: (id) =>
    set((s) => ({
      favoritedTeamIds: s.favoritedTeamIds.filter((x) => x !== id),
      followedTeams: s.followedTeams.filter((x) => x !== String(id)),
    })),
  addFavoriteLeague: (id) =>
    set((s) => ({ favoritedLeagueIds: s.favoritedLeagueIds.includes(id) ? s.favoritedLeagueIds : [...s.favoritedLeagueIds, id] })),
  removeFavoriteLeague: (id) =>
    set((s) => ({ favoritedLeagueIds: s.favoritedLeagueIds.filter((x) => x !== id) })),

  matches: [],
  matchesDate: getTodayDateParam(),
  matchesFilter: "all",
  matchesLoading: true,
  matchesError: null,
  setMatches: (matches) =>
    set((s) => {
      const previous = s.matches;
      const previousById = new Map(previous.map((m) => [m.id, m]));
      // The 30s poll usually returns an identical payload. Handing every unchanged
      // match its previous object back keeps list-item identities stable, so a
      // `React.memo`'d card can bail out instead of re-rendering the whole list.
      let changed = matches.length !== previous.length;
      const next = matches.map((match, index) => {
        const prior = previousById.get(match.id);
        if (prior && isDeepEqual(prior, match)) {
          if (previous[index] !== prior) changed = true; // same match, new position
          return prior;
        }
        changed = true;
        return match;
      });
      return changed ? { matches: next } : s;
    }),
  setMatchesDate: (matchesDate) => set({ matchesDate }),
  setMatchesFilter: (matchesFilter) => set({ matchesFilter }),
  setMatchesLoading: (matchesLoading) => set({ matchesLoading }),
  setMatchesError: (matchesError) => set({ matchesError }),
  matchesReloadNonce: 0,
  reloadMatches: () => set((s) => ({ matchesReloadNonce: s.matchesReloadNonce + 1, matchesError: null })),

  drawerOpen: false,
  drawerMatch: "",
  drawerMatchId: undefined,
  drawerKickoffTime: undefined,
  drawerMarket: "",
  drawerOdds: 0,
  drawerSingleBlocked: false,
  openDrawer: (match, market, odds, matchId, kickoffTime, options) => {
    // Capture while this date's fixtures are loaded. Switching calendar dates
    // replaces `matches`, so signing cannot look up an earlier pick there.
    const selectedMatch = get().matches.find((candidate) => candidate.id === matchId);
    set({
      drawerOpen: true,
      drawerMatch: match,
      drawerMatchId: matchId,
      drawerKickoffTime: kickoffTime ?? selectedMatch?.earliestKickoff ?? selectedMatch?.kickoffUtc,
      drawerMarket: market,
      drawerOdds: odds,
      drawerSingleBlocked: options?.singleBlocked ?? false,
    });
  },
  closeDrawer: () => set({ drawerOpen: false, drawerMatchId: undefined, drawerKickoffTime: undefined, drawerSingleBlocked: false }),

  parlayStakeDrawerOpen: false,
  parlayStakeDrawerLegs: null,
  openParlayStakeDrawer: (legs) => set({ parlayStakeDrawerOpen: true, parlayStakeDrawerLegs: legs ?? null }),
  closeParlayStakeDrawer: () => set({ parlayStakeDrawerOpen: false, parlayStakeDrawerLegs: null }),

  modalOpen: false,
  modalTitle: "",
  modalSubtitle: "",
  modalEmoji: "",
  openModal: (emoji, title, subtitle) =>
    set({ modalOpen: true, modalEmoji: emoji, modalTitle: title, modalSubtitle: subtitle }),
  closeModal: () => set({ modalOpen: false }),

  rulesModalOpen: false,
  setRulesModalOpen: (open) => set({ rulesModalOpen: open }),

  toastMessage: null,
  showToast: (msg, options) => {
    if (toastDismissTimer) clearTimeout(toastDismissTimer);
    set({ toastMessage: { message: msg, ...options } });
    if (options?.sticky) return;
    // Actionable auth prompt stays up longer so users can tap "Sign In".
    const defaultDuration = options?.variant === "auth" ? 5000 : 2500;
    toastDismissTimer = setTimeout(() => {
      toastDismissTimer = null;
      set({ toastMessage: null });
    }, options?.durationMs ?? defaultDuration);
  },
  pauseToastDismiss: () => {
    if (toastDismissTimer) {
      clearTimeout(toastDismissTimer);
      toastDismissTimer = null;
    }
  },
  clearToast: () => {
    if (toastDismissTimer) {
      clearTimeout(toastDismissTimer);
      toastDismissTimer = null;
    }
    set({ toastMessage: null });
  },

  bettingPaused: false,
  setBettingPaused: (bettingPaused) => set({ bettingPaused }),

  preferredTimezone: "auto",
  setPreferredTimezone: (preferredTimezone) => set({ preferredTimezone }),

  betFlowOpen: false,
  betFlowMode: "place",
  betFlowType: "single",
  betFlowPhase: "confirm",
  betFlowMatchLabel: "",
  betFlowMatchId: "",
  betFlowKickoffTime: undefined,
  betFlowSelection: "",
  betFlowOdds: 0,
  betFlowStake: 0n,
  betFlowPotentialPayout: null,
  betFlowTicketId: null,
  betFlowParlayLegs: [],
  betFlowNewOdds: null,
  betFlowError: null,
  betFlowStatus: null,
  openBetFlow: (type, data) =>
    set({
      betFlowOpen: true,
      betFlowMode: "place",
      betFlowType: type,
      betFlowPhase: "confirm",
      betFlowMatchLabel: data.matchLabel ?? "",
      betFlowMatchId: data.matchId ?? "",
      betFlowKickoffTime: data.kickoffTime,
      betFlowSelection: data.selection ?? "",
      betFlowOdds: data.odds ?? 0,
      betFlowStake: data.stake ?? 0n,
      betFlowPotentialPayout: data.potentialPayout ?? null,
      betFlowTicketId: data.ticketId ?? null,
      betFlowParlayLegs: data.legs ?? [],
      betFlowNewOdds: null,
      betFlowError: null,
      betFlowStatus: data.status ?? null,
    }),
  openBetDetails: (type, data) =>
    set({
      betFlowOpen: true,
      betFlowMode: "details",
      betFlowType: type,
      betFlowPhase: "submitted",
      betFlowMatchLabel: data.matchLabel ?? "",
      betFlowMatchId: data.matchId ?? "",
      betFlowKickoffTime: data.kickoffTime,
      betFlowSelection: data.selection ?? "",
      betFlowOdds: data.odds ?? 0,
      betFlowStake: data.stake ?? 0n,
      betFlowPotentialPayout: data.potentialPayout ?? null,
      betFlowTicketId: data.ticketId ?? null,
      betFlowParlayLegs: data.legs ?? [],
      betFlowNewOdds: null,
      betFlowError: null,
      betFlowStatus: data.status ?? null,
    }),
  closeBetFlow: () => set({ betFlowOpen: false, betFlowPhase: "confirm", betFlowNewOdds: null, betFlowError: null }),
  setBetFlowPhase: (phase) => set({ betFlowPhase: phase }),
  setBetFlowNewOdds: (odds) => set({ betFlowNewOdds: odds }),
  applyBetFlowQuote: (quote) =>
    set((state) => ({
      betFlowStake: quote.stake ?? state.betFlowStake,
      betFlowOdds: quote.odds ?? state.betFlowOdds,
      betFlowParlayLegs: quote.legs ?? state.betFlowParlayLegs,
      betFlowPotentialPayout: quote.potentialPayout === undefined ? null : quote.potentialPayout,
    })),
  setBetFlowError: (error) => set({ betFlowError: error }),
  setBetFlowTicketId: (ticketId) => set({ betFlowTicketId: ticketId }),
}));

let lastSavedCart = useAppStore.getState().parlayCart;
useAppStore.subscribe((state) => {
  if (state.parlayCart === lastSavedCart) return;
  lastSavedCart = state.parlayCart;
  saveParlayCart(lastSavedCart);
});
