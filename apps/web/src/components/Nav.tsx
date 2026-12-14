"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { setMe, logout } from "@/app/actions/me";
import { useEffect, useRef, useTransition } from "react";
import { NavIcons } from "./NavIcons";

// [route, libellé, icône, bureau seulement] — Pipeline et Admin sont masqués sur mobile
const TABS = [
  ["/comptes", "Comptes", "acc", false], ["/contacts", "Contacts", "ct", false], ["/cold-call", "Chasse", "phone", false],
  ["/events", "Events", "cal", false], ["/pipeline", "Pipeline", "pipe", true], ["/admin", "Admin", "gear", true],
] as const;

/** Barre de navigation bleu marine de l'artifact d'origine : logo, onglets (actif = vert), utilisateur. */
/** Coque « version light » (app mobile Android / iOS) : logo + utilisateur en haut, onglets Chasse · Events en bas. */
function LightShell({ me, calls, path }: { me: { code: string; name: string }; calls?: number; path: string }) {
  const tabs = [["/app/chasse", "Chasse", "phone"], ["/events", "Events", "cal"]] as const;
  return (
    <>
      <header className="sticky top-0 z-30 bg-[var(--navy)] text-white" style={{ paddingTop: "env(safe-area-inset-top)" }}>
        <div className="flex h-[48px] items-center gap-3 px-3">
          <Link href="/app/chasse" className="flex items-center gap-2" aria-label="SecondBrain, accueil"><img src="/secondbrain.png" alt="SecondBrain" className="h-5 w-auto" /><span className="rounded-full bg-white/15 px-1.5 text-[10px] font-semibold uppercase tracking-wide">light</span></Link>
          <span className="ml-auto text-[12.5px] text-[#c6d3e4]">{me.name || me.code}</span>
          <a href="/app/quitter" data-full className="rounded-lg border border-white/20 px-2 py-1 text-[11px] text-[#c6d3e4]" title="Ouvrir le CRM complet">CRM complet</a>
        </div>
      </header>
      <nav className="lighttabs" aria-label="Navigation">
        {tabs.map(([href, label, icon]) => { const on = path.startsWith(href); const Icon = NavIcons[icon]; return (
          <Link key={href} href={href} className={on ? "on" : ""} aria-current={on ? "page" : undefined}><Icon />{label}{href === "/app/chasse" && !!calls && <span className="navbadge">{calls}</span>}</Link>); })}
      </nav>
    </>
  );
}

export default function Nav({ me, users, calls, light }: { me: { code: string; name: string; bypass: boolean; open?: boolean }; users: { code: string; name: string }[]; calls?: number; light?: boolean }) {
  const path = usePathname();
  const [pending, start] = useTransition();
  const navRef = useRef<HTMLElement>(null);
  // mobile : l'onglet actif reste visible dans la barre défilante
  useEffect(() => { const el = navRef.current?.querySelector<HTMLElement>("a.on"); if (el && navRef.current && navRef.current.scrollWidth > navRef.current.clientWidth) el.scrollIntoView({ block: "nearest", inline: "center" }); }, [path]);
  if (path === "/connexion") return null;
  if (light) return <LightShell me={me} calls={calls} path={path} />;
  return (
    <header className="sticky top-0 z-30 bg-[var(--navy)] text-white shadow-[0_2px_10px_rgba(15,36,64,0.25)]">
      <div className="mx-auto flex min-h-[58px] max-w-[1500px] flex-wrap items-center gap-x-2.5 gap-y-0 px-3 sm:px-5">
        <Link href="/comptes" className="mr-auto flex shrink-0 items-center gap-2.5 py-2 md:mr-3 md:py-0" aria-label="SecondBrain CRM, accueil">
          <img src="/secondbrain.png" alt="SecondBrain" className="h-6 w-auto" />
          <span className="hidden border-l border-white/25 pl-2.5 text-xs text-[#c6d3e4] md:inline">CRM</span>
        </Link>
        <nav ref={navRef} className="order-last -mx-3 flex min-w-0 basis-full gap-0.5 overflow-x-auto px-3 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:order-none md:mx-0 md:flex-1 md:basis-auto md:px-0 md:py-2">
          {TABS.map(([href, label, icon, desktopOnly]) => {
            const on = path.startsWith(href);
            const Icon = NavIcons[icon];
            return (
              <Link key={href} href={href} className={`navtab ${desktopOnly ? "hidden md:flex" : "flex"} items-center gap-1.5 whitespace-nowrap rounded-[10px] px-2.5 py-2 text-[13px] font-medium ${on ? "on bg-[var(--green)] font-semibold text-[var(--navy)]" : "text-[#c6d3e4] hover:bg-white/10 hover:text-white"}`}>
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
