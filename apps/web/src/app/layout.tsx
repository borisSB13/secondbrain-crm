import type { Metadata } from "next";
import { Lexend } from "next/font/google";
import "./globals.css";
import Nav from "@/components/Nav";
import ContactDrawer from "@/components/ContactDrawer";
import { currentUser } from "@/lib/me";
import { getDb } from "@/lib/db";
import { ensureUsersFromEnv } from "@/lib/users";
import { callListCount } from "@/lib/queries/coldcall";
import { after } from "next/server";
import { syncIfStale } from "@/lib/admin/granola";
import { syncGmailIfStale } from "@/lib/admin/gmail";
import { cookies } from "next/headers";
import NativeBridge from "@/components/NativeBridge";

export const dynamic = "force-dynamic";

/** Lexend auto-hébergée (téléchargée au build) : pas de requête vers Google Fonts à l'exécution, pas de flash de police. */
const lexend = Lexend({ subsets: ["latin", "latin-ext"], weight: ["300", "400", "500", "600", "700"], display: "swap", variable: "--font-lexend" });

export const metadata: Metadata = {
  title: "SecondBrain CRM", description: "CRM de prospection SecondBrain",
  applicationName: "SecondBrain CRM", manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "SecondBrain", statusBarStyle: "black-translucent" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
  other: { "mobile-web-app-capable": "yes" },
};
export const viewport = { themeColor: "#183455", width: "device-width", initialScale: 1, viewportFit: "cover" as const };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const me = await currentUser();
  const light = (await cookies()).get("sb_light")?.value === "1";
  let users = await getDb().user.findMany({ orderBy: { code: "asc" }, select: { code: true, name: true } });
  if (!users.length && me.bypass && (await ensureUsersFromEnv())) users = await getDb().user.findMany({ orderBy: { code: "asc" }, select: { code: true, name: true } });
  const calls = me.code === "BL" || me.code === "PM" ? await callListCount(me.code).catch(() => 0) : 0;
  // Granola : lecture des nouvelles réunions en arrière-plan (au plus toutes les 15 min par utilisateur).
  if (me.code) after(() => Promise.all([syncIfStale(me.code), syncGmailIfStale(me.code)]).catch(() => {}));
  return (
    <html lang="fr" className={`${lexend.variable}${light ? " light" : ""}`}>
      <body className="min-h-screen antialiased">
        <Nav me={me} users={users} calls={calls} light={light} />
        <main className={`mx-auto max-w-[1500px] px-3 py-3 sm:px-5 sm:py-4 ${light ? "pb-[calc(84px+env(safe-area-inset-bottom))]" : ""}`}>{children}</main>
        <ContactDrawer />
        <NativeBridge />
      </body>
    </html>
  );
}
