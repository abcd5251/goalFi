import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SelectionStatusInput, SelectionStatusResult } from "@/lib/api";
import { fetchSelectionStatuses, selectionStatusKey } from "@/lib/selectionStatus";

/** Spec #113/#56: every 5–10 s while the cart is open. */
export const SELECTION_STATUS_POLL_MS = 7_000;

export type SelectionStatuses = (SelectionStatusResult | undefined)[];

/**
 * Polls `POST /matches/selections/status` for the given picks while `enabled`, and exposes
 * `refresh()` for the check right before Confirm. Statuses are in input order; an entry is
 * `undefined` while unknown (not asked yet, endpoint absent, request failed), which callers
 * must treat as "no information", never as suspended.
 */
export function useSelectionStatuses(
  inputs: readonly (SelectionStatusInput | null)[],
  enabled: boolean,
): { statuses: SelectionStatuses; refresh: () => Promise<SelectionStatuses | null> } {
  const key = inputs.map(selectionStatusKey).join("|");
  const inputsRef = useRef(inputs);
  inputsRef.current = inputs;
  const [state, setState] = useState<{ key: string; statuses: SelectionStatuses }>({ key: "", statuses: [] });

  const refresh = useCallback(async () => {
    const asked = inputsRef.current;
    const askedKey = asked.map(selectionStatusKey).join("|");
    const result = await fetchSelectionStatuses(asked);
    // Only the answer for the picks still on screen may land.
    if (result && askedKey === inputsRef.current.map(selectionStatusKey).join("|")) {
      setState({ key: askedKey, statuses: result });
    }
    return result;
  }, []);

  useEffect(() => {
    if (!enabled || inputsRef.current.every((input) => input === null)) return;
    let cancelled = false;
    const tick = () => {
      if (cancelled || (typeof document !== "undefined" && document.visibilityState === "hidden")) return;
      void refresh();
    };
    tick();
    const id = window.setInterval(tick, SELECTION_STATUS_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [enabled, key, refresh]);

  const statuses = useMemo<SelectionStatuses>(
    () => (enabled && state.key === key ? state.statuses : inputs.map(() => undefined)),
    // `inputs` only matters through `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [enabled, state, key],
  );

  return { statuses, refresh };
}
