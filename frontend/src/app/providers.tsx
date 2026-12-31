"use client";
import type { Session } from "next-auth";
import { SessionProvider, useSession } from "next-auth/react";
import { useSyncExternalStore } from "react";
import { readAdminViewRole, type ViewRole } from "@/lib/viewRole";

const VIEW_ROLE_EVENT = "aisana-view-role";
function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(VIEW_ROLE_EVENT, callback);
  return () => { window.removeEventListener("storage", callback); window.removeEventListener(VIEW_ROLE_EVENT, callback); };
}

export function useActiveRole() {
  const { data: session, status } = useSession();
  const isAdmin = session?.user.role === "admin" || session?.user.role === "teacher";
  const viewRole = useSyncExternalStore<ViewRole>(subscribe, readAdminViewRole, () => "teacher");
  function setViewRole(next: ViewRole) {
    if (!isAdmin) return;
    window.localStorage.setItem("aisana-admin-view-role", next);
    window.dispatchEvent(new Event(VIEW_ROLE_EVENT));
  }
  return { role: isAdmin ? viewRole : "student", setViewRole, isAdmin, status };
}

export default function Providers({ session, children }: { session: Session | null; children: React.ReactNode }) {
  return <SessionProvider session={session}>{children}</SessionProvider>;
}
