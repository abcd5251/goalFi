import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render } from "@testing-library/react";
import FloatingToast from "@/components/FloatingToast";

// The auth variant pulls in Coinbase's CSS-bundled components, which node can't import.
vi.mock("@coinbase/cdp-react/components/AuthButton", () => ({ AuthButton: () => null }));
vi.mock("@coinbase/cdp-react/components/SignInModal", () => ({
  SignInModal: () => null,
  SignInModalTrigger: () => null,
}));
import { useAppStore } from "@/store/useAppStore";

/**
 * Designer note (Frame 18): an info explanation closed on the 2.5s notification timer before
 * anyone could read it. Info-button toasts are now sticky — no timer, closed by a tap outside.
 */
describe("sticky info toasts", () => {
  afterEach(() => {
    act(() => useAppStore.getState().clearToast());
    vi.useRealTimers();
  });

  it("outlives the notification timer", () => {
    vi.useFakeTimers();
    render(<FloatingToast />);
    act(() => useAppStore.getState().showToast("Long explanation", { variant: "info", sticky: true }));
    act(() => vi.advanceTimersByTime(60_000));
    expect(useAppStore.getState().toastMessage?.message).toBe("Long explanation");
  });

  it("closes on a tap outside, not on a tap inside", () => {
    const { getByText } = render(<FloatingToast />);
    act(() => useAppStore.getState().showToast("Long explanation", { variant: "info", sticky: true }));

    fireEvent.pointerDown(getByText("Long explanation"));
    expect(useAppStore.getState().toastMessage).not.toBeNull();

    fireEvent.pointerDown(document.body);
    expect(useAppStore.getState().toastMessage).toBeNull();
  });

  it("leaves ordinary notifications on their timer", () => {
    vi.useFakeTimers();
    render(<FloatingToast />);
    act(() => useAppStore.getState().showToast("Address copied", { variant: "info" }));
    act(() => vi.advanceTimersByTime(3_000));
    expect(useAppStore.getState().toastMessage).toBeNull();
  });
});
