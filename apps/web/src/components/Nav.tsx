"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { setMe, logout } from "@/app/actions/me";
import { useEffect, useRef, useState, useTransition } from "react";
import { NavIcons } from "./NavIcons";

// [route, libellé, icône, bureau seulement] — Pipeline et Admin sont dans le menu du profil (bouton rond à droite)
const TABS = [
  ["/comptes", "Comptes", "acc", false], ["/contacts", "Contacts", "ct", false], ["/cold-call", "Chasse", "phone", false],
  ["/events", "Events", "cal", false], ["/outreach", "Outreach", "rocket", true],
] as const;
const MENU = [["/pipeline", "Pipeline", "pipe"], ["/admin", "Admin", "gear"], ["/profil", "Mon profil", "user"]] as const;

/** Bouton rond (photo du compte Google connecté, sinon initiales) : Pipeline, Admin, profil, déconnexion. */
function UserMenu({ me, path }: { me: { code: string; name: string; email?: string; image?: string; bypass: boolean }; path: string }) {
  const [open, setOpen] = useState(false); const [pending, start] = useTransition(); const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", h); document.addEventListener("keydown", k);
    return () => { document.removeEventListener("mousedown", h); document.removeEventListener("keydown", k); };
  }, [open]);
  useEffect(() => { setOpen(false); }, [path]); // eslint-disable-line react-hooks/set-state-in-effect -- fermeture à la navigation
  const initials = (me.name || me.code).split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  return (
    <div ref={ref} className="relative">
      <button type="button" className="usrbtn" aria-haspopup="menu" aria-expanded={open} aria-label={`Menu de ${me.name || me.code}`} title={me.email || me.name} onClick={() => setOpen(!open)}>
        {me.image ? <img src={me.image} alt="" referrerPolicy="no-referrer" /> : <span>{initials}</span>}
      </button>
      {open && (
        <div className="usrmenu" role="menu">
          <div className="who"><b>{me.name || me.code}</b>{me.email && <span>{me.email}</span>}</div>
          {MENU.map(([href, label, icon]) => { const Icon = NavIcons[icon]; const on = path.startsWith(href); return <Link key={href} href={href} role="menuitem" className={on ? "on" : ""} aria-current={on ? "page" : undefined}><Icon />{label}</Link>; })}
          {!me.bypass && <button type="button" role="menuitem" disabled={pending} onClick={() => start(() => logout())}><span className="inline-flex w-4 justify-center">⏻</span>Déconnexion</button>}
        </div>
      )}
    </div>
  );
}

/** Barre de navigation bleu marine de l'artifact d'origine : logo, onglets (actif = vert), utilisateur. */
/** Coque « version light » (app mobile Android / iOS) : logo + utilisateur en haut, onglets Chasse · Events en bas. */
function LightShell({ me, calls, path }: { me: { code: string; name: string }; calls?: number; path: string }) {
  const tabs = [["/app/chasse", "Chasse", "phone"], ["/events", "Events", "cal"]] as const;
  const initials = (me.name || me.code).split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  return (
    <>
      <header className="lighthead">
        <div className="row">
          <Link href="/app/chasse" className="brand" aria-label="SecondBrain, accueil"><img src="/secondbrain.png" alt="SecondBrain" /></Link>
          <a href="/app/quitter" data-full className="full" title="Ouvrir le CRM complet">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5" /></svg>
            CRM complet
          </a>
          <span className="av" title={me.name || me.code} aria-label={`Connecté : ${me.name || me.code}`}>{initials}</span>
        </div>
      </header>
      <nav className="lighttabs" aria-label="Navigation">
        {tabs.map(([href, label, icon]) => { const on = path.startsWith(href); const Icon = NavIcons[icon]; return (
          <Link key={href} href={href} className={on ? "on" : ""} aria-current={on ? "page" : undefined}>
            <span className="ico"><Icon />{href === "/app/chasse" && !!calls && <span className="navbadge">{calls}</span>}</span>
            <span className="lab">{label}</span>
          </Link>); })}
      </nav>
    </>
  );
}

export default function Nav({ me, users, calls, light }: { me: { code: string; name: string; email?: string; image?: string; bypass: boolean; open?: boolean }; users: { code: string; name: string }[]; calls?: number; light?: boolean }) {
  const path = usePathname();
  const [pending, start] = useTransition();
  const navRef = useRef<HTMLElement>(null);
  // mobile : l'onglet actif reste visible dans la barre défilante
  useEffect(() => { const el = navRef.current?.querySelector<HTMLElement>("a.on"); if (el && navRef.current && navRef.current.scrollWidth > navRef.current.clientWidth) el.scrollIntoView({ block: "nearest", inline: "center" }); }, [path]);
  if (path === "/connexion") return null;
  if (light) return <LightShell me={me} calls={calls} path={path} />;
  return (
    <header className="sticky top-0 z-30 bg-[var(--navy)] text-white shadow-[0_2px_10px_rgba(15,36,64,0.25)]" style={{ paddingTop: "var(--sat)" }}>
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
        {me.bypass && (
          <label className="flex items-center gap-2 text-sm text-[#c6d3e4]">
            moi =
            <select className="rounded-lg border border-white/20 bg-white/10 px-2 py-1 text-sm text-white outline-none focus:border-[var(--green)] [&>option]:text-[var(--ink)]" value={me.code} disabled={pending} onChange={(e) => start(() => setMe(e.target.value))} aria-label="moi =">
              {users.map((u) => <option key={u.code} value={u.code}>{u.name}</option>)}
            </select>
          </label>
        )}
        <UserMenu me={me} path={path} />
      </div>
    </header>
  );
}
