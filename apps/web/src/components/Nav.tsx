"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { setMe, logout } from "@/app/actions/me";
import { useTransition } from "react";
import { NavIcons } from "./NavIcons";

const TABS = [
  ["/", "Dashboard", "dash"], ["/comptes", "Comptes", "acc"], ["/contacts", "Contacts", "ct"], ["/cold-call", "Chasse", "phone"],
  ["/events", "Events", "cal"], ["/pipeline", "Pipeline", "pipe"], ["/admin", "Admin", "gear"],
] as const;

/** Barre de navigation bleu marine de l'artifact d'origine : logo, onglets (actif = vert), utilisateur. */
export default function Nav({ me, users, calls }: { me: { code: string; name: string; bypass: boolean; open?: boolean }; users: { code: string; name: string }[]; calls?: number }) {
  const path = usePathname();
  const [pending, start] = useTransition();
  if (path === "/connexion") return null;
  return (
    <header className="sticky top-0 z-30 bg-[var(--navy)] text-white shadow-[0_2px_10px_rgba(15,36,64,0.25)]">
      <div className="mx-auto flex min-h-[58px] max-w-[1500px] items-center gap-2.5 px-5">
        <Link href="/" className="mr-3 flex shrink-0 items-center gap-2.5" aria-label="SecondBrain CRM, accueil">
          <img src="/secondbrain.png" alt="SecondBrain" className="h-6 w-auto" />
          <span className="hidden border-l border-white/25 pl-2.5 text-xs text-[#c6d3e4] md:inline">CRM</span>
        </Link>
        <nav className="flex flex-1 gap-0.5 overflow-x-auto py-2 [scrollbar-width:none]">
          {TABS.map(([href, label, icon]) => {
            const on = href === "/" ? path === "/" : path.startsWith(href);
            const Icon = NavIcons[icon];
            return (
              <Link key={href} href={href} className={`flex items-center gap-1.5 whitespace-nowrap rounded-[10px] px-2.5 py-2 text-[13px] ${on ? "on bg-[var(--green)] font-semibold text-[var(--navy)]" : "text-[#c6d3e4] hover:bg-white/10 hover:text-white"}`}>
                <Icon />{label}{href === "/cold-call" && !!calls && <span className="navbadge">{calls}</span>}
              </Link>
            );
          })}
        </nav>
        {me.open && <span className="rounded-full bg-[var(--amber-soft)] px-2 py-0.5 text-[11px] font-medium text-[#9a6614]" title="AUTH_OPEN_ACCESS=1 : aucune authentification. Configurez le client OAuth Google pour fermer l'accès.">accès ouvert</span>}
        {me.bypass ? (
          <label className="flex items-center gap-2 text-sm text-[#c6d3e4]">
            moi =
            <select className="rounded-lg border border-white/20 bg-white/10 px-2 py-1 text-sm text-white outline-none focus:border-[var(--green)] [&>option]:text-[var(--ink)]" value={me.code} disabled={pending} onChange={(e) => start(() => setMe(e.target.value))}>
              {users.map((u) => <option key={u.code} value={u.code}>{u.name}</option>)}
            </select>
          </label>
        ) : (
          <div className="flex items-center gap-2 text-sm">
            <Link href="/profil" className="text-[#c6d3e4] hover:text-white" title="Mon profil">{me.name || me.code}</Link>
            <button type="button" className="rounded-lg border border-white/20 px-2 py-1 text-xs text-[#c6d3e4] hover:bg-white/10 hover:text-white disabled:opacity-50" disabled={pending} onClick={() => start(() => logout())}>Déconnexion</button>
          </div>
        )}
      </div>
    </header>
  );
}
