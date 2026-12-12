import type { Metadata } from "next";
import "./globals.css";
import Nav from "@/components/Nav";
import ContactDrawer from "@/components/ContactDrawer";
import { currentUser } from "@/lib/me";
import { getDb } from "@/lib/db";
import { ensureUsersFromEnv } from "@/lib/users";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "SecondBrain CRM", description: "CRM de prospection SecondBrain" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const me = await currentUser();
  let users = await getDb().user.findMany({ orderBy: { code: "asc" }, select: { code: true, name: true } });
  if (!users.length && me.bypass && (await ensureUsersFromEnv())) users = await getDb().user.findMany({ orderBy: { code: "asc" }, select: { code: true, name: true } });
  return (
    <html lang="fr">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Lexend:wght@300;400;500;600;700&display=swap" rel="stylesheet" />
      </head>
      <body className="min-h-screen antialiased">
        <Nav me={me} users={users} />
        <main className="mx-auto max-w-[1500px] px-5 py-4">{children}</main>
        <ContactDrawer />
      </body>
    </html>
  );
}
