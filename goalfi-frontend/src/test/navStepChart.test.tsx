import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { NavStepChart } from "@/components/NavStepChart";

/** The live `/vault/nav-curve` payload — two settlements, minutes apart. */
const POINTS = [
  { nav: 1.01511, atUnix: 1787685907 },
  { nav: 1.015757, atUnix: 1787693762 },
];

/** 1787693762 plus a day, so the latest level has visible width before the right edge. */
const NOW = 1787780162;

const pathOf = (container: HTMLElement) =>
  container.querySelector("path[data-series='nav']")?.getAttribute("d") ?? "";

describe("NavStepChart", () => {
  /**
   * APR spec §3.3: NAV only jumps at the moment of settlement and is flat otherwise. A smoothly
   * interpolated line would tell the user NAV drifts continuously, which is false — so each
   * point holds its level until the next settlement, giving a horizontal-then-vertical pair.
   */
  it("holds each level flat, then jumps — never interpolates between settlements", () => {
    const { container } = render(<NavStepChart points={POINTS} nowUnix={NOW} />);
    const d = pathOf(container);
    // Two L commands per transition: one carrying the OLD level to the new x, one stepping.
    const commands = d.match(/L /g) ?? [];
    expect(commands.length).toBeGreaterThanOrEqual(3);

    // The step is visible as two L points sharing an x with different y values.
    const coords = Array.from(d.matchAll(/L ([\d.]+) ([\d.]+)/g)).map((m) => [
      Number(m[1]),
      Number(m[2]),
    ]);
    const sharedX = coords.filter(([x], i) => coords.some(([x2], j) => i !== j && x === x2));
    expect(sharedX.length).toBeGreaterThanOrEqual(2);
    expect(sharedX[0][1]).not.toBe(sharedX[1][1]);
  });

  /**
   * The x axis runs to NOW, so the latest level owns the stretch from its settlement to the
   * right edge (332px fallback width - 2.5) instead of collapsing to zero width there.
   */
  it("carries the last level to the right edge, because that is the NAV now", () => {
    const { container } = render(<NavStepChart points={POINTS} nowUnix={NOW} />);
    const d = pathOf(container);
    expect(d).toMatch(/L 329.5 /);
    const xs = Array.from(d.matchAll(/[ML] ([\d.]+) /g)).map((m) => Number(m[1]));
    // The step happens well before the right edge.
    expect(xs[xs.length - 2]).toBeLessThan(329.5 - 50);
  });

  /** Figma 2748:5154 / 2748:5156: a marker and a value pill on the highest and lowest levels. */
  it("marks the highest and lowest levels with their values", () => {
    const { container } = render(<NavStepChart points={POINTS} nowUnix={NOW} />);
    expect(container.querySelectorAll("circle").length).toBe(2);
    expect(container.textContent).toContain("$1.0158");
    expect(container.textContent).toContain("$1.0151");
  });

  it("marks a flat window once, on the latest settlement", () => {
    const flat = [
      { nav: 1.02, atUnix: 1787685907 },
      { nav: 1.02, atUnix: 1787693762 },
    ];
    const { container } = render(<NavStepChart points={flat} nowUnix={NOW} />);
    expect(container.querySelectorAll("circle").length).toBe(1);
  });

  it("renders a single point as a level rather than crashing on a zero time span", () => {
    const { container } = render(<NavStepChart points={[POINTS[0]]} nowUnix={POINTS[0].atUnix} />);
    expect(pathOf(container)).not.toContain("NaN");
    expect(container.textContent).toContain("$1.0151");
  });

  it("says there is no history instead of drawing an empty axis", () => {
    const { container } = render(<NavStepChart points={[]} />);
    expect(container.textContent).toMatch(/No settlements in this window yet/);
  });

  it("reports a failed fetch rather than an empty chart", () => {
    const { container } = render(
      <NavStepChart points={[]} unavailableReason="NAV history is unavailable right now." />,
    );
    expect(container.textContent).toMatch(/unavailable/);
  });

  /**
   * A 0.06% move between two settlements must not fill the plot height and read as a crash.
   * The axis has a minimum span so a small real move looks small.
   */
  it("keeps a tiny NAV move looking tiny", () => {
    const { container } = render(<NavStepChart points={POINTS} nowUnix={NOW} />);
    const coords = Array.from(pathOf(container).matchAll(/([\d.]+) ([\d.]+)/g)).map((m) =>
      Number(m[2]),
    );
    const spread = Math.max(...coords) - Math.min(...coords);
    // The level band is 44px tall; a 0.0006 move should occupy a small slice of it.
    expect(spread).toBeLessThan(15);
  });

  it("masks the numeric labels in privacy mode", () => {
    const { container } = render(<NavStepChart points={POINTS} masked />);
    expect(container.textContent).toContain("••••");
    expect(container.textContent).not.toContain("1.01");
  });
});
