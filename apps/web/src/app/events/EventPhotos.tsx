"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { EventData } from "@/lib/queries/events";
import { splitAssignments, importPhotos, deleteEventPhotos } from "@/app/actions/events";
import { ownerName } from "@/lib/format";
import PhotoButton from "./PhotoButton";

/** Photos des Key People (evPhotoAdmin + evJobBlock de crm.html) : fenêtre d'affichage, répartition 50/50, import, suppression. */
export default function EventPhotos({ data }: { data: EventData }) {
  const router = useRouter(); const [pending, start] = useTransition(); const [msg, setMsg] = useState(""); const file = useRef<HTMLInputElement>(null);
  const E = data.event.id, me = data.me, w = data.window, now = Date.now();
  const kp = data.accounts.flatMap((a) => a.people.filter((p) => p.kp).map((p) => ({ ...p, an: a.n }))).sort((a, b) => `${a.fn} ${a.ln}`.localeCompare(`${b.fn} ${b.ln}`, "fr"));
  const stored = new Set(data.photoIds);
  const has = kp.filter((p) => stored.has(p.id)), miss = kp.filter((p) => !stored.has(p.id));
  const withLi = kp.filter((p) => p.li);
  const active = w ? now >= w.from && now <= w.to : true;
  const fd = (t: number) => new Date(t).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" });
  const asg = data.assignments;
  const todo = asg ? (asg[me as "BL" | "PM"] ?? []).filter((id) => !stored.has(id)).length : 0;
  const say = (m: string) => { setMsg(m); setTimeout(() => setMsg(""), 3000); };
  const onImport = (f: File | undefined) => { if (!f) return; const rd = new FileReader(); rd.onload = () => start(async () => { const r = await importPhotos(E, String(rd.result)); say(r.ok ? `${r.count} photo${(r.count ?? 0) > 1 ? "s" : ""} importée${(r.count ?? 0) > 1 ? "s" : ""}` : r.error); router.refresh(); }); rd.readAsText(f); };
  const Prog = ({ o }: { o: "BL" | "PM" }) => { const ids = asg?.[o] ?? [], done = ids.filter((id) => stored.has(id)).length; return <div className={`rounded-md border p-2 ${o === me ? "border-[var(--navy)]" : "border-zinc-200"}`}><b>{ownerName(o)}{o === me ? " (toi)" : ""}</b><div className="text-xl font-semibold">{done} <span className="muted text-sm">/ {ids.length} récupérées</span></div><div className="h-1.5 rounded bg-zinc-100"><span className="block h-full rounded bg-[var(--navy)]" style={{ width: `${ids.length ? (done / ids.length) * 100 : 0}%` }} /></div></div>; };
  return (
    <div className="flex flex-col gap-4">
      <section className="card">
        <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">Photos des Key People</h3>{w && <span className={`rounded-full px-2 py-0.5 text-xs ${active ? "bg-emerald-50 text-emerald-700" : "bg-zinc-100 text-zinc-500"}`}>{active ? "Visibles" : now < w.from ? "À venir" : "Expirées"}</span>}<span className="flex-1" />{msg && <span className="text-xs text-emerald-700">{msg}</span>}<button type="button" className="btn-sm" disabled={!stored.size || pending} onClick={() => { if (confirm(`Supprimer les ${stored.size} photos de cet évènement ?`)) start(async () => { const r = await deleteEventPhotos(E); say(`${r.count} photo${(r.count ?? 0) > 1 ? "s" : ""} supprimée${(r.count ?? 0) > 1 ? "s" : ""}`); router.refresh(); }); }}>Supprimer maintenant</button></div>
        {!w && <p className="muted mt-1 text-xs">Renseigne la date de début et la date de fin de l'événement ci-dessus : la fenêtre d'affichage en dépend (sans date, chaque photo est gardée 14 jours).</p>}
        <div className="mt-3 rounded-md border border-dashed border-zinc-300 p-3 text-sm">
          {!asg ? <div className="flex flex-wrap items-center gap-3"><div className="flex-1"><b>Récupération sur LinkedIn</b><div className="muted text-xs">{withLi.length} Key People avec un lien LinkedIn. Répartis-les entre Boris et Paul : chacun récupère les photos de ses profils (import d'un fichier de photos, ou photo à photo).</div></div><button type="button" className="btn-primary" disabled={!withLi.length || pending} onClick={() => start(async () => { const r = await splitAssignments(E); if (r.ok) say(`Répartition : ${r.BL} profils pour Boris, ${r.PM} pour Paul`); router.refresh(); })}>Répartir 50/50 entre Boris et Paul</button></div>
            : <><div className="grid gap-2 sm:grid-cols-2"><Prog o="BL" /><Prog o="PM" /></div>
              <div className="mt-2 flex flex-wrap items-center gap-2"><span className="muted text-xs">{todo} profil{todo > 1 ? "s" : ""} à récupérer pour toi</span><span className="flex-1" /><input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => onImport(e.target.files?.[0])} /><button type="button" className="btn-sm" onClick={() => file.current?.click()}>Importer un fichier de photos</button><button type="button" className="btn-sm" disabled={pending} onClick={() => start(async () => { await splitAssignments(E); router.refresh(); })} title="Recalculer la répartition (les photos déjà récupérées sont conservées)">Refaire la répartition</button></div>
              <p className="muted mt-1 text-xs">Format du fichier : {`{ "type": "sbcrm-evph", "ev": "<évènement>", "by": "BL", "photos": { "<id contact>": "data:image/jpeg;base64,…" } }`} (vignettes 160 px, 60 Ko max).</p></>}
        </div>
        <div className="mt-3 grid grid-cols-3 gap-3 text-sm">
          <div><div className="label">Photos trouvées</div><div className="text-xl font-semibold">{has.length} <span className="muted text-sm">/ {kp.length}</span></div><div className="h-1.5 rounded bg-zinc-100"><span className="block h-full rounded bg-emerald-500" style={{ width: `${kp.length ? (has.length / kp.length) * 100 : 0}%` }} /></div></div>
          <div><div className="label">Fenêtre d'affichage</div><div className="font-semibold">{w ? `${fd(w.from)} → ${fd(w.to)}` : "—"}</div><div className="muted text-xs">7 jours avant le début, 3 jours après la fin</div></div>
          <div><div className="label">Suppression automatique</div><div className="font-semibold">{w ? `le ${fd(w.to + 1)}` : "14 jours après l'ajout"}</div><div className="muted text-xs">{stored.size} photo{stored.size > 1 ? "s" : ""} stockée{stored.size > 1 ? "s" : ""} · visibles seulement dans Events</div></div>
        </div>
      </section>
      <div className="grid gap-4 md:grid-cols-2">
        <section className="card"><div className="label">Trouvées · {has.length}</div><div className="flex flex-wrap gap-2">{has.slice(0, 48).map((p) => <div key={p.id} title={`${p.fn} ${p.ln} · ${p.an}`}><PhotoButton p={p} eventId={E} size="h-12 w-12" /></div>)}{has.length > 48 && <span className="muted self-center text-xs">+ {has.length - 48}</span>}{!has.length && <span className="muted text-sm">Aucune photo pour l'instant</span>}</div>{has.length > 0 && !active && <p className="muted mt-2 text-xs">Hors fenêtre : les photos sont stockées mais pas affichées.</p>}</section>
        <section className="card"><div className="label">Sans photo · {miss.length}</div>{miss.slice(0, 12).map((p) => <div key={p.id} className="flex items-center gap-2 border-t border-zinc-100 py-1.5 text-sm"><PhotoButton p={p} eventId={E} /><div className="min-w-0 flex-1"><b>{p.fn} {p.ln}</b><div className="muted text-xs">{p.an}{p.li ? "" : " · pas de lien LinkedIn"}</div></div></div>)}{miss.length > 12 && <div className="muted pt-1 text-xs">+ {miss.length - 12} autres</div>}</section>
      </div>
      <p className="muted text-xs">Les photos sont réduites en vignettes, affichées uniquement dans l'onglet Events et supprimées pour Boris et Paul à la fin de la fenêtre.</p>
    </div>
  );
}
