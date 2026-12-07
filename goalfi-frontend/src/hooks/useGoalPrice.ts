import { useEffect, useState } from "react";
import { getGoalPrice } from "@/services/riskEngine";

export type GoalPrice = {
  priceUsd: number | null;
  asOf: number | null;
  /** The feed's last round is past the engine's max age (#107): a last price, not a live one. */
  stale: boolean;
  /** Age of the last round in seconds, when known. */
  ageSeconds: number | null;
  loading: boolean;
  unavailableReason: string | null;
};

const EMPTY: GoalPrice = {
  priceUsd: null,
  asOf: null,
  stale: false,
  ageSeconds: null,
  loading: false,
  unavailableReason: "Current $GOAL price is unavailable.",
};

/** Current $GOAL/USD price, independent from the boosted-yield calculation chain. */
export function useGoalPrice(): GoalPrice {
  const [state, setState] = useState<GoalPrice>({ ...EMPTY, loading: true });

  useEffect(() => {
    let cancelled = false;
    getGoalPrice()
      .then((response) => {
        if (cancelled) return;
        const price = Number(response.goalUsdPrice);
        const valid = response.configured && Number.isFinite(price) && price > 0;
        setState({
          priceUsd: valid ? price : null,
          asOf: valid && Number.isFinite(response.asOf) ? response.asOf : null,
          stale: valid && response.stale === true,
          ageSeconds: valid && Number.isFinite(response.ageSeconds) ? (response.ageSeconds as number) : null,
          loading: false,
          unavailableReason: valid ? null : EMPTY.unavailableReason,
        });
      })
      .catch(() => {
        if (!cancelled) setState(EMPTY);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}
