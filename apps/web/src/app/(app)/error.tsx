"use client";

import { useEffect } from "react";
import { ErrorState } from "@/components/states";

/**
 * If a page crashes while rendering (a bug, not a failed request), Next.js shows this inside
 * the normal layout instead of a blank screen. The sidebar keeps working, and "Try again"
 * re-renders the page.
 */
export default function PageError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <ErrorState
      className="mx-auto mt-10 max-w-lg"
      error={new Error("Something went wrong on this page.")}
      onRetry={reset}
    />
  );
}
