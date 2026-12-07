import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { RetryNotice } from "@/components/RetryNotice";
import { RiskExposureCard } from "@/components/dashboard/RiskExposureCard";
import { protectionTierMeta } from "@/lib/reserveTiers";

/**
 * UX-3. Four dashboard cards had each grown their own copy of the "could not load, retry"
 * block, and every copy carried the same two defects. These pin the fixed shape so the next
 * card to need one inherits it rather than copying a fifth time.
 */
describe("RetryNotice", () => {
  it("interrupts rather than waits — the panel's numbers have been replaced", () => {
    render(<RetryNotice message="Waiting for the engine." retryLabel="Retry X" onRetry={() => {}} />);

    // role="alert", not aria-live="polite": this explains missing content the user asked for.
    expect(screen.getByRole("alert").textContent).toContain("Waiting for the engine.");
  });

  it("names the panel on the button, so two on one screen are distinguishable", () => {
    render(
      <>
        <RetryNotice message="down" retryLabel="Retry dividend records" onRetry={() => {}} />
        <RetryNotice message="down" retryLabel="Retry risk exposure" onRetry={() => {}} />
      </>,
    );

    expect(screen.getByRole("button", { name: "Retry dividend records" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retry risk exposure" })).toBeTruthy();
  });

  it("keeps a 44px hit area without growing the box that was design-QA'd", () => {
    render(<RetryNotice message="down" retryLabel="Retry X" onRetry={() => {}} />);
    const button = screen.getByRole("button", { name: "Retry X" });

    // The overlay carries the target size; the button itself keeps its p-1 footprint.
    expect(button.className).toContain("after:size-11");
    expect(button.className).toContain("p-1");
    expect(button.className).not.toContain("min-h-11");
  });

  it("is a real button, so it is focusable and fires on activation", () => {
    const onRetry = vi.fn();
    render(<RetryNotice message="down" retryLabel="Retry X" onRetry={onRetry} />);
    const button = screen.getByRole("button", { name: "Retry X" }) as HTMLButtonElement;

    // type="button" matters: these sit inside the sheets' forms, and a submit would navigate.
    expect(button.type).toBe("button");
    button.focus();
    expect(button).toBe(document.activeElement);
    fireEvent.click(button);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("carries a visible focus ring — the icon alone gives no focus affordance", () => {
    render(<RetryNotice message="down" retryLabel="Retry X" onRetry={() => {}} />);
    expect(screen.getByRole("button", { name: "Retry X" }).className).toContain(
      "focus-visible:ring-2",
    );
  });
});

/**
 * UX-1's layout half. The risk card stated what the reserve would *not* cover and stopped
 * there, which is the gap the row was opened for.
 */
describe("Risk exposure action note", () => {
  const props = {
    data: null,
    loading: false,
    unavailableReason: null,
    masked: false,
    onRetry: () => {},
  };

  it("names the levers at the Fully Shared floor, where there is no cover to wait for", () => {
    render(<RiskExposureCard {...props} tier={protectionTierMeta("shared")} />);

    expect(screen.getByText(/holding keeps your full exposure/i)).toBeTruthy();
    expect(screen.getByText(/queued channel/i)).toBeTruthy();
  });

  it("says nothing at Maximum Protection, where an action line would only manufacture alarm", () => {
    render(<RiskExposureCard {...props} tier={protectionTierMeta("maximum")} />);

    expect(screen.queryByText(/holding keeps your full exposure/i)).toBeNull();
    // The absorption note is still there — only the action line is conditional.
    expect(screen.getByText(/covered by the reserve up to 3%/i)).toBeTruthy();
  });

  it("warns the middle tiers about the direction of travel, not about a cliff they are past", () => {
    render(<RiskExposureCard {...props} tier={protectionTierMeta("reduced")} />);
    expect(screen.getByText(/below 5% health the reserve contributes nothing/i)).toBeTruthy();
  });

  it("states a mechanism, never a recommendation to stay or leave", () => {
    for (const tier of ["standard", "reduced", "shared"] as const) {
      const note = protectionTierMeta(tier).actionNote ?? "";
      expect(note).not.toMatch(/\byou should\b|\bwe recommend\b|\bconsider\b/i);
    }
  });
});
