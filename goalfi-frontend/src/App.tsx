import { Suspense, useEffect, useLayoutEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Navigate,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  useRouterState,
} from "@tanstack/react-router";
import { lazyWithChunkRecovery } from "@/lib/chunkLoadRecovery";
import { useAppStore } from "@/store/useAppStore";
import { useHydrateStore } from "@/hooks/useHydrateStore";
import { useParlayConfig } from "@/hooks/useParlayConfig";
import { useWeb3Auth } from "@/hooks/useWeb3Auth";
import { usePortfolioSocket } from "@/hooks/usePortfolioSocket";
import BottomNav from "@/components/BottomNav";
import { DesktopNav } from "@/components/DesktopNav";
import FloatingToast from "@/components/FloatingToast";
import UpdateBanner from "@/components/UpdateBanner";
import ErrorBoundary from "@/components/ErrorBoundary";
import SplashScreen from "@/components/SplashScreen";
import NotFound from "@/pages/NotFound";

/*
 * Every tab and overlay used to be a static import instantiated on each render,
 * which put the whole app in one 2.5 MB entry chunk. These are split so a cold
 * visit downloads the shell plus the landing tab only.
 *
 * `lazyWithChunkRecovery` rather than bare `lazy`: splitting means the chunk is
 * fetched long after `index.html` was, so a deploy in between leaves the open
 * tab asking for a hashed file the new release directory no longer has.
 */
const Feed = lazyWithChunkRecovery(() => import("@/pages/Feed"), "Feed");
const MatchPage = lazyWithChunkRecovery(() => import("@/pages/Match"), "MatchPage");
const TradeHall = lazyWithChunkRecovery(() => import("@/pages/Trade"), "TradeHall");
const VaultPage = lazyWithChunkRecovery(() => import("@/pages/Vault"), "VaultPage");
const Profile = lazyWithChunkRecovery(() => import("@/pages/Profile"), "Profile");
const RiskRoom = lazyWithChunkRecovery(() => import("@/pages/RiskRoom"), "RiskRoom");

const ComingSoonModal = lazyWithChunkRecovery(() => import("@/components/ComingSoonModal"), "ComingSoonModal");
const RulesModal = lazyWithChunkRecovery(() => import("@/components/RulesModal"), "RulesModal");
const DigitalKeyboardDrawer = lazyWithChunkRecovery(() => import("@/components/DigitalKeyboardDrawer"), "DigitalKeyboardDrawer");
const ParlayStakeDrawer = lazyWithChunkRecovery(() => import("@/components/ParlayStakeDrawer"), "ParlayStakeDrawer");
const BetConfirmationFlow = lazyWithChunkRecovery(() => import("@/components/BetConfirmationFlow"), "BetConfirmationFlow");
const SolanaConnectModal = lazyWithChunkRecovery(() => import("@/components/auth/SolanaConnectModal"), "SolanaConnectModal");

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Defaults were `staleTime: 0` + `refetchOnWindowFocus: true`, so every
      // mount refetched and every app-switch or keyboard dismiss refetched
      // *every* active query at once.
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: false,
      retry: 2,
    },
  },
});

/**
 * Bottom-nav order. Index is the store's `activeTab`, which predates routing and
 * is still what `BottomNav` reads and writes, so these must stay in sync with
 * `BottomNav`'s own tab list.
 */
const TAB_PATHS = ["/feed", "/match", "/trade", "/vault", "/profile"] as const;

type TabConfig = {
  index: number;
  element: JSX.Element;
  title: string;
  wide?: boolean;
  /** Tailwind max-width for the content column from 1024px up (the phone column is centred). */
  desktopWidth?: string;
};

/**
 * Risk Room is not one of the five bottom tabs. Its `index` (5) has no entry in `TAB_PATHS`, so
 * `TabUrlBridge` never navigates away from it and no bottom-nav tab is highlighted. It escapes the
 * 430px phone column (`wide`) and swaps the bottom nav for its own top bar from 1024px up.
 */
const RISK_PATH = "/risk";
const RISK_TAB: TabConfig = { index: 5, element: <RiskRoom />, title: "Risk Room unavailable", wide: true };

const TABS: TabConfig[] = [
  { index: 0, element: <Feed />, title: "Home feed unavailable", desktopWidth: "lg:max-w-[720px]" },
  { index: 1, element: <MatchPage />, title: "Matches unavailable", desktopWidth: "lg:max-w-[720px]" },
  { index: 2, element: <TradeHall />, title: "Trade Hall unavailable", desktopWidth: "lg:max-w-[720px]" },
  { index: 3, element: <VaultPage />, title: "House Pool unavailable", desktopWidth: "lg:max-w-[1200px]" },
  { index: 4, element: <Profile />, title: "Profile unavailable", desktopWidth: "lg:max-w-[720px]" },
];

function MainApp({ tab }: { tab: TabConfig }) {
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  useHydrateStore();
  // Leg counts and allowed markets come from the engine, so every screen sees them.
  useParlayConfig();
  useWeb3Auth();
  usePortfolioSocket();

  /*
   * The URL is authoritative: a deep link, a refresh or a back/forward pop must
   * decide which tab is shown, and the store follows so `BottomNav` highlights
   * the right entry. Layout effect so the nav never paints the wrong tab.
   */
  useLayoutEffect(() => {
    if (useAppStore.getState().activeTab !== tab.index) setActiveTab(tab.index);
  }, [tab.index, setActiveTab]);

  return (
    <div className={`app-shell app-background ${tab.wide ? "" : "mx-auto max-w-[430px] lg:max-w-none"}`}>
      {/* The Risk Room draws its own top bar; every other route gets this one from 1024px up. */}
      {!tab.wide && <DesktopNav />}
      <ErrorBoundary
        resetKeys={[tab.index]}
        fallbackTitle={tab.title}
        fallbackHint="The backend returned unexpected data for this tab. Try again, or switch to another tab below."
      >
        {/*
         * `null` rather than a skeleton: the shell already paints the app's
         * background, so a chunk fetch shows the same gradient instead of a
         * placeholder that is not in the design.
         */}
        <Suspense fallback={null}>
          {tab.wide ? tab.element : <div className={`lg:mx-auto lg:min-h-[calc(100dvh-56px)] lg:w-full ${tab.desktopWidth === "lg:max-w-[1200px]" ? "" : "lg:border-x lg:border-white/5"} ${tab.desktopWidth ?? "lg:max-w-[720px]"}`}>{tab.element}</div>}
        </Suspense>
      </ErrorBoundary>
      <div className="lg:hidden">
        <BottomNav />
      </div>
      <Suspense fallback={null}>
        <ComingSoonModal />
        <RulesModal />
        <DigitalKeyboardDrawer />
        <ParlayStakeDrawer />
        <BetConfirmationFlow />
        <SolanaConnectModal />
      </Suspense>
      <FloatingToast />
      <UpdateBanner />
    </div>
  );
}

/**
 * One shell for every tab. Each tab route used to render its own `<MainApp/>` through a
 * per-route inline component, so React saw a different component type on every tab change
 * and unmounted the whole shell: the matches list reloaded behind a skeleton, the session
 * restore re-ran its requests, the portfolio poll restarted and an open bet flow lost its
 * in-flight state. Rendering the shell from the root keeps it mounted; only the tab content
 * (and its error boundary) changes. Non-tab routes (/, 404) still use the Outlet.
 */
function RootLayout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  if (pathname === RISK_PATH || pathname === `${RISK_PATH}/`) return <MainApp tab={RISK_TAB} />;
  const tabIndex = TAB_PATHS.findIndex((path) => pathname === path || pathname === `${path}/`);
  if (tabIndex === -1) return <Outlet />;
  return <MainApp tab={TABS[tabIndex]} />;
}

const rootRoute = createRootRoute({
  component: RootLayout,
  notFoundComponent: NotFound,
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  // Wide screens land on the Risk Room; phones keep the feed.
  component: () => (
    <Navigate to={typeof window !== "undefined" && window.matchMedia?.("(min-width: 1024px)").matches ? RISK_PATH : TAB_PATHS[0]} replace />
  ),
});

const riskRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: RISK_PATH,
  // Rendered by `RootLayout`.
  component: () => null,
});

const tabRoutes = TABS.map((tab) =>
  createRoute({
    getParentRoute: () => rootRoute,
    path: TAB_PATHS[tab.index],
    // Rendered by `RootLayout`, which keeps one shell mounted across tabs.
    component: () => null,
  }),
);

const routeTree = rootRoute.addChildren([indexRoute, riskRoute, ...tabRoutes]);

const router = createRouter({ routeTree, defaultNotFoundComponent: NotFound });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

/**
 * `BottomNav` and a few pages still switch tabs by writing `activeTab`. Mirror
 * those writes into the URL from outside React so tab taps land in history and
 * the back button works, without every caller needing to know about the router.
 */
function TabUrlBridge() {
  useEffect(
    () =>
      useAppStore.subscribe((state, previous) => {
        if (state.activeTab === previous.activeTab) return;
        const to = TAB_PATHS[state.activeTab];
        if (to && to !== router.state.location.pathname) router.navigate({ to });
      }),
    [],
  );

  return null;
}

// Wallet state lives in `@/solana/wallet` (Wallet Standard + Demo Wallet), so no chain provider
// wraps the tree: React Query is the only context the app needs.
const App = () => (
  <QueryClientProvider client={queryClient}>
    <TabUrlBridge />
    <RouterProvider router={router} />
    <SplashScreen />
  </QueryClientProvider>
);

export default App;
