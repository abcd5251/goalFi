import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ContractFunctionRevertedError, encodeErrorResult } from "viem";
import type { ReactNode } from "react";
import { GOALFI_VAULT_ABI } from "@/config/vault";
import { RiskEngineHttpError, type SignBetResponse } from "@/services/riskEngine";

const { smartWallet, eoaWallet } = vi.hoisted(() => ({
  smartWallet: "0x22F29367a27cfFcC8aBF81F8A3c88818D8Fd8A2F" as const,
  eoaWallet: "0x8ba1f109551bD432803012645Ac136ddd64DBA72" as const,
}));

/**
 * QA #35, #53, #59 on the confirm screen: a refused bet says why in our words and names a
 * button on that screen; a paused vault blocks Sign & Place Bet; a failure never lands the bet
 * in Active (no tab switch, no portfolio refresh).
 */
const placeBetHook = vi.hoisted(() => ({
  current: {
    placeBet: vi.fn(async () => {}),
    hash: undefined as `0x${string}` | undefined,
    isPending: false,
    error: null as Error | null,
    receipt: { isSuccess: false, isError: false, isLoading: false, data: undefined as { status: string } | undefined },
    reset: vi.fn(),
    smartAccount: smartWallet as `0x${string}` | undefined,
  },
}));
vi.mock("@/hooks/useVaultWrites", () => ({
  useVaultPlaceBet: () => placeBetHook.current,
  useEffectiveUser: () => ({ address: eoaWallet }),
  generateTicketId: () => "00000000-0000-0000-0000-000000000001",
  uuidToBigInt: () => 1n,
}));
vi.mock("@/hooks/useNetworkStatus", () => ({ useNetworkStatus: () => ({ isOnline: true }) }));
vi.mock("@/lib/fallback", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/fallback")>()),
  isDebugMode: () => false,
}));
vi.mock("@/hooks/useParlayQuote", () => ({
  useParlayQuote: () => ({ status: "idle", expired: false, acceptPending: vi.fn(), retry: vi.fn() }),
}));
vi.mock("@/hooks/useSelectionStatuses", () => ({
  useSelectionStatuses: () => ({ statuses: [], refresh: async () => null }),
}));
const pausedRead = vi.hoisted(() => ({ refetch: vi.fn(async () => ({ data: false })) }));
vi.mock("@/hooks/useVaultPaused", () => ({ useVaultPaused: () => ({ paused: false, refetch: pausedRead.refetch }) }));
vi.mock("@/lib/bettingSession", () => ({
  assertBettingSession: async () => {},
  BettingSessionError: class BettingSessionError extends Error {},
}));
vi.mock("@/lib/betMarketEncoding", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/betMarketEncoding")>()),
  encodeBetMarket: () => ({ marketTypeKey: "MATCH_ODDS_1X2", marketType: 0, selectionIndex: 0, line: 0, ambiguous: false }),
  encodeParlayMarket: () => null,
}));
const poll = vi.hoisted(() => vi.fn());
vi.mock("@/lib/profileBetsQuery", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/profileBetsQuery")>()),
  pollUntilBetIndexed: poll,
}));
const signBet = vi.hoisted(() => vi.fn());
vi.mock("@/services/riskEngine", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/riskEngine")>()),
  signBet,
  buildSignBetPayloadFromUi: () => ({}),
  signatureSecondsLeft: () => 30,
}));

import BetConfirmationFlow from "@/components/BetConfirmationFlow";
import { useAppStore } from "@/store/useAppStore";

const setActiveTab = vi.fn();
const bumpPortfolioRefresh = vi.fn();

function signedOrder(user: `0x${string}` = smartWallet): SignBetResponse {
  const contractParams = {
    amount: "10000000",
    odds: "2000",
    expiration: "9999999999",
    ticketId: "1",
    matchIds: ["1"],
    isParlay: false,
  };
  return {
    signature: "0xabc",
    expiration: contractParams.expiration,
    message: { ...contractParams, user },
    contractParams,
  };
}

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  signBet.mockReset();
  signBet.mockResolvedValue(signedOrder());
  poll.mockReset();
  setActiveTab.mockReset();
  bumpPortfolioRefresh.mockReset();
  pausedRead.refetch.mockReset();
  pausedRead.refetch.mockResolvedValue({ data: false });
  placeBetHook.current = {
    ...placeBetHook.current,
    placeBet: vi.fn(async () => {}),
    error: null,
    smartAccount: smartWallet,
    receipt: { isSuccess: false, isError: false, isLoading: false, data: undefined },
  };
  useAppStore.setState({ matches: [], bettingPaused: false, setActiveTab, bumpPortfolioRefresh } as never);
  useAppStore.getState().openBetFlow("single", {
    matchLabel: "Arsenal vs Hull City",
    matchId: "1",
    kickoffTime: Math.floor(Date.now() / 1000) + 86_400,
    selection: "Arsenal",
    odds: 2_000,
    stake: 10_000_000n,
  });
});

const signButton = () => screen.getByRole("button", { name: "Sign & Place Bet" });
const expectNotInActive = () => {
  expect(setActiveTab).not.toHaveBeenCalled();
  expect(bumpPortfolioRefresh).not.toHaveBeenCalled();
  expect(poll).not.toHaveBeenCalled();
};

const walletMismatchText = "This order was prepared for a different wallet. Tap Sign & Place Bet to sign again.";
const invalidSignerData = encodeErrorResult({ abi: GOALFI_VAULT_ABI, errorName: "InvalidSigner" });

describe("confirm screen: signed order wallet (QA #99)", () => {
  it("blocks an order signed for the EOA when the smart account would send it, and allows a fresh signature", async () => {
    signBet.mockResolvedValueOnce(signedOrder(eoaWallet));
    render(<BetConfirmationFlow />, { wrapper });
    fireEvent.click(signButton());

    expect(await screen.findByText(walletMismatchText)).toBeVisible();
    expect(placeBetHook.current.placeBet).not.toHaveBeenCalled();

    fireEvent.click(signButton());
    await waitFor(() => expect(placeBetHook.current.placeBet).toHaveBeenCalledOnce());
    expect(signBet).toHaveBeenCalledTimes(2);
  });

  it.each([smartWallet, undefined])("places an order for the active wallet case-insensitively with smart account %s", async (smartAccount) => {
    placeBetHook.current.smartAccount = smartAccount;
    const sender = smartAccount ?? eoaWallet;
    signBet.mockResolvedValue(signedOrder(sender.toLowerCase() as `0x${string}`));
    render(<BetConfirmationFlow />, { wrapper });
    fireEvent.click(signButton());

    await waitFor(() => expect(placeBetHook.current.placeBet).toHaveBeenCalledOnce());
  });

  it("blocks a signed order if the sending wallet changes while the request is pending", async () => {
    let resolveOrder!: (order: SignBetResponse) => void;
    signBet.mockReturnValueOnce(new Promise<SignBetResponse>((resolve) => { resolveOrder = resolve; }));
    const { rerender } = render(<BetConfirmationFlow />, { wrapper });
    fireEvent.click(signButton());
    await waitFor(() => expect(signBet).toHaveBeenCalledOnce());

    placeBetHook.current.smartAccount = undefined;
    rerender(<BetConfirmationFlow />);
    resolveOrder(signedOrder());

    expect(await screen.findByText(walletMismatchText)).toBeVisible();
    expect(placeBetHook.current.placeBet).not.toHaveBeenCalled();
  });

  it("blocks an order if the response omits the signed wallet", async () => {
    signBet.mockResolvedValue({ ...signedOrder(), message: undefined });
    render(<BetConfirmationFlow />, { wrapper });
    fireEvent.click(signButton());

    expect(await screen.findByText("Your bet couldn't be placed. Tap Sign & Place Bet to try again.")).toBeVisible();
    expect(placeBetHook.current.placeBet).not.toHaveBeenCalled();
  });
});

describe("confirm screen: InvalidSigner diagnostics", () => {
  const retryText = "We couldn't verify this order. Tap Sign & Place Bet to try again.";

  it("opens the panel for a viem InvalidSigner revert alongside the friendly retry message", async () => {
    placeBetHook.current.placeBet.mockRejectedValue(new ContractFunctionRevertedError({
      abi: GOALFI_VAULT_ABI,
      data: invalidSignerData,
      functionName: "placeBet",
    }));
    render(<BetConfirmationFlow />, { wrapper });
    fireEvent.click(signButton());

    expect(await screen.findByText(retryText)).toBeVisible();
    expect(screen.getByRole("button", { name: /Hide debug info/ })).toBeVisible();
    expect(screen.getAllByText(/--rpc-url "\$BASE_SEPOLIA_RPC_URL"/)).toHaveLength(2);
    expect(screen.queryByText(/sepolia\.base\.org/)).toBeNull();
  });

  it("opens the panel for an asynchronous write error reported as a selector", async () => {
    const { rerender } = render(<BetConfirmationFlow />, { wrapper });
    fireEvent.click(signButton());
    await waitFor(() => expect(placeBetHook.current.placeBet).toHaveBeenCalledOnce());

    placeBetHook.current.error = new Error(`placeBet reverted with the following signature: ${invalidSignerData}`);
    await act(async () => rerender(<BetConfirmationFlow />));

    expect(await screen.findByText(retryText)).toBeVisible();
    expect(screen.getByRole("button", { name: /Hide debug info/ })).toBeVisible();
  });
});

describe("confirm screen: engine refusals (QA #35, #59)", () => {
  it("words a full match in our own text, never the engine's", async () => {
    signBet.mockRejectedValue(
      new RiskEngineHttpError(409, "GoalFi Risk: Risk limit exceeded for match 1", { code: "RISK_LIMIT_EXCEEDED", message: "GoalFi Risk: Risk limit exceeded for match 1" }),
    );
    render(<BetConfirmationFlow />, { wrapper });
    fireEvent.click(signButton());

    expect(await screen.findByText("Not enough room on this match right now. Tap Back and lower your stake.")).toBeVisible();
    expect(screen.queryByText(/GoalFi Risk/)).toBeNull();
    expect(screen.getByRole("button", { name: /Back/ })).toBeVisible();
    expectNotInActive();
  });

  it("shows the pool-capacity message when /sign-bet refuses and sends no transaction", async () => {
    signBet.mockRejectedValueOnce(
      new RiskEngineHttpError(409, "GoalFi Risk: insufficient vault liquidity", { code: "INSUFFICIENT_LIQUIDITY" }),
    );
    render(<BetConfirmationFlow />, { wrapper });
    fireEvent.click(signButton());

    expect(await screen.findByText(/betting pool.*Your stake was not taken.*Tap Back/)).toBeVisible();
    expect(screen.queryByText(/GoalFi Risk/)).toBeNull();
    expect(placeBetHook.current.placeBet).not.toHaveBeenCalled();
    expectNotInActive();
  });

  it("shows the same pool-capacity message if vault utilization has changed by the write", async () => {
    const data = encodeErrorResult({ abi: GOALFI_VAULT_ABI, errorName: "UtilizationTooHigh" });
    placeBetHook.current.placeBet.mockRejectedValueOnce(new ContractFunctionRevertedError({
      abi: GOALFI_VAULT_ABI,
      data,
      functionName: "placeBet",
    }));
    render(<BetConfirmationFlow />, { wrapper });
    fireEvent.click(signButton());

    expect(await screen.findByText(/betting pool.*Your stake was not taken.*Tap Back/)).toBeVisible();
    expectNotInActive();
  });

  it("applies a suggested stake and waits for the player to sign again", async () => {
    signBet.mockRejectedValueOnce(
      new RiskEngineHttpError(409, "GoalFi Risk: forward booking full", { code: "FORWARD_BOOKING_FULL", counterOffer: { maxStake: 4 } }),
    );
    render(<BetConfirmationFlow />, { wrapper });
    fireEvent.click(signButton());

    expect(await screen.findByText(/Tap Use suggested stake/)).toBeVisible();
    expect(screen.queryByText(/GoalFi Risk|forward booking full/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Use suggested stake" }));

    expect(useAppStore.getState().betFlowStake).toBe(4_000_000n);
    expect(signBet).toHaveBeenCalledOnce();
    expect(placeBetHook.current.placeBet).not.toHaveBeenCalled();

    fireEvent.click(signButton());
    await waitFor(() => expect(placeBetHook.current.placeBet).toHaveBeenCalledOnce());
  });

  it("never shows an unknown 4xx's raw text", async () => {
    signBet.mockRejectedValue(new RiskEngineHttpError(422, "GoalFi Risk: exposure calc failed (a=1,b=2)", { code: "SOMETHING_NEW" }));
    render(<BetConfirmationFlow />, { wrapper });
    fireEvent.click(signButton());

    expect(await screen.findByText("Your bet couldn't be placed. Tap Sign & Place Bet to try again.")).toBeVisible();
    expect(screen.queryByText(/exposure calc/)).toBeNull();
  });
});

describe("confirm screen: vault paused (QA #53)", () => {
  it("blocks Sign & Place Bet and says so while the vault is paused", () => {
    useAppStore.setState({ bettingPaused: true } as never);
    render(<BetConfirmationFlow />, { wrapper });
    expect(signButton()).toBeDisabled();
    expect(screen.getByText("Betting is paused right now. Tap Back and try again shortly.")).toBeVisible();
    fireEvent.click(signButton());
    expect(signBet).not.toHaveBeenCalled();
  });

  it("says nothing was charged when the engine answers a paused code", async () => {
    signBet.mockRejectedValue(new RiskEngineHttpError(409, "Vault paused", { code: "VAULT_PAUSED" }));
    render(<BetConfirmationFlow />, { wrapper });
    fireEvent.click(signButton());
    expect(await screen.findByText("Betting is paused. Nothing was charged. Tap Back and try again shortly.")).toBeVisible();
    expectNotInActive();
  });

  it("maps a plain wallet's EnforcedPause write error instead of printing it", async () => {
    const { rerender } = render(<BetConfirmationFlow />, { wrapper });
    fireEvent.click(signButton());
    await waitFor(() => expect(placeBetHook.current.placeBet).toHaveBeenCalled());

    const data = encodeErrorResult({ abi: GOALFI_VAULT_ABI, errorName: "EnforcedPause" } as never);
    placeBetHook.current = {
      ...placeBetHook.current,
      error: new Error(`The contract function "placeBet" reverted with the following signature:\n${data}\n\nContract Call:\n  address: 0x1234`),
    };
    await act(async () => rerender(<BetConfirmationFlow />));

    expect(await screen.findByText("Betting is paused. Nothing was charged. Tap Back and try again shortly.")).toBeVisible();
    expect(screen.queryByText(/Contract Call|0x[0-9a-f]{8}/)).toBeNull();
    expectNotInActive();
  });

  it("a reverted receipt is not 'Transaction failed', and becomes the paused line if the vault is paused", async () => {
    pausedRead.refetch.mockResolvedValue({ data: true });
    const { rerender } = render(<BetConfirmationFlow />, { wrapper });
    fireEvent.click(signButton());
    await waitFor(() => expect(placeBetHook.current.placeBet).toHaveBeenCalled());

    placeBetHook.current = {
      ...placeBetHook.current,
      receipt: { isSuccess: true, isError: false, isLoading: false, data: { status: "reverted" } },
    };
    await act(async () => rerender(<BetConfirmationFlow />));

    expect(await screen.findByText("Betting is paused. Nothing was charged. Tap Back and try again shortly.")).toBeVisible();
    expect(screen.queryByText("Transaction failed")).toBeNull();
    expectNotInActive();
  });

  it("a reverted receipt with the vault open gets the generic line naming Sign & Place Bet", async () => {
    const { rerender } = render(<BetConfirmationFlow />, { wrapper });
    fireEvent.click(signButton());
    await waitFor(() => expect(placeBetHook.current.placeBet).toHaveBeenCalled());

    placeBetHook.current = {
      ...placeBetHook.current,
      receipt: { isSuccess: true, isError: false, isLoading: false, data: { status: "reverted" } },
    };
    await act(async () => rerender(<BetConfirmationFlow />));

    expect(await screen.findByText("Your bet couldn't be placed. Tap Sign & Place Bet to try again.")).toBeVisible();
    expectNotInActive();
  });
});

describe("confirm screen: capped parlay's Change stake (QA #27)", () => {
  it("does what Back does: closes the slip so the stake can be changed", async () => {
    useAppStore.getState().openBetFlow("parlay", {
      odds: 10_000,
      stake: 10_000_000n,
      legs: [1, 2, 3].map((n) => ({ id: `l${n}`, matchId: String(n), matchLabel: `H${n} vs A${n}`, selection: `H${n}`, odds: 2_000, kickoffTime: Math.floor(Date.now() / 1000) + 86_400 })),
    });
    signBet.mockRejectedValue(
      new RiskEngineHttpError(409, "capped", { code: "PAYOUT_CAPPED", latest: { estimatedPayout: 50, maxEffectiveStake: 5 } }),
    );
    render(<BetConfirmationFlow />, { wrapper });
    fireEvent.click(signButton());
    fireEvent.click(await screen.findByRole("button", { name: "Change stake" }));
    expect(useAppStore.getState().betFlowOpen).toBe(false);
  });
});
