"use client";

import { useEffect, useState } from "react";

type ApiStatus = "checking" | "ok" | "down";

/** Temporary start page: shows that the web app can reach the API through the /api rewrite. */
export default function Home() {
  const [status, setStatus] = useState<ApiStatus>("checking");

  useEffect(() => {
    fetch("/api/health")
      .then((res) => setStatus(res.ok ? "ok" : "down"))
      .catch(() => setStatus("down"));
  }, []);

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-3 p-8">
      <h1 className="text-2xl font-semibold">Rove Commerce Ops</h1>
      <p className="text-zinc-600">
        API status:{" "}
        <span
          className={
            status === "ok"
              ? "text-green-600"
              : status === "down"
                ? "text-red-600"
                : "text-zinc-500"
          }
        >
          {status}
        </span>
      </p>
    </main>
  );
}
