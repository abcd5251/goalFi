import { useCallback, useEffect, useRef, useState } from "react";
import { createSolanaRpcSubscriptions, type Address } from "@solana/kit";
import { rpc } from "@/solana/wallet";
import {
  PROGRAM_ID,
  deployment,
  fetchAllBets,
  fetchAllMarkets,
  fetchVaultState,
  isSandboxMarket,
  type Bet,
  type Market,
  type VaultState,
} from "@/solana/sdk";

export type Conn = "connecting" | "live" | "polling" | "offline";
export type MarketRow = { address: Address; data: Market };
export type BetRow = { address: Address; data: Bet };
/** Changed matrix cells per market address, kept for a couple of seconds so the UI can animate them. */
export type CellChanges = Record<string, Record<number, { delta: bigint; at: number }>>;

export const RPC_URL = (import.meta.env.VITE_SOLANA_RPC_URL as string | undefined) || deployment.rpcUrl;
// Same rule as wallet.ts: localnet's websocket listens one port above the RPC.
const WS_URL = RPC_URL.replace(/^http/, "ws").replace(":8899", ":8900");

// Each read is 4 RPC calls, two of them getProgramAccounts, and every open tab runs its own loop, so the
// cadence is what spends the RPC quota. Hidden tabs do not read at all.
const POLL_MS = 10_000;
const SAFETY_POLL_MS = 60_000;
/** Bursts of account notifications (a keeper cycle touches every market) collapse into one read. */
const WS_DEBOUNCE_MS = 2_000;
const MAX_BACKOFF_MS = 30_000;
const CHANGE_TTL_MS = 2_600;

export interface RiskBook {
  vault: VaultState | null;
  markets: MarketRow[];
  bets: BetRow[];
  /** Every Market / Bet account on the program, sandbox included: the solvency proof must see all exposure. */
  rawMarkets: MarketRow[];
  rawBets: BetRow[];
  slot: number | null;
  conn: Conn;
  loaded: boolean;
  /** Seconds until the next retry while offline. */
  retryIn: number | null;
  changes: CellChanges;
  freshBets: ReadonlySet<string>;
  refresh: () => void;
}

/**
 * Live view of the on-chain risk book. Account changes arrive over a websocket
 * (`programNotifications`) and trigger a debounced re-read; if the socket is not up we poll every
 * 10 s. Hidden tabs skip reads and catch up when shown. While the node is unreachable we back off exponentially instead of hammering it.
 */
export function useRiskBook(): RiskBook {
  const [vault, setVault] = useState<VaultState | null>(null);
  const [markets, setMarkets] = useState<MarketRow[]>([]);
  const [bets, setBets] = useState<BetRow[]>([]);
  const [rawMarkets, setRawMarkets] = useState<MarketRow[]>([]);
  const [rawBets, setRawBets] = useState<BetRow[]>([]);
  const [slot, setSlot] = useState<number | null>(null);
  const [conn, setConn] = useState<Conn>("connecting");
  const [loaded, setLoaded] = useState(false);
  const [retryIn, setRetryIn] = useState<number | null>(null);
  const [changes, setChanges] = useState<CellChanges>({});
  const [freshBets, setFreshBets] = useState<ReadonlySet<string>>(new Set());

  const prevMatrices = useRef<Map<string, readonly bigint[]> | null>(null);
  const knownBets = useRef<Set<string> | null>(null);
  const failures = useRef(0);
  const wsUp = useRef(false);
  const inFlight = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alive = useRef(true);
  const runRef = useRef<() => Promise<void>>(async () => {});
  /** A read was skipped because the tab was hidden: read once it is visible again. */
  const hiddenSkip = useRef(false);

  const schedule = useCallback(() => {
    if (!alive.current) return;
    if (timer.current) clearTimeout(timer.current);
    const delay =
      failures.current > 0
        ? Math.min(MAX_BACKOFF_MS, POLL_MS * 2 ** failures.current)
        : wsUp.current
          ? SAFETY_POLL_MS
          : POLL_MS;
    if (failures.current > 0) setRetryIn(Math.round(delay / 1000));
    timer.current = setTimeout(() => void runRef.current(), delay);
  }, []);

  const run = useCallback(async () => {
    if (inFlight.current) return;
    if (typeof document !== "undefined" && document.hidden) {
      hiddenSkip.current = true;
      return;
    }
    inFlight.current = true;
    try {
      const [v, ms, bs, s] = await Promise.all([
        fetchVaultState(rpc),
        fetchAllMarkets(rpc),
        fetchAllBets(rpc),
        rpc.getSlot({ commitment: "confirmed" }).send(),
      ]);
      if (!alive.current) return;
      failures.current = 0;
      setRetryIn(null);
      const real = ms.filter((m) => !isSandboxMarket(m.data.matchId));
      // Bets on e2e sandbox markets are hidden along with their markets (they would also trigger
      // pointless fixture lookups for ids no API knows).
      const realBets = bs.filter((b) => !b.data.legs.slice(0, b.data.legCount).some((l) => isSandboxMarket(l.matchId)));

      // Diff against the previous read so changed cells and new bets can be animated.
      const prev = prevMatrices.current;
      const next = new Map<string, readonly bigint[]>();
      const found: CellChanges = {};
      const now = Date.now();
      for (const m of real) {
        const key = String(m.address);
        next.set(key, m.data.matrix);
        const before = prev?.get(key);
        if (before) {
          m.data.matrix.forEach((cell, i) => {
            if (cell !== before[i]) (found[key] ??= {})[i] = { delta: cell - before[i], at: now };
          });
        }
      }
      prevMatrices.current = next;
      if (Object.keys(found).length) {
        setChanges((c) => ({ ...c, ...found }));
        setTimeout(() => alive.current && setChanges({}), CHANGE_TTL_MS);
      }
      const seen = knownBets.current;
      const all = new Set(realBets.map((b) => String(b.address)));
      if (seen) {
        const fresh = [...all].filter((a) => !seen.has(a));
        if (fresh.length) {
          setFreshBets(new Set(fresh));
          setTimeout(() => alive.current && setFreshBets(new Set()), 3_500);
        }
      }
      knownBets.current = all;

      setVault(v);
      setMarkets(real);
      setBets(realBets);
      setRawMarkets(ms);
      setRawBets(bs);
      setSlot(Number(s));
      setLoaded(true);
      setConn(wsUp.current ? "live" : "polling");
    } catch {
      if (!alive.current) return;
      failures.current += 1;
      setConn("offline");
    } finally {
      inFlight.current = false;
      schedule();
    }
  }, [schedule]);
  runRef.current = run;

  // Websocket: any change to a program account (market, bet, vault) re-reads the book.
  useEffect(() => {
    alive.current = true;
    const ac = new AbortController();
    let debounce: ReturnType<typeof setTimeout> | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let wsFailures = 0;

    const connect = async () => {
      // Do not even try a socket while the HTTP endpoint is down.
      if (failures.current > 0) {
        retry = setTimeout(() => void connect(), 5_000);
        return;
      }
      try {
        const subs = createSolanaRpcSubscriptions(WS_URL);
        const stream = await subs
          .programNotifications(PROGRAM_ID, { commitment: "confirmed", encoding: "base64" })
          .subscribe({ abortSignal: ac.signal });
        wsUp.current = true;
        wsFailures = 0;
        setConn((c) => (c === "polling" ? "live" : c));
        for await (const n of stream) {
          setSlot(Number(n.context.slot));
          if (debounce) clearTimeout(debounce);
          debounce = setTimeout(() => void runRef.current(), WS_DEBOUNCE_MS);
        }
      } catch {
        /* handled below */
      }
      wsUp.current = false;
      if (ac.signal.aborted) return;
      setConn((c) => (c === "live" ? "polling" : c));
      wsFailures += 1;
      retry = setTimeout(() => void connect(), Math.min(MAX_BACKOFF_MS, 3_000 * 2 ** wsFailures));
    };

    const onVisible = () => {
      if (document.hidden || !hiddenSkip.current) return;
      hiddenSkip.current = false;
      void runRef.current();
    };
    document.addEventListener("visibilitychange", onVisible);

    void run();
    void connect();
    return () => {
      alive.current = false;
      document.removeEventListener("visibilitychange", onVisible);
      ac.abort();
      if (timer.current) clearTimeout(timer.current);
      if (debounce) clearTimeout(debounce);
      if (retry) clearTimeout(retry);
    };
  }, [run]);

  // Countdown shown while offline.
  useEffect(() => {
    if (retryIn == null) return;
    const id = setInterval(() => setRetryIn((x) => (x != null && x > 1 ? x - 1 : x)), 1000);
    return () => clearInterval(id);
  }, [retryIn]);

  const refresh = useCallback(() => {
    failures.current = 0;
    void runRef.current();
  }, []);

  return { vault, markets, bets, rawMarkets, rawBets, slot, conn, loaded, retryIn, changes, freshBets, refresh };
}
