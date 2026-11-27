import { useEffect, useState } from "react";

/**
 * The current time, refreshed every `intervalMs`. Use it for countdowns ("due in 3 h") so the
 * component re-renders as time passes, instead of reading the clock during render.
 */
export function useNow(intervalMs = 60_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}
