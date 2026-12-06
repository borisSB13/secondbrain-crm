"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { setMe, logout } from "@/app/actions/me";
import { useTransition } from "react";

const TABS = [
  ["/", "Dashboard"], ["/comptes", "Comptes"], ["/contacts", "Contacts"], ["/cold-call", "Cold Call"],
  ["/events", "Events"], ["/pipeline", "Pipeline"], ["/admin", "Admin"],
] as const;

export default function Nav({ me, users }: { me: { code: string; name: string; bypass: boolean }; users: { code: string; name: string }[] }) {
  const path = usePathname();
  const [pending, start] = useTransition();
  if (path === "/connexion") return null;
  return (
    <header className="sticky top-0 z-30 border-b border-zinc-200 bg-white">
      <div className="mx-auto flex max-w-[1500px] items-center gap-2 px-4">
        <Link href="/" className="mr-3 flex items-center gap-2 py-2 font-semibold text-[var(--navy)]">
          <span className="inline-block h-6 w-6 rounded bg-[var(--navy)]" /> SecondBrain CRM
        </Link>
        <nav className="flex flex-1 gap-1 overflow-x-auto">
          {TABS.map(([href, label]) => {
            const on = href === "/" ? path === "/" : path.startsWith(href);
            return (
              <Link key={href} href={href} className={`whitespace-nowrap border-b-2 px-3 py-3 text-sm ${on ? "border-[var(--navy)] font-medium text-[var(--navy)]" : "border-transparent text-zinc-600 hover:text-zinc-900"}`}>
                {label}
              </Link>
            );
          })}
        </nav>
        {me.bypass ? (
          <label className="flex items-center gap-2 text-sm text-zinc-600">
            moi =
            <select className="input w-auto py-1" value={me.code} disabled={pending} onChange={(e) => start(() => setMe(e.target.value))}>
              {users.map((u) => <option key={u.code} value={u.code}>{u.name}</option>)}
            </select>
          </label>
        ) : (
          <div className="flex items-center gap-2 text-sm">
            <Link href="/profil" className="text-zinc-600 hover:text-zinc-900" title="Mon profil">{me.name || me.code}</Link>
            <button type="button" className="btn-sm" disabled={pending} onClick={() => start(() => logout())}>Déconnexion</button>
          </div>
        )}
      </div>
    </header>
  );
}
