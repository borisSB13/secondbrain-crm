"use client";
import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AccountPicker from "@/components/AccountPicker";
import Modal from "@/components/Modal";
import NoteBody from "@/components/NoteBody";
import { fmtDate } from "@/lib/format";
import { startNotionExtraction, stopNotionExtraction, applyNotionNote, restoreNotionNote, reextractNotionNote, applySafeNotionNotes, notionAccountContacts, notionSameDayNotes } from "@/app/actions/notion";
import type { MigState } from "@/lib/admin/notionMigration";

export type Row = { id: string; url: string; title: string; date: string; dateSource: string; accountId: string; accountName: string; participants: { id: string; name: string }[]; action: string; targetIxId: string | null; targetTitle: string; confidence: string; status: string; error: string; interactionId: string | null; hasBody: boolean; bodyHtml: string; excerpt: string };
type Counts = { pending: number; done: number; ignored: number; high: number };
type Edit = { date: string; accountId: string; accountName: string; title: string; participants: { id: string; name: string }[]; action: string; targetIxId: string | null; targetTitle: string };

const CONF: Record<string, [string, string]> = { high: ["Sûre", "pill-ok"], medium: ["À vérifier", "pill-warn"], low: ["Incertaine", "pill-red"] };
const SRC: Record<string, string> = { cache: "date de la fiche Notion", property: "propriété date de la page", title: "date lue dans le titre", created: "date de création de la page (à vérifier)", none: "aucune date trouvée" };
const PAGE = 50;

/** Notes Notion → CRM (Admin) : état de l'extraction, KPIs, tableau de validation ligne par ligne, validation groupée des lignes sûres. */
export default function NotionPanel({ notionOk, state, counts, todo, view, rows }: { notionOk: boolean; state: MigState; counts: Counts; todo: number; view: string; rows: Row[] }) {
  const router = useRouter(); const [busy, start] = useTransition(); const [msg, setMsg] = useState("");
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [q, setQ] = useState(""); const [conf, setConf] = useState(""); const [shown, setShown] = useState(PAGE);
  const [preview, setPreview] = useState<Row | null>(null);
  const [contacts, setContacts] = useState<Record<string, { id: string; name: string }[]>>({});
  const [targets, setTargets] = useState<Record<string, { id: string; title: string }[]>>({});
  const [bulk, setBulk] = useState<{ done: number; failed: number } | null>(null);

  useEffect(() => { if (!state.running) return; const t = setInterval(() => router.refresh(), 4000); return () => clearInterval(t); }, [state.running, router]);

  const ed = (r: Row): Edit => edits[r.id] ?? { date: r.date, accountId: r.accountId, accountName: r.accountName, title: r.title, participants: r.participants, action: r.action === "ignore" ? "create" : r.action, targetIxId: r.targetIxId, targetTitle: r.targetTitle };
  const set = (r: Row, p: Partial<Edit>) => setEdits((e) => ({ ...e, [r.id]: { ...ed(r), ...p } }));
  const loadContacts = async (accountId: string) => { if (contacts[accountId]) return; const l = await notionAccountContacts(accountId); setContacts((c) => ({ ...c, [accountId]: l })); };
  const loadTargets = async (accountId: string, date: string) => { const k = `${accountId}|${date}`; if (targets[k]) return; const l = await notionSameDayNotes(accountId, date); setTargets((t) => ({ ...t, [k]: l })); };

  const filtered = useMemo(() => { const s = q.trim().toLowerCase(); return rows.filter((r) => (!conf || r.confidence === conf) && (!s || r.accountName.toLowerCase().includes(s) || r.title.toLowerCase().includes(s))); }, [rows, q, conf]);

  const extract = () => start(async () => { const r = await startNotionExtraction(); setMsg(r.ok ? "Extraction lancée : la page se met à jour toute seule." : r.error); router.refresh(); });
  const validate = (r: Row) => start(async () => {
    const e = ed(r);
    const res = await applyNotionNote(r.id, { date: e.date, accountId: e.accountId, title: e.title, contactIds: e.participants.map((p) => p.id), action: e.action as "create", targetIxId: e.targetIxId });
    setMsg(res.ok ? `Note migrée : ${e.title || "(sans titre)"} · ${e.accountName}` : res.error); router.refresh();
  });
  const ignore = (r: Row) => start(async () => { const res = await applyNotionNote(r.id, { action: "ignore" }); setMsg(res.ok ? "Note ignorée." : res.error); router.refresh(); });
  const restore = (r: Row) => start(async () => { await restoreNotionNote(r.id); router.refresh(); });
  const reread = (r: Row) => start(async () => { const res = await reextractNotionNote(r.id); setMsg(res.ok ? "Page relue." : res.error); setEdits((e) => { const { [r.id]: _omit, ...rest } = e; void _omit; return rest; }); router.refresh(); });
  const safe = () => start(async () => {
    let done = 0, failed = 0;
    for (let i = 0; i < 50; i++) { const r = await applySafeNotionNotes(); done += r.done; failed += r.failed; setBulk({ done, failed }); if (!r.left || !r.done) break; }
    setMsg(`${done} note${done > 1 ? "s" : ""} migrée${done > 1 ? "s" : ""}${failed ? ` · ${failed} en échec (passées « à vérifier »)` : ""}`); router.refresh();
  });
  const pct = state.total ? Math.round((state.done / state.total) * 100) : 0;
  const tab = (v: string, label: string, n: number) => <Link href={`/admin/notion${v === "pending" ? "" : "?vue=" + v}`} className={`chip ${view === v ? "on" : ""}`} aria-current={view === v ? "page" : undefined}>{label} <span className="c">{n}</span></Link>;

  return (
    <div className="flex flex-col gap-4">
      <section className="card">
        <h1 className="text-xl font-semibold text-[var(--navy)]">Notes Notion → notes de RDV</h1>
        <p className="mb-3 text-[13px] leading-relaxed">Chaque note de réunion Notion référencée sur une fiche compte est lue dans Notion (texte, listes, cases à cocher), puis rapprochée automatiquement : <b>compte</b> (fiche d’origine), <b>date</b> (fiche Notion, propriété date ou titre), <b>participants</b> (contacts du compte cités dans la note ou déjà liés) et <b>action</b> (créer une note de RDV, l’ajouter au RDV du même jour, ou compléter la note qui porte déjà ce lien). Tu corriges ce qu’il faut ligne par ligne, puis <b>Valider</b>. Les notes migrées apparaissent dans l’historique des contacts comme des RDV natifs, avec le lien vers la page Notion d’origine.</p>
        <div className="kpis">
          <div className="kpi accent"><div className="lab">À extraire</div><div className="val">{todo}</div><div className="det">{notionOk ? "lecture Notion activée" : "NOTION_TOKEN manquant"}</div></div>
          <div className="kpi"><div className="lab">À valider</div><div className="val">{counts.pending}</div><div className="det">{counts.high} sûre{counts.high > 1 ? "s" : ""} (date + participant)</div></div>
          <div className="kpi"><div className="lab">Migrées</div><div className="val">{counts.done}</div><div className="det">notes de RDV créées ou complétées</div></div>
          <div className="kpi"><div className="lab">Ignorées</div><div className="val">{counts.ignored}</div><div className="det">restent lisibles dans Notion</div></div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {state.running ? <>
            <span className="text-sm">Extraction en cours : <b>{state.done} / {state.total}</b> ({pct} %){state.errors ? ` · ${state.errors} page${state.errors > 1 ? "s" : ""} illisible${state.errors > 1 ? "s" : ""}` : ""}</span>
            <span className="h-1.5 w-40 overflow-hidden rounded-full bg-zinc-200"><i className="block h-full bg-[var(--green)]" style={{ width: pct + "%" }} /></span>
            <button type="button" className="btn-sm" disabled={busy} onClick={() => start(async () => { await stopNotionExtraction(); router.refresh(); })}>Arrêter</button>
          </> : <>
            <button type="button" className="btn btn-primary" disabled={busy || !notionOk || !todo} onClick={extract}>⬇ Extraire les notes Notion{todo ? ` (${todo})` : ""}</button>
            <button type="button" className="btn" disabled={busy || !counts.high} onClick={safe} title="Crée ou complète les notes dont la date et au moins un participant sont certains, sans correction">✓ Valider les {counts.high} ligne{counts.high > 1 ? "s" : ""} sûre{counts.high > 1 ? "s" : ""}</button>
          </>}
          <span className="muted text-xs">{msg}{bulk && busy ? ` · ${bulk.done} migrées…` : ""}</span>
        </div>
        {!state.running && state.finishedAt && <div className="muted mt-2 text-xs">Dernière extraction : {new Date(state.finishedAt).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })} · {state.done} page{state.done > 1 ? "s" : ""} lue{state.done > 1 ? "s" : ""}{state.errors ? ` · ${state.errors} illisible${state.errors > 1 ? "s" : ""} (page non partagée avec l'intégration ?)` : ""}{state.lastError ? ` · ${state.lastError}` : ""}</div>}
      </section>

      <section className="card">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          {tab("pending", "À valider", counts.pending)}{tab("done", "Migrées", counts.done)}{tab("ignored", "Ignorées", counts.ignored)}
          <input className="input ml-auto w-56" placeholder="Filtrer par compte ou titre…" value={q} onChange={(e) => { setQ(e.target.value); setShown(PAGE); }} aria-label="Filtrer" />
          {view === "pending" && <select className="input w-auto" value={conf} onChange={(e) => { setConf(e.target.value); setShown(PAGE); }} aria-label="Confiance"><option value="">Toutes</option><option value="high">Sûres</option><option value="medium">À vérifier</option><option value="low">Incertaines</option></select>}
        </div>
        {!filtered.length ? <div className="muted text-sm">{view === "pending" ? (rows.length ? "Aucune ligne ne correspond au filtre." : "Rien à valider : lance l'extraction, ou tout est déjà migré.") : "Aucune ligne."}</div> : (
          <div className="overflow-x-auto"><table className="w-full text-[12.5px]"><thead><tr><th>Date</th><th>Compte</th><th>Note</th><th>Participants</th><th>Action</th><th></th></tr></thead>
            <tbody>{filtered.slice(0, shown).map((r) => { const e = ed(r); const cl = CONF[r.confidence] ?? CONF.low; const tk = `${e.accountId}|${e.date}`; return (
              <tr key={r.id} className="align-top">
                {view === "pending" ? <>
                  <td className="whitespace-nowrap"><input type="date" className="input w-auto" value={e.date} onChange={(x) => set(r, { date: x.target.value, targetIxId: null, targetTitle: "", action: e.action === "merge" ? "create" : e.action })} aria-label={`Date de ${r.title}`} /><div className="muted mt-0.5 text-[11px]">{SRC[r.dateSource] ?? ""}</div></td>
                  <td className="min-w-[200px]"><AccountPicker value={e.accountId} name={e.accountName} onPick={(id, name) => set(r, { accountId: id, accountName: name, participants: id === r.accountId ? r.participants : [], targetIxId: null, targetTitle: "", action: e.action === "merge" || e.action === "update" ? "create" : e.action })} placeholder="Compte…" /></td>
                  <td className="min-w-[260px]"><input className="input w-full" value={e.title} onChange={(x) => set(r, { title: x.target.value })} aria-label="Titre" />
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11.5px]"><span className={`pill ${cl[1]}`}>{cl[0]}</span>{r.hasBody ? <button type="button" className="link" onClick={() => setPreview(r)}>Aperçu</button> : <span className="text-[#B45309]">contenu non lu{r.error ? " : " + r.error : ""}</span>}<a className="link" href={r.url} target="_blank" rel="noopener noreferrer">Notion ↗</a>{(!r.hasBody || r.error) && notionOk && <button type="button" className="link" disabled={busy} onClick={() => reread(r)}>Relire</button>}</div>
                    {r.excerpt && <div className="muted mt-0.5 line-clamp-2 text-[11.5px]">{r.excerpt}</div>}</td>
                  <td className="min-w-[180px]"><div className="flex flex-wrap gap-1">{e.participants.map((p) => <span key={p.id} className="chip">{p.name}<button type="button" className="ml-1 opacity-60 hover:opacity-100" aria-label={`Retirer ${p.name}`} onClick={() => set(r, { participants: e.participants.filter((x) => x.id !== p.id) })}>×</button></span>)}
                    <select className="input w-auto text-[11.5px]" value="" aria-label="Ajouter un participant" onFocus={() => loadContacts(e.accountId)} onChange={(x) => { const c = (contacts[e.accountId] ?? []).find((y) => y.id === x.target.value); if (c && !e.participants.some((p) => p.id === c.id)) set(r, { participants: [...e.participants, c] }); }}><option value="">+ ajouter…</option>{(contacts[e.accountId] ?? []).filter((c) => !e.participants.some((p) => p.id === c.id)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div></td>
                  <td className="min-w-[200px]"><select className="input w-full" value={e.action} aria-label="Action" onFocus={() => e.date && loadTargets(e.accountId, e.date)} onChange={(x) => { const v = x.target.value; if (v.startsWith("merge:")) { const t = (targets[tk] ?? []).find((y) => y.id === v.slice(6)); set(r, { action: "merge", targetIxId: t?.id ?? null, targetTitle: t?.title ?? "" }); } else set(r, { action: v, targetIxId: v === "create" ? null : e.targetIxId }); }}>
                    <option value="create">Créer une note de RDV</option>
                    {e.targetIxId && (e.action === "merge" || e.action === "update") && <option value={e.action}>{e.action === "update" ? "Compléter" : "Ajouter à"} « {e.targetTitle || "note existante"} »</option>}
                    {(targets[tk] ?? []).filter((t) => t.id !== e.targetIxId).map((t) => <option key={t.id} value={"merge:" + t.id}>Ajouter à « {t.title} »</option>)}
                  </select>{e.action !== "create" && e.targetIxId && <div className="muted mt-0.5 text-[11px]">même jour sur ce compte</div>}</td>
                  <td className="whitespace-nowrap"><button type="button" className="btn-sm btn-primary" disabled={busy || !e.date} onClick={() => validate(r)}>Valider</button> <button type="button" className="btn-sm" disabled={busy} onClick={() => ignore(r)}>Ignorer</button></td>
                </> : <>
                  <td className="whitespace-nowrap">{fmtDate(r.date)}</td>
                  <td><Link className="link" href={`/comptes/${r.accountId}`}>{r.accountName}</Link></td>
                  <td><b>{r.title}</b> <a className="link text-[11.5px]" href={r.url} target="_blank" rel="noopener noreferrer">Notion ↗</a>{r.error && <div className="text-[11.5px] text-[#B45309]">{r.error}</div>}</td>
                  <td>{r.participants.map((p) => p.name).join(", ")}</td>
                  <td>{view === "done" ? (r.action === "create" ? "Note créée" : r.action === "merge" ? "Ajoutée au RDV du jour" : "Note complétée") : "Ignorée"}</td>
                  <td className="whitespace-nowrap">{view === "ignored" && <button type="button" className="btn-sm" disabled={busy} onClick={() => restore(r)}>Remettre à valider</button>}</td>
                </>}
              </tr>); })}</tbody></table>
            {filtered.length > shown && <div className="mt-2 text-center"><button type="button" className="btn-sm" onClick={() => setShown((s) => s + PAGE)}>Afficher {Math.min(PAGE, filtered.length - shown)} de plus ({filtered.length - shown} restantes)</button></div>}
          </div>)}
      </section>

      {preview && <Modal label="Aperçu de la note Notion" title={preview.title || "(sans titre)"} sub={`${preview.accountName}${preview.date ? " · " + fmtDate(preview.date) : ""}`} onClose={() => setPreview(null)} width="max-w-2xl">
        <NoteBody src={preview.bodyHtml} className="max-h-[60vh] overflow-y-auto" />
      </Modal>}
    </div>
  );
}
