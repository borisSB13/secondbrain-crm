"use client";
import { openContact } from "./openContact";
import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setManager } from "@/app/actions/contacts";

export type OrgContact = { id: string; name: string; title: string; team: string; statusColor: string; managerId: string | null };
const PAL = ["#4CC197", "#8E6BBF", "#5B8DEF", "#F2B35B", "#E07BA5", "#183455", "#2FA4B8", "#C97B4A", "#7A8BA5", "#B0B84A"];
const NONE = "Non renseignée";
const LIM = 14;

/** Niveau hiérarchique déduit du poste (0 = direction … 3 = autre), pour ordonner les cartes. */
export function orgLevel(title: string): number {
  const t = " " + title.toLowerCase() + " ";
  if (/\b(ceo|cfo|coo|cio|cto|cco|cmo|cdo|chief|president|président|vp|svp|evp|vice[- ]pr[eé]sident|general manager|directeur g[eé]n[eé]ral|directrice g[eé]n[eé]rale|managing director|country manager|country head|gm)\b/.test(t)) return 0;
  if (/\b(head|director|directeur|directrice|dir\.|lead of|global lead)\b/.test(t)) return 1;
  if (/\b(manager|responsable|lead|leader|chef|team lead|supervisor|superviseur)\b/.test(t)) return 2;
  return 3;
}

/** Organigramme du compte (artefact d'origine) : arbre « rapporte à », légende par équipe, non rattachés par équipe, glisser-déposer pour définir le responsable. */
export default function OrgChart({ contacts, onClose }: { contacts: OrgContact[]; onClose: () => void }) {
  const router = useRouter();
  const [, start] = useTransition();
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [drag, setDrag] = useState<string | null>(null);
  const dragRef = useRef<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const byId = useMemo(() => new Map(contacts.map((c) => [c.id, c])), [contacts]);
  const cnt = useMemo(() => { const m = new Map<string, number>(); for (const c of contacts) m.set(c.team, (m.get(c.team) ?? 0) + 1); return m; }, [contacts]);
  const teams = useMemo(() => [...cnt.keys()].sort((x, y) => (cnt.get(y) ?? 0) - (cnt.get(x) ?? 0)), [cnt]);
  const colored = teams.filter((t) => t !== NONE);
  const colOf = (t: string) => (t === NONE ? "#C3CCD8" : PAL[colored.indexOf(t) % PAL.length]);
  const mgrOf = (c: OrgContact) => (c.managerId && byId.get(c.managerId)) || null;
  const reportsOf = (c: OrgContact) => contacts.filter((x) => x.managerId === c.id && x.id !== c.id);
  const byLv = (x: OrgContact, y: OrgContact) => orgLevel(x.title) - orgLevel(y.title) || reportsOf(y).length - reportsOf(x).length || x.name.localeCompare(y.name, "fr");
  const linked = contacts.filter((c) => mgrOf(c) || reportsOf(c).length);
  const roots = linked.filter((c) => !mgrOf(c)).sort(byLv);
  const solo = contacts.filter((c) => !linked.includes(c));
  const cycle = (cid: string, mid: string) => { let m: OrgContact | undefined = byId.get(mid); let n = 0; while (m && n++ < 50) { if (m.id === cid) return true; m = m.managerId ? byId.get(m.managerId) : undefined; } return false; };
  const drop = (src: string, target: string) => {
    if (src === target) return;
    const s = byId.get(src), t = byId.get(target); if (!s || !t) return;
    if (cycle(src, target)) { setMsg(`${t.name} rapporte déjà (directement ou non) à ${s.name}`); return; }
    setMsg(`${s.name} rapporte maintenant à ${t.name}`);
    start(async () => { const r = await setManager(src, target); if (!r.ok) setMsg(r.error); router.refresh(); });
  };
  const detach = (c: OrgContact) => { setMsg(`${c.name} n'a plus de responsable`); start(async () => { await setManager(c.id, null); router.refresh(); }); };
  const Card = ({ c, mini }: { c: OrgContact; mini?: boolean }) => {
    const col = colOf(c.team), n = reportsOf(c).length;
    return (
      <div className={`orgp otc ${mini ? "mini" : ""} ${hidden.has(c.team) ? "dim" : ""} ${over === c.id && drag && drag !== c.id ? "dropok" : ""}`} draggable
        style={{ ["--tc" as string]: col, borderLeftColor: c.statusColor }} title={`${c.name} · ${c.title} · ${c.team} — glisser sur une carte pour définir son responsable`}
        onClick={() => openContact(c.id)}
        onDragStart={(e) => { dragRef.current = c.id; setDrag(c.id); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", c.id); }}
        onDragEnd={() => { dragRef.current = null; setDrag(null); setOver(null); }}
        onDragOver={(e) => { if (dragRef.current && dragRef.current !== c.id) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; setOver(c.id); } }}
        onDragLeave={() => setOver((o) => (o === c.id ? null : o))}
        onDrop={(e) => { e.preventDefault(); e.stopPropagation(); const src = dragRef.current ?? e.dataTransfer.getData("text/plain"); dragRef.current = null; setDrag(null); setOver(null); if (src) drop(src, c.id); }}>
        <b>{c.name}{n ? <span className="orgn">{n} N-1</span> : null}{!mini && c.managerId && <button type="button" className="orgx" title="Retirer le lien « rapporte à »" aria-label="Détacher" onClick={(e) => { e.stopPropagation(); detach(c); }}>×</button>}</b>
        {!mini && <span>{c.title}</span>}
        <em style={{ color: col }}>● {c.team}</em>
      </div>
    );
  };
  const Node = ({ c, depth }: { c: OrgContact; depth: number }) => { const kids = reportsOf(c).sort(byLv); return <li><Card c={c} />{kids.length > 0 && depth < 10 && <ul>{kids.map((k) => <Node key={k.id} c={k} depth={depth + 1} />)}</ul>}</li>; };
  return (
    <section className="card orgcard">
      <div className="mb-2 flex items-center gap-2"><h2 className="font-semibold">Organigramme <span className="muted text-sm font-normal">{linked.length} contact{linked.length > 1 ? "s" : ""} reliés · {solo.length} non rattachés</span></h2><span className="flex-1" />{msg && <span className="muted text-xs">{msg}</span>}<button type="button" className="btn-sm border-0 bg-transparent" onClick={onClose}>✕ Fermer</button></div>
      <div className="otlegs">{teams.map((t) => <button key={t} type="button" className={`otleg ${hidden.has(t) ? "off" : ""}`} title="Estomper / afficher cette équipe" onClick={() => setHidden((h) => { const n = new Set(h); if (n.has(t)) n.delete(t); else n.add(t); return n; })}><i style={{ background: colOf(t) }} />{t} <span>{cnt.get(t)}</span></button>)}</div>
      {roots.length ? <div className="otree"><ul>{roots.map((r) => <Node key={r.id} c={r} depth={0} />)}</ul></div> : <div className="muted p-4 text-center text-[12.5px]">Aucun lien « rapporte à » pour l'instant : glisse une carte du bas sur celle de son manager pour commencer l'organigramme.</div>}
      {solo.length > 0 && (
        <div className="otsolo">
          <div className="otst">Non rattachés · par équipe <span className="muted font-normal normal-case tracking-normal">— glisse une carte sur son manager dans l'organigramme</span></div>
          {teams.filter((t) => solo.some((c) => c.team === t)).map((t) => { const L = solo.filter((c) => c.team === t).sort(byLv); const open = expanded.has(t); const shown = open ? L : L.slice(0, LIM); return (
            <div key={t} className="otsg"><div className="otsh"><i style={{ background: colOf(t) }} />{t} <span>{L.length}</span></div>
              <div className="otsl">{shown.map((c) => <Card key={c.id} c={c} mini />)}{L.length > LIM && <button type="button" className="orgmore" onClick={() => setExpanded((s) => { const n = new Set(s); if (n.has(t)) n.delete(t); else n.add(t); return n; })}>{open ? "Réduire" : `+ ${L.length - LIM} autres`}</button>}</div></div>); })}
        </div>
      )}
    </section>
  );
}
