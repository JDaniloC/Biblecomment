"use client";

import { useEffect, useState } from "react";
import { getReadingForDate } from "@/lib/reading-plan";

export type TodayReading = ReturnType<typeof getReadingForDate>;

/**
 * Today's chapter in the Reavivados Por Sua Palavra plan. Resolved in an effect, so
 * the server and the first client paint agree.
 */
export function useTodayReading(): TodayReading | null {
  const [today, setToday] = useState<TodayReading | null>(null);

  useEffect(() => {
    // A moderator can move the plan's anchor (/api/config/reading-plan) if RPSP
    // slips; without it getReadingForDate uses the compiled default.
    let cancelled = false;
    const apply = (anchor?: { anchorDateUtc: number; anchorIndex: number }) => {
      if (cancelled) return;
      setToday(anchor ? getReadingForDate(new Date(), anchor) : getReadingForDate(new Date()));
    };
    fetch("/api/config/reading-plan")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data.anchorDateUtc === "number" && typeof data.anchorIndex === "number") {
          apply({ anchorDateUtc: data.anchorDateUtc, anchorIndex: data.anchorIndex });
        } else {
          apply();
        }
      })
      .catch(() => apply());
    return () => {
      cancelled = true;
    };
  }, []);

  return today;
}
