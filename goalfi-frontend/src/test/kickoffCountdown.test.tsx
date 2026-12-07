import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { useKickoffCountdown } from "@/hooks/useKickoffCountdown";

const NOW = new Date("2026-07-08T12:00:00.000Z").getTime();

let renders = 0;

const Probe = ({ kickoffUtc, isLive = false }: { kickoffUtc: number; isLive?: boolean }) => {
  renders += 1;
  const { countdownClock, locked, showCountdown } = useKickoffCountdown({ kickoffUtc }, isLive);
  return <span data-testid="probe">{`${countdownClock}|${locked}|${showCountdown}`}</span>;
};

const readProbe = () => screen.getByTestId("probe").textContent;

describe("useKickoffCountdown", () => {
  beforeEach(() => {
    renders = 0;
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("counts down to betting close once per second", () => {
    render(<Probe kickoffUtc={NOW / 1000 + 3660} />);
    expect(readProbe()).toBe("01:00:00|false|true");

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(readProbe()).toBe("00:59:59|false|true");
  });

  it("shares one timer across every consumer", () => {
    render(
      <>
        <Probe kickoffUtc={NOW / 1000 + 3660} />
        <Probe kickoffUtc={NOW / 1000 + 7260} />
        <Probe kickoffUtc={NOW / 1000 + 10860} />
      </>,
    );

    expect(vi.getTimerCount()).toBe(1);
  });

  it("stops re-rendering once kickoff has passed", () => {
    render(<Probe kickoffUtc={NOW / 1000 - 1} />);
    expect(readProbe()).toBe("00:00:00|true|false");

    const rendersAfterMount = renders;
    act(() => {
      vi.advanceTimersByTime(10_000);
    });

    expect(renders).toBe(rendersAfterMount);
    expect(readProbe()).toBe("00:00:00|true|false");
  });
});
