import Providers from "./providers";
import AppFrame from "@/components/AppFrame";
import "./globals.css";
import { cookies } from "next/headers";
import { LocaleProvider } from "@/lib/locale";
import { requireAuth } from "@/lib/authGuard";

export async function generateMetadata() {
  const locale = (await cookies()).get("aisana-locale")?.value;
  const text = locale === "en"
    ? { title: "Study | Psychoanalysis trainer", description: "Learn psychoanalytic concepts through fictional cases and a Freud knowledge base.", ogLocale: "en_US" }
    : locale === "kk"
      ? { title: "Кабинет | Психоанализ жаттықтырғышы", description: "Ойдан шығарылған кейстер мен Фрейд білім базасы арқылы психоаналитикалық ұғымдарды үйрену.", ogLocale: "kk_KZ" }
      : { title: "Кабинет | Тренажёр психоанализа", description: "Учебный тренажёр на вымышленных кейсах с базой знаний Фрейда.", ogLocale: "ru_RU" };
  // Open Graph: аккуратное превью ссылки в мессенджерах и почте.
  return {
    title: text.title,
    description: text.description,
    openGraph: { title: text.title, description: text.description, type: "website", locale: text.ogLocale, siteName: "Psychoanalysis Trainer" },
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const saved = (await cookies()).get("aisana-locale")?.value;
  const locale = saved === "en" || saved === "kk" ? saved : "ru";
  return (
    <html lang={locale} suppressHydrationWarning>
      <body>
        <LocaleProvider initialLocale={locale}><Providers session={await requireAuth()}>
          <AppFrame>{children}</AppFrame>
        </Providers></LocaleProvider>
      </body>
    </html>
  );
}
