"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

type Item = { href: string; icon: string; label: string; extra?: React.ReactNode };
const Dot = ({ c }: { c: string }) => <span className="inline-block h-2 w-2 rounded-full" style={{ background: c }} aria-hidden="true" />;

/** Barre latérale de l'Admin (admSide de l'artefact) : groupes, icônes, compteurs et pastilles d'état. */
export default function AdminSide({ counts, dots }: { counts: Record<string, number>; dots: Record<string, string> }) {
  const path = usePathname();
  const groups: [string, Item[]][] = [
    ["Données", [{ href: "/admin/import", icon: "⬆", label: "Import de contacts" }, { href: "/admin/doublons", icon: "⇄", label: "Doublons & fusions" }, { href: "/admin/notion", icon: "N", label: "Notes Notion → CRM", extra: counts.notion ? <span className="pill pill-warn">{counts.notion}</span> : undefined }, { href: "/admin/sauvegarde", icon: "⬇", label: "Sauvegarde & export" }, { href: "/admin/nettoyage", icon: "🧹", label: "Fiches de test", extra: counts.tests || undefined }]],
    ["Intégrations", [{ href: "/admin/google-contacts", icon: "☎", label: "Google Contacts", extra: <Dot c={dots.gsync} /> }, { href: "/admin/integrations", icon: "N", label: "Notion · Gmail · FullEnrich", extra: <Dot c={dots.notion} /> }, { href: "/admin/granola", icon: "G", label: "Granola", extra: counts.granola ? <span className="pill pill-warn">{counts.granola}</span> : undefined }]],
    ["Listes de valeurs", [{ href: "/admin/listes/ct", icon: "≡", label: "Statuts contacts", extra: counts.ct }, { href: "/admin/listes/acc", icon: "≡", label: "Statuts comptes", extra: counts.acc }, { href: "/admin/listes/jc", icon: "≡", label: "Catégories", extra: counts.jc }, { href: "/admin/listes/ap", icon: "≡", label: "Canaux d'approche", extra: counts.ap }, { href: "/admin/evenements", icon: "≡", label: "Événements", extra: counts.ev }]],
    ["Réglages", [{ href: "/admin/pipeline", icon: "€", label: "Pipeline", extra: counts.deals }, { href: "/admin/ia", icon: "✦", label: "IA" }]],
  ];
  return (
    <aside className="card w-full shrink-0 p-2 md:sticky md:top-[70px] md:w-[230px]">
      {groups.map(([g, items]) => (
        <div key={g}>
          <div className="px-2.5 pb-1 pt-3 text-[10.5px] font-semibold uppercase tracking-[.6px] text-[var(--muted)] first:pt-1">{g}</div>
          {items.map((it) => { const on = path === it.href || path.startsWith(it.href + "/"); return (
            <Link key={it.href} href={it.href} className={`flex items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-[13px] ${on ? "bg-[var(--green-soft)] font-medium text-[var(--navy)]" : "font-normal text-[var(--ink)] hover:bg-zinc-50"}`} aria-current={on ? "page" : undefined}>
              <span className={`inline-flex h-5 w-5 items-center justify-center rounded-md text-[11px] ${on ? "bg-[var(--green)] text-[var(--navy)]" : "bg-[var(--blue-soft)] text-[var(--navy)]"}`} aria-hidden="true">{it.icon}</span>
              <span className="min-w-0 flex-1 truncate">{it.label}</span>
              {it.extra != null && it.extra !== "" && <span className="text-[11px] text-[var(--muted)]">{it.extra}</span>}
            </Link>); })}
        </div>
      ))}
    </aside>
  );
}
