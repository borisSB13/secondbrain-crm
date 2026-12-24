"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

const TABS: [string, string][] = [["/outreach", "Templates"], ["/outreach/campaigns", "Campaigns"], ["/outreach/envois", "Envois planifiés"], ["/outreach/regles", "Règles"]];
/** Sous-onglets Outreach + filtre Tous / Boris / Paul (paramètre `qui`, conservé d'un onglet à l'autre). */
export default function OutreachTabs({ campaigns, right }: { campaigns: number; right?: React.ReactNode }) {
  const path = usePathname(); const sp = useSearchParams(); const qui = sp.get("qui") ?? "";
  const q = (v: string) => (v ? `?qui=${v}` : "");
  const on = (href: string) => (href === "/outreach" ? path === "/outreach" || path.startsWith("/outreach/templates") : path.startsWith(href));
  return (
    <div className="otabs">
      <span className="seg">{TABS.map(([href, l]) => <Link key={href} href={`${href}${q(qui)}`} className={on(href) ? "on" : ""} aria-current={on(href) ? "page" : undefined}>{l}{l === "Campaigns" && campaigns > 0 && <span className="navbadge ml-1 bg-[var(--amber)] text-white">{campaigns}</span>}</Link>)}</span>
      <span className="seg" role="group" aria-label="Expéditeur">{[["", "Tous"], ["BL", "Boris"], ["PM", "Paul"]].map(([v, l]) => <Link key={v} href={`${path}${q(v)}`} className={qui === v ? "on" : ""}>{l}</Link>)}</span>
      <span className="flex-1" />
      {right}
    </div>
  );
}
