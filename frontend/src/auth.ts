import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import bcrypt from "bcryptjs";
import { clientAddress, countAttempt, recentAttempts } from "@/lib/attempts";
import { prisma } from "@/lib/prisma";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const DEMO_LIFETIME = 7 * DAY;

type Role = "student" | "teacher" | "admin";

function parseEmailList(raw: string | undefined): Set<string> {
  return new Set(
    (raw ?? "")
      .split(",")
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean)
  );
}

function resolveGoogleRole(email: string): Role {
  const normalized = email.trim().toLowerCase();
  if (parseEmailList(process.env.ADMIN_EMAILS).has(normalized)) return "admin";
  if (parseEmailList(process.env.TEACHER_EMAILS).has(normalized)) return "teacher";
  return "student";
}

function normalizeRole(role: string | undefined): Role {
  if (role === "admin") return "admin";
  if (role === "teacher") return "teacher";
  return "student";
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  secret:
    process.env.AUTH_SECRET ??
    (process.env.NODE_ENV === "production" ? undefined : "local-development-only-change-before-deployment"),
  session: { strategy: "jwt", maxAge: 8 * 60 * 60 },
  pages: { signIn: "/login" },
  providers: [
    Google({
      clientId: process.env.AUTH_GOOGLE_ID,
      clientSecret: process.env.AUTH_GOOGLE_SECRET,
    }),
    // Демо-вход без регистрации: каждый посетитель получает свой временный аккаунт студента.
    Credentials({
      id: "demo",
      name: "Demo",
      credentials: {},
      authorize: async (_, request) => {
        if (process.env.DEMO_ENABLED !== "true") return null;
        // Лимит с запасом: у целой аудитории может быть один адрес.
        if (countAttempt(`demo:${clientAddress(request.headers)}`, 60 * MINUTE) > 60) return null;
        await prisma.user.deleteMany({ where: { email: { endsWith: "@demo.local" }, createdAt: { lt: new Date(Date.now() - DEMO_LIFETIME) } } });
        const email = `demo-${crypto.randomUUID().slice(0, 12)}@demo.local`;
        const user = await prisma.user.create({ data: { email, name: "Demo student", role: "student" } });
        return { id: user.id, email: user.email, name: user.name ?? undefined, role: "student", authProvider: "credentials" };
      },
    }),
    Credentials({
      credentials: { email: {}, password: {}, admin: {} },
      authorize: async (credentials, request) => {
        if (typeof credentials?.email !== "string" || typeof credentials?.password !== "string") return null;
        const identifier = credentials.email.trim().toLowerCase();
        const failures = `login:${identifier}:${clientAddress(request.headers)}`;
        if (recentAttempts(failures, 15 * MINUTE).length >= 10) return null;
        const reject = () => { countAttempt(failures, 15 * MINUTE); return null; };
        const adminMode = credentials.admin === "true";
        const configuredLogin = (process.env.ADMIN_LOGIN ?? "admin").toLowerCase();
        const email =
          adminMode && identifier === configuredLogin ? (process.env.ADMIN_EMAIL ?? "admin@aisana.local") : identifier;
        const user = await prisma.user.findUnique({ where: { email } });
        if (!user || !user.passwordHash || credentials.password.length > 128) return reject();
        const isStaff = user.role === "admin" || user.role === "teacher";
        if (adminMode !== isStaff) return reject();
        if (!(await bcrypt.compare(credentials.password, user.passwordHash))) return reject();
        return { id: user.id, email: user.email, name: user.name ?? undefined, role: normalizeRole(user.role), authProvider: "credentials" };
      },
    }),
  ],
  callbacks: {
    signIn: async ({ user, account, profile }) => {
      if (account?.provider !== "google") return true;
      const emailVerified = Boolean((profile as { email_verified?: boolean } | undefined)?.email_verified);
      const rawEmail = user.email ?? (profile as { email?: string } | undefined)?.email;
      if (!emailVerified || typeof rawEmail !== "string" || !rawEmail.trim()) return false;
      const email = rawEmail.trim().toLowerCase();
      const role = resolveGoogleRole(email);
      const allowedDomain = (process.env.ALLOWED_STUDENT_DOMAIN ?? "").trim().toLowerCase().replace(/^@/, "");
      if (role === "student" && allowedDomain && !email.endsWith(`@${allowedDomain}`)) {
        return false;
      }
      const displayName = user.name?.trim() || null;
      try {
        const dbUser = await prisma.user.upsert({
          where: { email },
          update: { ...(displayName ? { name: displayName } : {}), role },
          create: { email, name: displayName, role },
        });
        user.id = dbUser.id;
        user.email = dbUser.email;
        user.name = dbUser.name ?? displayName ?? undefined;
        user.role = normalizeRole(dbUser.role);
        user.authProvider = "google";
        return true;
      } catch (err) {
        console.error("[auth] google signIn upsert failed:", err);
        return false;
      }
    },
    jwt: async ({ token, user, account }) => {
      if (user) {
        token.id = user.id;
        token.role = normalizeRole(user.role);
        token.name = user.name;
        token.email = user.email;
        token.authProvider = account?.provider === "google" || user.authProvider === "google" ? "google" : "credentials";
      }
      return token;
    },
    session: async ({ session, token }) => {
      const user =
        typeof token.id === "string"
          ? await prisma.user.findUnique({
              where: { id: token.id },
              select: { id: true, email: true, name: true, role: true },
            })
          : null;
      session.user.id = user?.id ?? "";
      session.user.email = user?.email ?? "";
      session.user.name = user?.name ?? null;
      session.user.role = normalizeRole(user?.role);
      session.user.authProvider = token.authProvider === "google" ? "google" : "credentials";
      return session;
    },
  },
});
