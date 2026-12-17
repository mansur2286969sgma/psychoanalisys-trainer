import Providers from "./providers";
import AppFrame from "@/components/AppFrame";
import "./globals.css";
import { cookies } from "next/headers";
import { LocaleProvider } from "@/lib/locale";

export async function generateMetadata() {
  const locale = (await cookies()).get("aisana-locale")?.value;
  if (locale === "en") return { title: "Study | Psychoanalysis trainer", description: "Learn psychoanalytic concepts through fictional cases and a Freud knowledge base." };
  if (locale === "kk") return { title: "Кабинет | Психоанализ жаттықтырғышы", description: "Ойдан шығарылған кейстер мен Фрейд білім базасы арқылы психоаналитикалық ұғымдарды үйрену." };
  return { title: "Кабинет | Тренажёр психоанализа", description: "Учебный тренажёр на вымышленных кейсах с базой знаний Фрейда." };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const saved = (await cookies()).get("aisana-locale")?.value;
  const locale = saved === "en" || saved === "kk" ? saved : "ru";
  return (
    <html lang={locale} suppressHydrationWarning>
      <body>
        <LocaleProvider initialLocale={locale}><Providers>
          <AppFrame>{children}</AppFrame>
        </Providers></LocaleProvider>
      </body>
    </html>
  );
}
