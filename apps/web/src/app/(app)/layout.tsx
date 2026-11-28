"use client";

import { Loader2Icon, MenuIcon, XIcon } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ConfirmProvider } from "@/components/confirm-dialog";
import { requiredPermission } from "@/components/layout/route-access";
import { EmptyState } from "@/components/states";
import { GlobalSearch } from "@/components/layout/global-search";
import { LiveIndicator } from "@/components/layout/live-indicator";
import { NotificationBell } from "@/components/layout/notification-bell";
import { Sidebar } from "@/components/layout/sidebar";
import { UserMenu } from "@/components/layout/user-menu";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { LiveEventsProvider } from "@/lib/live-events";

/**
 * Wraps every logged-in page: sidebar + header.
 * While the session is being restored it shows a spinner; if there's no session it sends the
 * visitor to /login. (This only controls what's SHOWN; the API protects the data itself.)
 */
export default function AppLayout({ children }: LayoutProps<"/">) {
  const { state, can } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    if (state.status === "anonymous") router.replace("/login");
  }, [state.status, router]);

  if (state.status !== "authenticated") {
    return (
      <div
        className="flex min-h-screen items-center justify-center"
        aria-busy="true"
      >
        <Loader2Icon className="size-6 animate-spin text-muted-foreground" />
        <span className="sr-only">Loading</span>
      </div>
    );
  }

  const permission = requiredPermission(pathname);

  return (
    // Live updates run for as long as the user is logged in.
    <LiveEventsProvider>
      <ConfirmProvider>
        {/* Keyboard users can jump past the sidebar straight to the page. */}
        <a
          href="#main"
          className="sr-only z-50 rounded-md bg-background px-3 py-2 text-sm font-medium ring-2 ring-ring focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
        >
          Skip to content
        </a>
        <div className="flex min-h-screen">
          {/* Desktop sidebar */}
          <aside className="hidden w-60 shrink-0 border-r bg-sidebar md:block">
            <Sidebar />
          </aside>

          {/* Mobile sidebar (drawer) */}
          {mobileNavOpen && (
            <div className="fixed inset-0 z-40 md:hidden">
              <button
                className="absolute inset-0 bg-black/40"
                aria-label="Close menu"
                onClick={() => setMobileNavOpen(false)}
              />
              <aside className="relative h-full w-64 border-r bg-sidebar">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="absolute top-2 right-2"
                  aria-label="Close menu"
                  onClick={() => setMobileNavOpen(false)}
                >
                  <XIcon />
                </Button>
                <Sidebar onNavigate={() => setMobileNavOpen(false)} />
              </aside>
            </div>
          )}

          <div className="flex min-w-0 flex-1 flex-col">
            <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur">
              <Button
                variant="ghost"
                size="icon-sm"
                className="md:hidden"
                aria-label="Open menu"
                onClick={() => setMobileNavOpen(true)}
              >
                <MenuIcon />
              </Button>
              <div className="flex flex-1 justify-start">
                <GlobalSearch />
              </div>
              <LiveIndicator />
              <NotificationBell />
              <UserMenu />
            </header>
            <main
              id="main"
              tabIndex={-1}
              className="flex-1 p-4 outline-none md:p-6"
            >
              {/* One permission check for every page, instead of one per page. */}
              {!permission || can(permission) ? (
                children
              ) : (
                <EmptyState
                  className="mx-auto mt-10 max-w-lg"
                  title="Not available for your role"
                  description="Ask an admin if you need access to this page."
                />
              )}
            </main>
          </div>
        </div>
      </ConfirmProvider>
    </LiveEventsProvider>
  );
}
