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

export const dynamic = "force-dynamic";

/** Lexend auto-hébergée (téléchargée au build) : pas de requête vers Google Fonts à l'exécution, pas de flash de police. */
const lexend = Lexend({ subsets: ["latin", "latin-ext"], weight: ["300", "400", "500", "600", "700"], display: "swap", variable: "--font-lexend" });

export const metadata: Metadata = { title: "SecondBrain CRM", description: "CRM de prospection SecondBrain" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const me = await currentUser();
  let users = await getDb().user.findMany({ orderBy: { code: "asc" }, select: { code: true, name: true } });
  if (!users.length && me.bypass && (await ensureUsersFromEnv())) users = await getDb().user.findMany({ orderBy: { code: "asc" }, select: { code: true, name: true } });
  const calls = me.code === "BL" || me.code === "PM" ? await callListCount(me.code).catch(() => 0) : 0;
  // Granola : lecture des nouvelles réunions en arrière-plan (au plus toutes les 15 min par utilisateur).
  if (me.code) after(() => Promise.all([syncIfStale(me.code), syncGmailIfStale(me.code)]).catch(() => {}));
  return (
    <html lang="fr" className={lexend.variable}>
      <body className="min-h-screen antialiased">
        <Nav me={me} users={users} calls={calls} />
        <main className="mx-auto max-w-[1500px] px-3 py-3 sm:px-5 sm:py-4">{children}</main>
        <ContactDrawer />
      </body>
    </html>
  );
}
