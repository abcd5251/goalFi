import { useState } from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import ErrorBoundary from "./ErrorBoundary";

// A component that will intentionally crash when `crash` is true.
const Bomb = ({ crash, message = "boom" }: { crash: boolean; message?: string }) => {
  if (crash) throw new Error(message);
  return <p>Bomb is defused</p>;
};

// Swap the prop in a parent so we can drive the child from a test click.
const CrashHarness = ({ initialCrash = true }: { initialCrash?: boolean }) => {
  const [crash, setCrash] = useState(initialCrash);
  return (
    <ErrorBoundary
      fallbackTitle="Test fallback title"
      fallbackHint="Test fallback hint"
      onReset={() => setCrash(false)}
    >
      <Bomb crash={crash} />
    </ErrorBoundary>
  );
};

// Drive the boundary via resetKeys (switching tabs).
const ResetKeyHarness = () => {
  const [tab, setTab] = useState<"A" | "B">("A");
  return (
    <>
      <button data-testid="switch-tab" onClick={() => setTab((t) => (t === "A" ? "B" : "A"))}>
        switch
      </button>
      <ErrorBoundary
        fallbackTitle="Tab A crashed"
        resetKeys={[tab]}
      >
        {tab === "A" ? <Bomb crash /> : <p>Tab B OK</p>}
      </ErrorBoundary>
    </>
  );
};

describe("ErrorBoundary", () => {
  // React prints the caught error to console.error; silence it to keep
  // the test output clean, but restore the spy afterwards.
  let errorSpy: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    errorSpy.mockRestore();
    cleanup();
  });

  it("renders children normally when nothing throws", () => {
    render(
      <ErrorBoundary>
        <Bomb crash={false} />
      </ErrorBoundary>,
    );
    expect(screen.getByText("Bomb is defused")).toBeInTheDocument();
  });

  it("shows the friendly fallback when a child throws", () => {
    render(
      <ErrorBoundary fallbackTitle="Home feed unavailable" fallbackHint="Try again soon">
        <Bomb crash message="undefined is not a function" />
      </ErrorBoundary>,
    );

    // Fallback copy is visible.
    expect(screen.getByText("Home feed unavailable")).toBeInTheDocument();
    expect(screen.getByText("Try again soon")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toBeInTheDocument();

    // Retry button is present.
    expect(screen.getByRole("button", { name: /try again/i })).toBeInTheDocument();

    // The actual error is visible immediately so production failures are diagnosable.
    expect(screen.getByText(/Error: undefined is not a function/)).toBeInTheDocument();

    // The full stack is revealable via the toggle.
    fireEvent.click(screen.getByRole("button", { name: /show stack/i }));
    expect(screen.getByRole("button", { name: /hide stack/i })).toBeInTheDocument();

    // And hideable again while the concise error remains visible.
    fireEvent.click(screen.getByRole("button", { name: /hide stack/i }));
    expect(screen.getByText(/Error: undefined is not a function/)).toBeInTheDocument();

    // Error was logged.
    expect(errorSpy).toHaveBeenCalled();
  });

  it("recovers when the user taps Try again and the onReset callback clears the crash", () => {
    render(<CrashHarness />);

    // Initial crash -> fallback.
    expect(screen.getByText("Test fallback title")).toBeInTheDocument();

    // Tap retry; onReset flips crash=false.
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));

    // Now the child renders its success state.
    expect(screen.getByText("Bomb is defused")).toBeInTheDocument();
    // And the fallback is gone.
    expect(screen.queryByText("Test fallback title")).not.toBeInTheDocument();
  });

  it("auto-resets when a value in resetKeys changes (e.g. switching tabs)", () => {
    render(<ResetKeyHarness />);

    // Tab A crashes -> fallback visible.
    expect(screen.getByText("Tab A crashed")).toBeInTheDocument();

    // Switch tab; resetKeys change should clear the error state.
    fireEvent.click(screen.getByTestId("switch-tab"));

    expect(screen.getByText("Tab B OK")).toBeInTheDocument();
    expect(screen.queryByText("Tab A crashed")).not.toBeInTheDocument();
  });
});
