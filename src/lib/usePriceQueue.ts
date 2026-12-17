// Fetches warframe.market prices one at a time, in the order given, skipping fresh cache hits.
// The backend also spaces requests out; doing it here keeps the order meaningful (the list's
// first rows get priced first) and lets the UI show "priced 40 of 120" next to the list.

import { useEffect, useRef, useState } from "react";
import { backend } from "./backend";
import { queryClient } from "./queries";
import type { MarketPrice } from "./types";

const FRESH_MS = 60 * 60 * 1000;

export function usePriceQueue(slugs: string[], enabled: boolean) {
  const [done, setDone] = useState(0);
  const [running, setRunning] = useState(false);
  const key = slugs.join("|");
  const generation = useRef(0);

  useEffect(() => {
    if (!enabled || slugs.length === 0) return;
    const gen = ++generation.current;
    let cancelled = false;
    setRunning(true);

    (async () => {
      let count = 0;
      for (const slug of slugs) {
        if (cancelled || gen !== generation.current) return;
        const state = queryClient.getQueryState<MarketPrice>(["price", slug]);
        const fresh = state?.data && Date.now() - state.dataUpdatedAt < FRESH_MS;
        if (!fresh) {
          try {
            const price = await backend.marketPrice(slug);
            queryClient.setQueryData(["price", slug], price);
          } catch {
            // Unknown on the market or a hiccup: leave it unpriced, keep going.
            queryClient.setQueryData(["price", slug], { slug, sell: null, buy: null, fetchedAt: Date.now() });
          }
        }
        count += 1;
        if (!cancelled) setDone(count);
      }
      if (!cancelled) setRunning(false);
    })();

    return () => {
      cancelled = true;
      setRunning(false);
    };
    // `key` stands for `slugs`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);

  return { done, total: slugs.length, running };
}
