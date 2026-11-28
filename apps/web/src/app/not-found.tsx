import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

/** Any URL that doesn't match a page. */
export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <p className="text-sm font-medium text-muted-foreground">404</p>
      <h1 className="text-2xl font-semibold tracking-tight">Page not found</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        The link may be wrong, or the page has moved.
      </p>
      <Link href="/dashboard" className={buttonVariants()}>
        Go to the dashboard
      </Link>
    </main>
  );
}
