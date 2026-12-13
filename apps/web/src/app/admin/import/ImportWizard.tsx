"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { IMP_FIELDS, REGIONS, importColumns, guessHeaderRow, autoMap, buildRecords, countryOf, accKey, type ImportField, type ImportDefaults, type ImportRecord, type ImportDup } from "@sbcrm/core";
import MultiSelect from "@/components/MultiSelect";
import AccountPicker from "@/components/AccountPicker";
import { countBy } from "@/components/useIndex";
import { relDate } from "@/lib/format";
import { undoImport } from "@/app/actions/integrations";

type Lists = { ct: { value: string; label: string; color: string }[]; jc: { value: string; label: string }[]; ap: { value: string; label: string }[]; events: { id: string; label: string; date: string; n: number }[]; users: { code: string; name: string }[]; campaigns: string[]; countries: string[]; aliases: Record<string, string> };
type Rec = ImportRecord & { accId: string | null; accVia: string; ok: boolean; err: string; dup: ImportDup | null; accName: string; dupAct?: "merge" | "new"; jcAi?: boolean; regAi?: boolean };
type Existing = Record<string, { name: string; account: string; last: string }>;
type Step = "drop" | "map" | "review" | "done";
type Result = { id: string; nC: number; nM: number; nA: number; ev: string; evNew: boolean };
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Assistant d'import de l'artefact (viewImport) : Fichier → Mapping des champs → Vérification (dédoublonnage) → Terminé. */
export default function ImportWizard({ lists, me }: { lists: Lists; me: string }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("drop");
  const [busy, setBusy] = useState(""); const [err, setErr] = useState("");
  const [file, setFile] = useState<{ fileName: string; sheets: { name: string; rows: string[][] }[] } | null>(null);
  const [sheet, setSheet] = useState(0); const [hdr, setHdr] = useState(0);
  const [map, setMap] = useState<ImportField[]>([]); const [auto, setAuto] = useState<ImportField[]>([]);
  const [def, setDef] = useState<ImportDefaults>({ evOn: false, ev: "", evDate: "", cp: "", ap: "", st: "Pas adressé", q: me, owner: me, region: "auto", acc: "" });
  const [recs, setRecs] = useState<Rec[]>([]); const [existing, setExisting] = useState<Existing>({});
  const [sel, setSel] = useState<Set<number>>(new Set()); const [flt, setFlt] = useState("all"); const [limit, setLimit] = useState(200);
  const [fCty, setFCty] = useState<string[]>([]); const [fAcc, setFAcc] = useState<string[]>([]); const [fJc, setFJc] = useState<string[]>([]);
  const [bulk, setBulk] = useState(false); const [bsel, setBsel] = useState<Set<number>>(new Set()); const [bulkLo, setBulkLo] = useState("");
  const [res, setRes] = useState<Result | null>(null); const [drag, setDrag] = useState(false);
  const [ai, setAi] = useState<{ on: boolean; jc: number; reg: number } | null>(null);

  const rows = file?.sheets[sheet]?.rows ?? [];
  const cols = useMemo(() => importColumns(rows, hdr), [rows, hdr]);
  const lab = (k: "ct" | "jc" | "ap", v: string) => (lists[k] as { value: string; label: string }[]).find((x) => x.value === v)?.label ?? v;
  const evLab = (id: string) => lists.events.find((e) => e.id === id)?.label ?? id;

  /* ---- étape 1 : fichier ---- */
  const loadFile = async (f: File | undefined) => {
    if (!f) return; setErr("");
    if (!/\.(xlsx|xlsm|xls|csv|txt)$/i.test(f.name)) { setErr("Format non pris en charge : utilisez .xlsx, .xls ou .csv"); return; }
    setBusy("Lecture du fichier…");
    try {
      const fd = new FormData(); fd.append("file", f);
      const r = await fetch("/api/admin/import/file", { method: "POST", body: fd }); const j = await r.json();
      if (!j.ok) { setErr(j.error); return; }
      setFile(j); loadSheet(j.sheets[0].rows, 0, j.fileName);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(""); }
  };
  const loadSheet = (rws: string[][], idx: number, fileName: string) => {
    const h = guessHeaderRow(rws); const c = importColumns(rws, h); const m = autoMap(c);
    setSheet(idx); setHdr(h); setMap(m); setAuto(m);
    const base = fileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
    setDef((d) => ({ ...d, evOn: false, ev: base, evDate: "", acc: "" })); setStep("map");
  };
  const reset = () => { setFile(null); setRecs([]); setSel(new Set()); setRes(null); setStep("drop"); setErr(""); };

  /* ---- étape 2 : mapping ---- */
  const cnt = useMemo(() => { const c: Record<string, number> = {}; map.forEach((t) => { if (t) c[t] = (c[t] ?? 0) + 1; }); return c; }, [map]);
  const hasName = map.includes("fn") || map.includes("ln") || map.includes("full"), hasEm = map.includes("em"), hasAcc = map.includes("acc");
  const nRows = rows.slice(hdr + 1).filter((r) => r.some((v) => v)).length;
  const evMatch = useMemo(() => { const n = norm(def.ev); return n ? lists.events.find((e) => norm(e.id) === n || norm(e.label) === n) ?? null : null; }, [def.ev, lists.events]);
  const check = async () => {
    setBusy("Vérification des doublons…"); setErr("");
    try {
      const records = buildRecords(rows, hdr, map, def, { ct: lists.ct, jc: lists.jc, ap: lists.ap, events: lists.events, jcAlias: (v) => lists.aliases[v] ?? v });
      const r = await fetch("/api/admin/import/check", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ records, defAcc: def.acc }) }); const j = await r.json();
      if (!j.ok) { setErr(j.error); return; }
      const R: Rec[] = j.records; setRecs(R); setExisting(j.existing); setSel(new Set(R.filter((x) => x.ok && !x.dup).map((x) => x.i)));
      setFlt("all"); setLimit(200); setFCty([]); setFAcc([]); setFJc([]); setBulk(false); setBsel(new Set()); setAi(null); setStep("review"); window.scrollTo(0, 0);
      await classify(R);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(""); }
  };

  /** IA : catégorie de poste pour les lignes sans catégorie explicite dans le fichier, région pour les nouveaux comptes au pays inconnu. */
  const classify = async (R: Rec[]) => {
    const explicitJc = map.includes("jc");
    const titles = [...new Set(R.filter((r) => r.ok && r.ti && (!explicitJc || !r.jc)).map((r) => r.ti))];
    const countries = [...new Set(R.filter((r) => r.ok && !r.accId && r.lo && !r.reg).map((r) => r.lo))];
    if (!titles.length && !countries.length) return;
    setBusy("✦ L'IA classe les intitulés de poste et les régions…");
    try {
      const r = await fetch("/api/admin/import/classify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ titles, countries }) }); const j = await r.json();
      if (!j.ok) return;
      const cats: Record<string, string> = j.categories ?? {}, regs: Record<string, string> = j.regions ?? {};
      let nJ = 0, nR = 0;
      setRecs((cur) => cur.map((x) => { const n = { ...x }; const c = x.ti && (!explicitJc || !x.jc) ? cats[x.ti] : ""; if (c && c !== x.jc) { n.jc = c; n.jcAi = true; nJ++; } const g = !x.accId && !x.reg ? regs[x.lo] : ""; if (g) { n.reg = g; n.regAi = true; nR++; } return n; }));
      setAi({ on: !!j.enabled, jc: nJ, reg: nR });
    } catch { /* l'IA est facultative : on garde les règles par mots-clés */ } finally { setBusy(""); }
  };

  /* ---- étape 3 : vérification ---- */
  const kind = (r: Rec) => (!r.ok ? "bad" : r.dup ? "dup" : "new");
  const isNewAcc = (r: Rec) => !r.accId && !!(r.acc || "").trim() && !(r.dup?.cid && (r.dupAct ?? "merge") === "merge");
  const nNew = recs.filter((r) => kind(r) === "new").length, nDup = recs.filter((r) => kind(r) === "dup").length, nBad = recs.filter((r) => !r.ok).length, nNewAcc = recs.filter(isNewAcc).length;
  const list = useMemo(() => recs.filter((r) => (flt === "all" || (flt === "newacc" ? isNewAcc(r) : kind(r) === flt)) && (!fCty.length || fCty.includes(r.lo)) && (!fAcc.length || fAcc.includes(r.accName)) && (!fJc.length || fJc.includes(r.jc))), [recs, flt, fCty, fAcc, fJc]); // eslint-disable-line react-hooks/exhaustive-deps
  const vis = list.slice(0, limit);
  const upd = (i: number, patch: Partial<Rec>) => setRecs((R) => R.map((r) => (r.i === i ? { ...r, ...patch } : r)));
  const setAcc = (i: number, id: string | null, name: string) => {
    setRecs((R) => R.map((r) => { if (r.i !== i) return r; const ok = !!(r.fn || r.ln || r.em); const n = { ...r, accId: id, accName: name, acc: name, accVia: id ? "manuel" : "", ok, err: ok ? "" : r.err }; return n; }));
    setSel((S) => { const n = new Set(S); const r = recs.find((x) => x.i === i); if (r && (r.fn || r.ln || r.em) && !r.dup) n.add(i); return n; });
  };
  const toggleSel = (i: number) => setSel((S) => { const n = new Set(S); if (n.has(i)) n.delete(i); else n.add(i); return n; });
  const allVisOk = list.filter((r) => r.ok); const allVisSel = allVisOk.length > 0 && allVisOk.every((r) => sel.has(r.i));
  const allOk = recs.filter((r) => r.ok && !r.dup?.infile);
  const accNewSel = new Set(recs.filter((r) => r.ok && sel.has(r.i) && isNewAcc(r)).map((r) => accKey(r.acc))).size;
  const applyBulk = (patch: Partial<Rec>) => { setRecs((R) => R.map((r) => (bsel.has(r.i) ? { ...r, ...patch } : r))); };
  const run = async (ids: number[]) => {
    const chosen = recs.filter((r) => ids.includes(r.i) && r.ok);
    if (!chosen.length) return;
    setBusy(`Import de ${chosen.length} ligne${chosen.length > 1 ? "s" : ""}…`); setErr("");
    try {
      const r = await fetch("/api/admin/import/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fileName: file?.fileName ?? "", def, records: chosen }) }); const j = await r.json();
      if (!j.ok) { setErr(j.error); return; }
      setRes(j); setStep("done"); window.scrollTo(0, 0); router.refresh();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(""); }
  };
  const undo = async () => { if (!res || !confirm("Annuler cet import ?")) return; setBusy("Annulation…"); const r = await undoImport(res.id); setBusy(""); if (!r.ok) { setErr(r.error); return; } reset(); router.refresh(); };

  const steps: [Step, string][] = [["drop", "Fichier"], ["map", "Mapping des champs"], ["review", "Vérification"], ["done", "Terminé"]];
  const cur = steps.findIndex((s) => s[0] === step);
  const head = (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><h1 className="text-xl font-semibold text-[var(--navy)]">Import de contacts</h1><div className="muted text-sm">Listes d'événements, exports de salons, fichiers Excel ou CSV</div></div>
        {(step === "map" || step === "review") && <button type="button" className="btn-sm btn-danger" onClick={reset}>✕ Annuler l'import</button>}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">{steps.map(([s, l], i) => <div key={s} className="flex items-center gap-2"><div className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12.5px] ${i === cur ? "border-[var(--navy)] bg-[var(--navy)] text-white" : i < cur ? "border-[var(--green)] bg-[var(--green-soft)] text-[var(--green-dark)]" : "border-[var(--line)] bg-white text-[var(--muted)]"}`}><span className="font-semibold">{i < cur ? "✓" : i + 1}</span>{l}</div>{i < steps.length - 1 && <i className="h-px w-5 bg-[var(--line)]" />}</div>)}</div>
      {err && <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-[var(--red)]">{err}</div>}
      {busy && <div className="mt-3 rounded-lg border border-[var(--line)] bg-zinc-50 px-3 py-2 text-sm">{busy}</div>}
    </div>
  );

  if (step === "drop") return (
    <section className="card">
      {head}
      <label className={`mt-4 flex cursor-pointer flex-col items-center gap-1 rounded-[var(--radius)] border-2 border-dashed px-6 py-10 text-center ${drag ? "border-[var(--green)] bg-[var(--green-soft)]" : "border-[var(--line)] bg-zinc-50"}`} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); loadFile(e.dataTransfer.files?.[0]); }}>
        <input type="file" accept=".xlsx,.xls,.xlsm,.csv" className="hidden" onChange={(e) => loadFile(e.target.files?.[0])} aria-label="Fichier Excel ou CSV" />
        <div className="text-3xl text-[var(--green)]">⬆</div>
        <b className="text-[var(--navy)]">Glissez-déposez un fichier Excel ou CSV ici</b>
        <span className="muted text-sm">ou <u>cliquez pour parcourir</u> · .xlsx, .xls, .csv</span>
      </label>
      <div className="muted mt-3 text-center text-xs">La première feuille est lue par défaut. Les colonnes sont associées automatiquement aux champs du CRM, et vous pourrez corriger le mapping avant toute importation.</div>
    </section>
  );

  if (step === "done" && res) return (
    <section className="card">
      {head}
      <div className="px-5 py-9 text-center">
        <div className="text-4xl text-[var(--green)]">✓</div><h3 className="mt-2 text-[17px] font-semibold text-[var(--navy)]">Import terminé</h3>
        <div className="muted mt-1 text-sm leading-7">{res.nC} contact{res.nC > 1 ? "s" : ""} créé{res.nC > 1 ? "s" : ""} · {res.nM} existant{res.nM > 1 ? "s" : ""} complété{res.nM > 1 ? "s" : ""} · {res.nA} nouveau{res.nA > 1 ? "x" : ""} compte{res.nA > 1 ? "s" : ""} (badge « à qualifier »)</div>
        <div className="mt-4 flex flex-wrap justify-center gap-2">{res.ev && <Link className="btn btn-primary" href="/contacts">Voir les contacts de « {evLab(res.ev)} »</Link>}<button type="button" className="btn" onClick={reset}>Nouvel import</button><button type="button" className="btn btn-danger" onClick={undo}>Annuler cet import</button></div>
      </div>
    </section>
  );

  if (step === "map") return (
    <div className="flex flex-col gap-4">
      <section className="card">
        {head}
        <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
          <div><b>{file?.fileName}</b><span className="muted"> · {nRows} ligne{nRows > 1 ? "s" : ""}</span></div>
          {file && file.sheets.length > 1 && <label className="flex items-center gap-1">Feuille <select className="input w-auto py-1" value={sheet} onChange={(e) => loadSheet(file.sheets[+e.target.value].rows, +e.target.value, file.fileName)}>{file.sheets.map((s, i) => <option key={s.name} value={i}>{s.name}</option>)}</select></label>}
          <label className="flex items-center gap-1">Ligne d'en-tête <select className="input w-auto py-1" value={hdr} onChange={(e) => { const h = +e.target.value; setHdr(h); const m = autoMap(importColumns(rows, h)); setMap(m); setAuto(m); }}>{rows.slice(0, 15).map((r, i) => <option key={i} value={i}>Ligne {i + 1} : {r.filter(Boolean).slice(0, 3).join(", ").slice(0, 50)}</option>)}</select></label>
          <button type="button" className="btn-sm" onClick={reset}>Changer de fichier</button>
        </div>
        <h3 className="mt-4 flex items-center gap-2 text-[15px] font-semibold text-[var(--navy)]">Mapping des colonnes <span className="muted text-xs font-normal">proposé automatiquement, modifiable</span><span className="flex-1" /><button type="button" className="btn-sm" onClick={() => { const m = autoMap(cols); setMap(m); setAuto(m); }}>Recalculer le mapping</button></h3>
        <div className="mt-2 overflow-x-auto"><table className="w-full text-[12.5px]"><thead><tr><th>Colonne du fichier</th><th>Exemples</th><th></th><th>Champ du CRM</th></tr></thead>
          <tbody>{cols.map((c, ci) => { const t = map[ci] || ""; return <tr key={ci} className={t ? "" : "opacity-60"}>
            <td><b>{c.name}</b><div className="muted text-[11px]">{c.filled} valeur{c.filled > 1 ? "s" : ""}</div></td>
            <td className="muted max-w-[340px] whitespace-normal">{c.samples.length ? c.samples.map((v, i) => <div key={i}>{v}{t === "lo" && countryOf(v) !== v && <span className="pill pill-ok ml-1">→ {countryOf(v)}</span>}</div>) : <i>vide</i>}</td>
            <td className="muted">→</td>
            <td><div className="flex items-center gap-2"><select className={`ps w-auto min-w-[200px] ${t ? "s-green" : "s-grey"}`} value={t} onChange={(e) => setMap((m) => m.map((x, i) => (i === ci ? (e.target.value as ImportField) : x)))} aria-label={`Champ CRM pour ${c.name}`}>{IMP_FIELDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>{t && t === auto[ci] && <span className="pill pill-navy" title="Proposé automatiquement">auto</span>}{t && t !== "nt" && cnt[t] > 1 && <span className="pill pill-warn">utilisé 2 fois</span>}</div></td></tr>; })}</tbody></table></div>
        {!hasName && !hasEm && <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-[var(--red)]">Associez au moins une colonne de nom ou d'email pour pouvoir importer.</div>}
        {!hasAcc && <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-[var(--amber-soft)] px-3 py-2 text-sm">Aucune colonne « Compte / société » : le compte sera déduit du domaine email quand il correspond à un compte existant. Sinon, compte par défaut : <input className="input w-auto py-1" value={def.acc} onChange={(e) => setDef({ ...def, acc: e.target.value })} placeholder="Nom du compte" /></div>}
      </section>
      <section className="card">
        <h3 className="text-[15px] font-semibold text-[var(--navy)]">Événement</h3>
        <label className="toggle mt-1"><input type="checkbox" checked={def.evOn} onChange={(e) => setDef({ ...def, evOn: e.target.checked })} /> Assigner tous les contacts importés à un événement</label>
        {def.evOn ? (
          <div className="mt-2">
            <div className="fields tight"><div className="fld"><label>Événement existant ou nouveau</label><input className="input" list="dl-evs" value={def.ev} onChange={(e) => setDef({ ...def, ev: e.target.value })} placeholder="Ex. Pharma Days 2026" /><datalist id="dl-evs">{lists.events.map((e) => <option key={e.id} value={e.label} />)}</datalist></div>
              <div className="fld"><label>Date</label><input type="date" className="input" value={evMatch ? evMatch.date : def.evDate} disabled={!!evMatch} onChange={(e) => setDef({ ...def, evDate: e.target.value })} /></div></div>
            <div className="mt-2">{!def.ev.trim() ? <span className="pill pill-red">Indiquez un nom d'événement</span> : evMatch ? <span className="pill pill-ok">Événement existant · {evMatch.n} contacts déjà rattachés</span> : <span className="pill pill-warn">Nouvel événement : il sera créé à l'import</span>}</div>
          </div>
        ) : <div className="muted mt-1 text-xs">Sinon, une colonne « Événement » du fichier est utilisée si elle est mappée.</div>}
      </section>
      <section className="card">
        <h3 className="text-[15px] font-semibold text-[var(--navy)]">Valeurs appliquées à toutes les lignes <span className="muted text-xs font-normal">si la colonne n'existe pas dans le fichier</span></h3>
        <div className="fields">
          <div className="fld"><label>Campagne</label><input className="input" list="dl-cp" value={def.cp} onChange={(e) => setDef({ ...def, cp: e.target.value })} /><datalist id="dl-cp">{lists.campaigns.map((c) => <option key={c} value={c} />)}</datalist></div>
          <div className="fld"><label>Canal d'approche <span className="muted font-normal">(nouveaux contacts seulement)</span></label><select className="ps s-navy" value={def.ap} onChange={(e) => setDef({ ...def, ap: e.target.value })}><option value="">Non renseigné</option>{lists.ap.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}</select></div>
          <div className="fld"><label>Statut</label><select className={`ps ${lists.ct.find((s) => s.value === def.st)?.color || "s-grey"}`} value={def.st} onChange={(e) => setDef({ ...def, st: e.target.value })}>{lists.ct.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select></div>
          <div className="fld"><label>Approché par</label><select className="input" value={def.q} onChange={(e) => setDef({ ...def, q: e.target.value })}><option value="">—</option>{lists.users.map((u) => <option key={u.code} value={u.code}>{u.name}</option>)}</select></div>
          <div className="fld"><label>Owner des nouveaux comptes</label><select className="input" value={def.owner} onChange={(e) => setDef({ ...def, owner: e.target.value })}>{lists.users.map((u) => <option key={u.code} value={u.code}>{u.name}</option>)}<option value="">Non attribué</option></select></div>
          <div className="fld"><label>Région des nouveaux comptes</label><select className="input" value={def.region} onChange={(e) => setDef({ ...def, region: e.target.value })}><option value="auto">Auto (IA selon le pays)</option>{REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}</select></div>
        </div>
        <div className="mt-4 flex justify-end"><button type="button" className="btn btn-primary" disabled={!!busy || (!hasName && !hasEm) || (def.evOn && !def.ev.trim())} onClick={check}>Vérifier les doublons →</button></div>
      </section>
    </div>
  );

  /* review */
  const chip = (v: string, l: string, n: number) => <button key={v} type="button" className={`chip ${flt === v ? "on" : ""}`} onClick={() => { setFlt(v); setLimit(200); }}>{l}<span className="c">{n}</span></button>;
  return (
    <div className="flex flex-col gap-4">
      <section className="card">
        {head}
        {nDup ? <div className="mt-3 rounded-lg border border-amber-200 bg-[var(--amber-soft)] px-3 py-2 text-sm">⚠ <b>{nDup} doublon{nDup > 1 ? "s" : ""} détecté{nDup > 1 ? "s" : ""}</b> avec des contacts déjà dans le CRM ou dans le fichier. Ils ne sont pas cochés par défaut : cochez ceux à valider. Un doublon validé complète le contact existant (champs vides + événement en note), sauf si vous choisissez « Créer un nouveau contact ».</div> : <div className="mt-3 rounded-lg border border-emerald-200 bg-[var(--green-soft)] px-3 py-2 text-sm text-[var(--green-dark)]">Aucun doublon détecté.</div>}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {chip("all", "Toutes", recs.length)}{chip("new", "Nouveaux", nNew)}{chip("dup", "Doublons", nDup)}{chip("bad", "Incomplètes", nBad)}{chip("newacc", "Nouveaux comptes", nNewAcc)}
          <MultiSelect label="Pays" allLabel="Tous pays" unit="pays" options={countBy(recs, (r) => r.lo)} value={fCty} onChange={setFCty} />
          <MultiSelect label="Compte" allLabel="Tous comptes" unit="comptes" options={countBy(recs, (r) => r.accName)} value={fAcc} onChange={setFAcc} />
          <MultiSelect label="Catégorie" allLabel="Toutes catégories" unit="catégories" options={countBy(recs, (r) => r.jc).map((o) => ({ ...o, label: o.value ? lab("jc", o.value) : "(vide)" }))} value={fJc} onChange={setFJc} />
          {ai && <span className={`pill ${ai.on ? "pill-purple" : "pill-navy"}`} title={ai.on ? "Catégories de poste et régions proposées par l'IA (modifiables)" : "IA désactivée : catégories par mots-clés, régions par table des pays"}>✦ {ai.on ? "IA" : "Règles"} : {ai.jc} catégorie{ai.jc > 1 ? "s" : ""} · {ai.reg} région{ai.reg > 1 ? "s" : ""}</span>}
          <span className="flex-1" />
          <button type="button" className={`btn-sm ${bulk ? "btn-primary" : ""}`} onClick={() => { setBulk(!bulk); setBsel(new Set()); }} title="Sélectionner plusieurs lignes pour changer leur société, pays, catégorie ou statut d'un coup">✎ Modifier plusieurs lignes</button>
          <button type="button" className="btn-sm" onClick={() => setSel(new Set(recs.filter((r) => r.ok).map((r) => r.i)))}>Tout cocher</button><button type="button" className="btn-sm" onClick={() => setSel(new Set())}>Tout décocher</button>
        </div>
        {bulk && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-[var(--navy)] px-3 py-2 text-sm text-white">
            <b>{bsel.size} ligne{bsel.size > 1 ? "s" : ""} sélectionnée{bsel.size > 1 ? "s" : ""}</b>{!bsel.size && <span className="text-xs opacity-80">coche les lignes à modifier dans la colonne bleue</span>}
            <span className="min-w-[220px]"><AccountPicker value={null} placeholder="Société…" onPick={(id, n) => { for (const i of bsel) setAcc(i, id, n); }} onNew={(n) => { for (const i of bsel) setAcc(i, null, n); }} /></span>
            <span className="flex items-center gap-1"><input className="input w-32 py-1 text-[var(--ink)]" list="impb-colist" placeholder="Pays" value={bulkLo} onChange={(e) => setBulkLo(e.target.value)} disabled={!bsel.size} /><datalist id="impb-colist">{lists.countries.map((c) => <option key={c} value={c} />)}</datalist><button type="button" className="btn-sm" disabled={!bsel.size || !bulkLo} onClick={() => applyBulk({ lo: bulkLo })}>Appliquer</button></span>
            <select className="input w-auto py-1 text-[var(--ink)]" disabled={!bsel.size} value="" onChange={(e) => { if (e.target.value) applyBulk({ jc: e.target.value }); }}><option value="">Catégorie…</option>{lists.jc.map((j) => <option key={j.value} value={j.value}>{j.label}</option>)}</select>
            <select className="input w-auto py-1 text-[var(--ink)]" disabled={!bsel.size} value="" onChange={(e) => { if (e.target.value) applyBulk({ reg: e.target.value, regAi: false }); }}><option value="">Région…</option>{REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}</select>
            <select className="input w-auto py-1 text-[var(--ink)]" disabled={!bsel.size} value="" onChange={(e) => { if (e.target.value) applyBulk({ st: e.target.value }); }}><option value="">Statut…</option>{lists.ct.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select>
            <span className="flex-1" /><button type="button" className="btn-sm" disabled={!bsel.size} onClick={() => setBsel(new Set())}>Désélectionner</button><button type="button" className="btn-sm" onClick={() => { setBulk(false); setBsel(new Set()); }}>Terminer</button>
          </div>
        )}
        <div className="mt-3 overflow-x-auto"><table className="ctable w-full min-w-[1300px]"><thead><tr>
          {bulk && <th className="w-8 bg-[var(--navy)]"><input type="checkbox" checked={list.length > 0 && list.every((r) => bsel.has(r.i))} onChange={(e) => setBsel(e.target.checked ? new Set(list.map((r) => r.i)) : new Set())} aria-label="Sélectionner toutes les lignes affichées pour modification" /></th>}
          <th className="w-8"><input type="checkbox" checked={allVisSel} onChange={(e) => setSel((S) => { const n = new Set(S); for (const r of allVisOk) { if (e.target.checked) n.add(r.i); else n.delete(r.i); } return n; })} aria-label="Tout cocher (lignes affichées)" /></th>
          <th>Statut</th><th>Prénom</th><th>Nom</th><th>Email</th><th>Poste</th><th>Catégorie</th><th>Compte</th><th>Pays</th><th>Région</th><th>Doublon</th></tr></thead>
          <tbody>{vis.length ? vis.map((r) => { const k = kind(r); const c = r.dup?.cid ? existing[r.dup.cid] : null; return (
            <tr key={r.i} className={`${sel.has(r.i) ? "sel" : ""} ${k === "bad" ? "opacity-60" : ""}`}>
              {bulk && <td className="bg-[var(--blue-soft)]"><input type="checkbox" checked={bsel.has(r.i)} onChange={() => setBsel((S) => { const n = new Set(S); if (n.has(r.i)) n.delete(r.i); else n.add(r.i); return n; })} aria-label="Sélectionner pour modification groupée" /></td>}
              <td><input type="checkbox" checked={sel.has(r.i)} disabled={!r.ok} onChange={() => toggleSel(r.i)} aria-label={`Importer la ligne ${r.row}`} /></td>
              <td>{k === "new" ? <span className="pill pill-ok">Nouveau</span> : k === "dup" ? <span className={`pill ${r.dup!.soft ? "pill-navy" : "pill-warn"}`}>{r.dup!.soft ? "Doublon probable" : "Doublon"}</span> : <span className="pill pill-red" title={r.err}>{r.err}</span>}</td>
              <td className="ed"><input className="ci name w-28" value={r.fn} onChange={(e) => upd(r.i, { fn: e.target.value })} aria-label="Prénom" /></td>
              <td className="ed"><input className="ci name w-32" value={r.ln} onChange={(e) => upd(r.i, { ln: e.target.value })} aria-label="Nom" /></td>
              <td className="muted max-w-[200px] truncate">{r.em}</td>
              <td className="max-w-[200px] truncate" title={r.ti}>{r.ti}</td>
              <td className="ed"><span className="flex items-center gap-1"><select className={`ci ${r.jc ? "" : "text-[var(--muted)]"}`} value={r.jc} onChange={(e) => upd(r.i, { jc: e.target.value, jcAi: false })} aria-label="Catégorie"><option value="">—</option>{lists.jc.map((j) => <option key={j.value} value={j.value}>{j.label}</option>)}</select>{r.jcAi && <span className="text-[var(--purple)]" title="Proposé par l'IA d'après l'intitulé de poste">✦</span>}</span></td>
              <td className="ed min-w-[230px]"><div className="flex items-center gap-1"><AccountPicker value={r.accId} name={r.accName} onPick={(id, n) => setAcc(r.i, id, n)} onNew={(n) => setAcc(r.i, null, n)} />{r.accId ? <span className="pill pill-navy whitespace-nowrap" title={r.accVia === "domaine email" ? "Compte existant trouvé via le domaine email" : "Compte existant"}>existant{r.accVia === "domaine email" ? " · email" : ""}</span> : r.acc ? <span className="pill pill-warn whitespace-nowrap">nouveau compte</span> : null}</div></td>
              <td className="ed"><input className="ci w-28" value={r.lo} onChange={(e) => upd(r.i, { lo: e.target.value })} placeholder="Pays" aria-label="Pays" /></td>
              <td className="ed">{!r.accId && r.acc ? <span className="flex items-center gap-1"><select className={`ci ${r.reg ? "" : "text-[var(--muted)]"}`} value={r.reg} onChange={(e) => upd(r.i, { reg: e.target.value, regAi: false })} aria-label="Région du nouveau compte"><option value="">{def.region === "auto" ? "—" : def.region}</option>{REGIONS.map((g) => <option key={g} value={g}>{g}</option>)}</select>{r.regAi && <span className="text-[var(--purple)]" title="Proposée par l'IA d'après le pays">✦</span>}</span> : <span className="muted text-xs" title="Compte existant : région inchangée">—</span>}</td>
              <td className="min-w-[230px] whitespace-normal">{r.dup ? (r.dup.infile ? <span className="muted">Même personne que la ligne {r.dup.row}</span> : c ? <div className="text-xs"><b>{c.name}</b> · {c.account} <span className="muted">(par {r.dup.type}{c.last ? `, dernier contact ${relDate(c.last)}` : ""})</span>
                <select className="input mt-1 w-auto py-0.5 text-[11.5px]" value={r.dupAct ?? "merge"} onChange={(e) => upd(r.i, { dupAct: e.target.value as "merge" | "new" })}><option value="merge">Compléter le contact existant</option><option value="new">Créer un nouveau contact</option></select>
                {(r.dupAct ?? "merge") === "merge" && <div className="mt-1 flex flex-wrap gap-1">{r.ev.map((e) => <span key={e} className="pill pill-ok">+ Événement : {evLab(e)}</span>)}{r.nt && <span className="pill pill-navy">+ Note</span>}{!r.ev.length && !r.nt && <span className="muted">Champs vides complétés</span>}</div>}</div> : null) : null}</td>
            </tr>); }) : <tr><td colSpan={bulk ? 12 : 11} className="muted py-6 text-center">Aucune ligne</td></tr>}</tbody></table></div>
        {list.length > limit && <div className="muted mt-2 text-center text-xs">{limit} sur {list.length} <button type="button" className="btn-sm ml-2" onClick={() => setLimit(limit + 200)}>Afficher plus</button></div>}
      </section>
      <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-2 rounded-[var(--radius)] border border-[var(--line)] bg-white px-4 py-3 shadow-[var(--shadow)]">
        <button type="button" className="btn" onClick={() => setStep("map")}>← Mapping</button><span className="flex-1" />
        <span className="muted text-[12.5px]">{sel.size} sélectionnée{sel.size > 1 ? "s" : ""}{accNewSel ? ` · ${accNewSel} nouveau${accNewSel > 1 ? "x" : ""} compte${accNewSel > 1 ? "s" : ""}` : ""}</span>
        <button type="button" className="btn" disabled={!allOk.length || !!busy} title="Importe toutes les lignes complètes, doublons inclus (sauf les répétitions internes au fichier)" onClick={() => run(allOk.map((r) => r.i))}>Valider tous ({allOk.length})</button>
        <button type="button" className="btn btn-primary" disabled={!sel.size || !!busy} onClick={() => run([...sel])}>Valider la sélection ({sel.size})</button>
      </div>
    </div>
  );
}
