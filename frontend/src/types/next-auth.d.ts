import type { DefaultSession } from "next-auth";

type UserRole = "student" | "teacher" | "admin";
type AuthProvider = "google" | "credentials";

declare module "next-auth" {
  interface User {
    role: UserRole;
    authProvider?: AuthProvider;
  }

  interface Session {
    user: {
      id: string;
      role: UserRole;
      authProvider: AuthProvider;
    } & DefaultSession["user"];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id?: string;
    role?: UserRole;
    authProvider?: AuthProvider;
  }
}
