import { Suspense, useEffect, useLayoutEffect } from "react";
import { WagmiProvider } from "wagmi";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CDPReactProvider } from "@coinbase/cdp-react";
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
import FloatingToast from "@/components/FloatingToast";
import UpdateBanner from "@/components/UpdateBanner";
import ErrorBoundary from "@/components/ErrorBoundary";
import SplashScreen from "@/components/SplashScreen";
import NotFound from "@/pages/NotFound";
import { wagmiConfig } from "@/config/wagmi";
import { cdpConfig, cdpTheme } from "@/config/cdp";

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
const Buzz = lazyWithChunkRecovery(() => import("@/pages/Buzz"), "Buzz");
const Profile = lazyWithChunkRecovery(() => import("@/pages/Profile"), "Profile");
const Playground = lazyWithChunkRecovery(() => import("@/pages/Playground"), "Playground");

const ComingSoonModal = lazyWithChunkRecovery(() => import("@/components/ComingSoonModal"), "ComingSoonModal");
const RulesModal = lazyWithChunkRecovery(() => import("@/components/RulesModal"), "RulesModal");
const DigitalKeyboardDrawer = lazyWithChunkRecovery(() => import("@/components/DigitalKeyboardDrawer"), "DigitalKeyboardDrawer");
const ParlayStakeDrawer = lazyWithChunkRecovery(() => import("@/components/ParlayStakeDrawer"), "ParlayStakeDrawer");
const BetConfirmationFlow = lazyWithChunkRecovery(() => import("@/components/BetConfirmationFlow"), "BetConfirmationFlow");

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Defaults were `staleTime: 0` + `refetchOnWindowFocus: true`, so every
      // mount refetched and every app-switch or keyboard dismiss refetched
      // *every* active query at once — including a dozen wagmi contract reads.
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
const TAB_PATHS = ["/feed", "/match", "/trade", "/buzz", "/profile"] as const;

type TabConfig = { index: number; element: JSX.Element; title: string };

const TABS: TabConfig[] = [
  { index: 0, element: <Feed />, title: "Home feed unavailable" },
  { index: 1, element: <MatchPage />, title: "Matches unavailable" },
  { index: 2, element: <TradeHall />, title: "Trade Hall unavailable" },
  { index: 3, element: <Buzz />, title: "Buzz unavailable" },
  { index: 4, element: <Profile />, title: "Profile unavailable" },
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
    <div className="app-shell app-background mx-auto max-w-[430px]">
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
        <Suspense fallback={null}>{tab.element}</Suspense>
      </ErrorBoundary>
      <BottomNav />
      <Suspense fallback={null}>
        <ComingSoonModal />
        <RulesModal />
        <DigitalKeyboardDrawer />
        <ParlayStakeDrawer />
        <BetConfirmationFlow />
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
 * (and its error boundary) changes. Non-tab routes (/, /playground, 404) still use the Outlet.
 */
function RootLayout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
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
  component: () => <Navigate to={TAB_PATHS[0]} replace />,
});

const tabRoutes = TABS.map((tab) =>
  createRoute({
    getParentRoute: () => rootRoute,
    path: TAB_PATHS[tab.index],
    // Rendered by `RootLayout`, which keeps one shell mounted across tabs.
    component: () => null,
  }),
);

const playgroundRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/playground",
  component: Playground,
});

const routeTree = rootRoute.addChildren([indexRoute, ...tabRoutes, playgroundRoute]);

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

const App = () => (
  // Provider order matters: WagmiProvider must be outermost
  <WagmiProvider config={wagmiConfig}>
    <QueryClientProvider client={queryClient}>
      <CDPReactProvider config={cdpConfig} theme={cdpTheme}>
        <TabUrlBridge />
        <RouterProvider router={router} />
        <SplashScreen />
      </CDPReactProvider>
    </QueryClientProvider>
  </WagmiProvider>
);

export default App;
