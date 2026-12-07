import { describe, expect, it, vi } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import { useHorizontalSwipe } from "@/hooks/useHorizontalSwipe";

/**
 * The swipe gesture shares a surface with vertical scrolling and with taps, so
 * the guards matter more than the happy path: a feed that changed tabs on every
 * scroll, or on a tap that drifted a few pixels, would be worse than no gesture.
 */
const TABS = ["A", "B", "C"] as const;

const Harness = ({
  active,
  onChange,
  enabled,
}: {
  active: string;
  onChange: (next: string) => void;
  enabled?: boolean;
}) => {
  const swipe = useHorizontalSwipe<string>({ items: TABS, active, onChange, enabled });
  return (
    <div {...swipe}>content</div>
  );
};

/** One-finger drag from (x, y) by (dx, dy). */
const drag = (
  element: HTMLElement,
  { x = 200, y = 300, dx = 0, dy = 0 }: { x?: number; y?: number; dx?: number; dy?: number },
) => {
  fireEvent.touchStart(element, { touches: [{ clientX: x, clientY: y }] });
  fireEvent.touchEnd(element, {
    changedTouches: [{ clientX: x + dx, clientY: y + dy }],
  });
};

// Some cases render twice, and RTL's queries are document-scoped even when
// destructured, so the surface comes off this render's own container.
const setup = (active: string, enabled?: boolean) => {
  const onChange = vi.fn();
  const { container } = render(
    <Harness active={active} onChange={onChange} enabled={enabled} />,
  );
  return { onChange, surface: container.firstChild as HTMLElement };
};

describe("useHorizontalSwipe", () => {
  it("advances on a leftward swipe and retreats on a rightward one", () => {
    const left = setup("B");
    drag(left.surface, { dx: -120 });
    expect(left.onChange).toHaveBeenCalledWith("C");

    const right = setup("B");
    drag(right.surface, { dx: 120 });
    expect(right.onChange).toHaveBeenCalledWith("A");
  });

  it("stops at both ends instead of wrapping", () => {
    const first = setup("A");
    drag(first.surface, { dx: 120 });
    expect(first.onChange).not.toHaveBeenCalled();

    const last = setup("C");
    drag(last.surface, { dx: -120 });
    expect(last.onChange).not.toHaveBeenCalled();
  });

  it("ignores a short drag, so a tap that drifted stays a tap", () => {
    const { onChange, surface } = setup("A");
    drag(surface, { dx: -20 });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("ignores a mostly-vertical drag, so scrolling does not change tabs", () => {
    const { onChange, surface } = setup("A");
    drag(surface, { dx: -100, dy: -400 });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("ignores a multi-touch gesture", () => {
    const { onChange, surface } = setup("A");
    fireEvent.touchStart(surface, {
      touches: [
        { clientX: 200, clientY: 300 },
        { clientX: 260, clientY: 300 },
      ],
    });
    fireEvent.touchEnd(surface, { changedTouches: [{ clientX: 80, clientY: 300 }] });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("does nothing while disabled", () => {
    const { onChange, surface } = setup("A", false);
    drag(surface, { dx: -120 });
    expect(onChange).not.toHaveBeenCalled();
  });
});
