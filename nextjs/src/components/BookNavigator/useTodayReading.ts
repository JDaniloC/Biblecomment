"use client";

import { useEffect, useState } from "react";
import { getReadingForDate } from "@/lib/reading-plan";

export type TodayReading = ReturnType<typeof getReadingForDate>;

type AnchorPayload = { anchorDateUtc: number; anchorIndex: number } | undefined;

// Memoize in module scope so multiple mounts (BooksIndex + BookNavigator)
// share a single network request per page load. Cleared on failure so retries work.
let anchorRequest: Promise<AnchorPayload> | null = null;

function fetchAnchor(): Promise<AnchorPayload> {
  anchorRequest ??= fetch("/api/config/reading-plan")
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => {
      if (data && typeof data.anchorDateUtc === "number" && typeof data.anchorIndex === "number") {
        return { anchorDateUtc: data.anchorDateUtc, anchorIndex: data.anchorIndex };
      }
      return undefined;
    })
    .catch((err) => {
      anchorRequest = null;
      throw err;
    });
  return anchorRequest;
}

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
    fetchAnchor()
      .then((anchor) => apply(anchor))
      .catch(() => apply());
    return () => {
      cancelled = true;
    };
  }, []);

  return today;
}
