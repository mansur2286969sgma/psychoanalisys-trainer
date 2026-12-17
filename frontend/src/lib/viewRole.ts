export type AccountRole = "admin" | "teacher" | "student";
export type ViewRole = "teacher" | "student";

export function resolveViewRole(accountRole: AccountRole, requested: string | null): ViewRole {
  const isStaff = accountRole === "admin" || accountRole === "teacher";
  if (isStaff && requested === "student") return "student";
  return isStaff ? "teacher" : "student";
}

export function readAdminViewRole(): ViewRole {
  if (typeof window !== "undefined" && window.localStorage.getItem("aisana-admin-view-role") === "student") {
    return "student";
  }
  return "teacher";
}
