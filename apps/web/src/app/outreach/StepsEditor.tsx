"use client";
import { useRef, useState } from "react";
import { STEP_LABELS, WHEN_LABELS, TASK_LABELS, BRANCH_YES_LABELS, BRANCH_NO_LABELS, INVITE_MAX, dayLabel, stepLabel, type OutreachStep, type OutreachStepType, type OutreachWhen, type OutreachVersion, type OutreachTaskKind, type OutreachBranchKind } from "@sbcrm/core";

/**
 * Éditeur d'étapes (template ou campaign) : type, jour ou fenêtre de jours, condition, versions A/B, branche
 * « selon la connexion LinkedIn », tâches, consigne interne. « Attendre N jours » entre deux étapes décale toutes
 * les suivantes. Les `locked` premières étapes (déjà enclenchées) sont résumées et verrouillées.
 */
/** Types proposés dans la liste : la note vocale et le cold call sont des tâches, affichées comme des types à part entière. */
type UiType = OutreachStepType | "voice" | "call";
const UI_TYPES: [UiType, string][] = [["invite", STEP_LABELS.invite], ["email", STEP_LABELS.email], ["limsg", STEP_LABELS.limsg], ["inmail", STEP_LABELS.inmail], ["voice", "Note vocale LinkedIn (Chasse › Voice note)"], ["call", "Cold call (liste Chasse)"], ["branch", STEP_LABELS.branch], ["task", "Autre tâche manuelle"]];
const uiTypeOf = (s: OutreachStep): UiType => (s.type === "task" ? (s.task === "voice" ? "voice" : s.task === "call" ? "call" : "task") : s.type);
const WHENS = Object.keys(WHEN_LABELS) as OutreachWhen[];
const emptyV = (): OutreachVersion => ({ name: "", subject: "", body: "" });
const CLS: Record<OutreachStepType, string> = { invite: "bl", branch: "vi", email: "gr", limsg: "bl", inmail: "bl", task: "am" };

/** Zone de texte avec « Lien sur le mot sélectionné » : [mot](url), affiché comme un mot cliquable à l'envoi. */
export function MessageBox({ value, onChange, placeholder, max, rows = 6, readOnly }: { value: string; onChange: (v: string) => void; placeholder?: string; max?: number; rows?: number; readOnly?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const link = () => {
    const el = ref.current; if (!el) return;
    const a = el.selectionStart, b = el.selectionEnd; const word = value.slice(a, b).trim();
    if (!word) { alert("Sélectionne d\'abord le mot à transformer en lien."); return; }
    const url = prompt(`Adresse du lien pour « ${word} »`, "https://"); if (!url || !/^https?:\/\//.test(url)) return;
    const next = value.slice(0, a) + `[${word}](${url})` + value.slice(b); onChange(next);
  };
  return (
    <div>
      <textarea ref={ref} className="input omsg" rows={rows} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} readOnly={readOnly} maxLength={max} />
      <div className="mt-1 flex items-center gap-2 text-[11.5px] text-[var(--muted)]">
        {max ? <span className={value.length > max ? "text-[var(--red)]" : ""}>{value.length} / {max} caractères</span> : <span>Liens : sélectionne un mot puis clique le bouton ; stocké en [mot](url)</span>}
        <span className="flex-1" />
        {!readOnly && <button type="button" className="btn-sm" onClick={link}>Lien sur le mot sélectionné</button>}
      </div>
    </div>
  );
}

function Versions({ versions, onChange, subject, max, label }: { versions: OutreachVersion[]; onChange: (v: OutreachVersion[]) => void; subject: boolean; max?: number; label?: string }) {
  const [k, setK] = useState(0); const cur = versions[Math.min(k, versions.length - 1)] ?? emptyV(); const idx = Math.min(k, versions.length - 1);
  const set = (patch: Partial<OutreachVersion>) => onChange(versions.map((v, i) => (i === idx ? { ...v, ...patch } : v)));
  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-center gap-2">
        {label && <span className="muted text-xs">{label}</span>}
        {versions.length > 1 && <span className="seg">{versions.map((v, i) => <button key={i} type="button" className={i === idx ? "on" : ""} onClick={() => setK(i)}>{v.name || `Version ${String.fromCharCode(65 + i)}`}</button>)}</span>}
        <span className="flex-1" />
        <button type="button" className="btn-sm" onClick={() => { onChange([...versions, emptyV()]); setK(versions.length); }}>+ Version</button>
        {versions.length > 1 && <button type="button" className="btn-sm" onClick={() => { onChange(versions.filter((_, i) => i !== idx)); setK(0); }}>Retirer</button>}
      </div>
      {subject && <><div className="label">Objet</div><input className="input mb-2" value={cur.subject} onChange={(e) => set({ subject: e.target.value })} placeholder="Objet de l'email" /></>}
      <MessageBox value={cur.body} onChange={(v) => set({ body: v })} max={max} />
    </div>
  );
}

export default function StepsEditor({ steps, onChange, locked = 0, anchored = false }: { steps: OutreachStep[]; onChange: (s: OutreachStep[]) => void; locked?: number; anchored?: boolean }) {
  const upd = (i: number, patch: Partial<OutreachStep>) => onChange(steps.map((s, k) => (k === i ? { ...s, ...patch } : s)));
  const setWait = (i: number, n: number) => { const prevDay = steps[i - 1]?.day ?? 0; const delta = prevDay + n - steps[i].day; onChange(steps.map((s, k) => (k >= i ? { ...s, day: s.day + delta, dayTo: s.dayTo != null ? s.dayTo + delta : s.dayTo } : s))); };
  const setType = (i: number, ui: UiType) => {
    const s = steps[i]; const type: OutreachStepType = ui === "voice" || ui === "call" ? "task" : ui;
    const n: OutreachStep = { type, day: s.day, dayTo: ui === "call" || type === "branch" ? s.dayTo ?? s.day + 3 : null, when: s.when, note: s.note };
    if (type === "branch") { n.yes = { kind: "voice", versions: [emptyV()] }; n.no = { after: 3, kind: "inmail", versions: [emptyV()] }; } else n.versions = s.versions?.length ? s.versions : [emptyV()];
    if (type === "email") n.reply = false;
    if (type === "task") { n.task = ui === "voice" ? "voice" : ui === "call" ? "call" : "reply"; if (ui === "call") n.attempts = s.attempts ?? 3; }
    onChange(steps.map((x, k) => (k === i ? n : x)));
  };
  const remove = (i: number) => onChange(steps.filter((_, k) => k !== i));
  const add = () => { const last = steps[steps.length - 1]; onChange([...steps, { type: "email", day: (last ? (last.dayTo ?? last.day) : 0) + 3, when: "always", reply: false, versions: [emptyV()] }]); };
  return (
    <div className="flex flex-col">
      {steps.map((s, i) => {
        const isLocked = i < locked;
        return (
          <div key={i}>
            {i > 0 && !isLocked && <div className="owait">Attendre <input type="number" className="input w-16" value={s.day - steps[i - 1].day} min={0} onChange={(e) => setWait(i, Math.max(0, Number(e.target.value) || 0))} /> jour(s) après l&apos;étape {i}</div>}
            {isLocked ? (
              <div className={`ostep ${CLS[s.type]} locked`}><div className="flex flex-wrap items-center gap-2"><b>Étape {i + 1}</b><span className="pill pill-navy">{stepLabel(s)}</span><span className="pill">{dayLabel(s)}</span><span className="muted text-xs">{WHEN_LABELS[s.when]}</span><span className="flex-1" /><span className="pill pill-warn">enclenchée · verrouillée</span></div>{s.versions?.[0]?.subject && <div className="muted mt-1 truncate text-xs">{s.versions[0].subject}</div>}</div>
            ) : (
              <div className={`ostep ${CLS[s.type]}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <b>Étape {i + 1}</b>
                  <select className="input w-auto" value={uiTypeOf(s)} onChange={(e) => setType(i, e.target.value as UiType)} aria-label="Type d'étape">{UI_TYPES.map(([t, l]) => <option key={t} value={t}>{l}</option>)}</select>
                  {s.type === "task" && uiTypeOf(s) === "task" && <select className="input w-auto" value={s.task ?? "reply"} onChange={(e) => upd(i, { task: e.target.value as OutreachTaskKind })} aria-label="Tâche">{(["reply", "custom"] as OutreachTaskKind[]).map((k) => <option key={k} value={k}>{TASK_LABELS[k]}</option>)}</select>}
                  {uiTypeOf(s) === "voice" && <span className="muted text-xs">le contact arrive dans Chasse › Voice note (après acceptation de l&apos;invitation si une étape Invitation précède)</span>}
                  {s.type === "email" && <label className="toggle"><input type="checkbox" className="accent-[var(--green)]" checked={!!s.reply} onChange={(e) => upd(i, { reply: e.target.checked })} /> réponse dans le fil (sans objet)</label>}
                  <span className="flex-1" />
                  <button type="button" className="btn-sm" onClick={() => remove(i)}>Retirer</button>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                  <span className="muted">Jour</span><input type="number" className="input w-16" value={s.day} onChange={(e) => upd(i, { day: Number(e.target.value) || 0 })} aria-label="Jour" />
                  <span className="muted">à</span><input type="number" className="input w-16" value={s.dayTo ?? ""} placeholder="—" onChange={(e) => upd(i, { dayTo: e.target.value === "" ? null : Number(e.target.value) })} aria-label="Jour de fin" />
                  <span className="pill pill-navy">{dayLabel(s)}</span>
                  {anchored && <span className="muted text-xs">(compté depuis la date de l&apos;évènement)</span>}
                  {s.type === "task" && s.task === "call" && <><span className="muted ml-2">Essais</span><input type="number" className="input w-16" min={1} max={10} value={s.attempts ?? 3} onChange={(e) => upd(i, { attempts: Math.max(1, Number(e.target.value) || 3) })} aria-label="Essais" /></>}
                  <span className="flex-1" />
                  <span className="muted">Condition</span>
                  <select className="input w-auto" value={s.when} onChange={(e) => upd(i, { when: e.target.value as OutreachWhen })} aria-label="Condition">{WHENS.map((w) => <option key={w} value={w}>{WHEN_LABELS[w]}</option>)}</select>
                </div>
                <div className="mt-3">
                  {s.type === "branch" ? (
                    <div className="grid gap-3 md:grid-cols-2">
                      <div className="obox"><b className="text-sm">Si connecté sur LinkedIn (invitation acceptée)</b>
                        <select className="input mt-2 w-auto" value={s.yes?.kind ?? "voice"} onChange={(e) => upd(i, { yes: { kind: e.target.value as OutreachBranchKind, versions: s.yes?.versions ?? [emptyV()] } })} aria-label="Si connecté">{Object.entries(BRANCH_YES_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                        <div className="mt-2"><Versions versions={s.yes?.versions ?? [emptyV()]} onChange={(v) => upd(i, { yes: { kind: s.yes?.kind ?? "voice", versions: v } })} subject={false} /></div>
                      </div>
                      <div className="obox"><b className="text-sm">Sinon, après <input type="number" className="input mx-1 w-14" value={s.no?.after ?? 3} min={0} onChange={(e) => upd(i, { no: { ...(s.no ?? { kind: "inmail", versions: [emptyV()] }), after: Math.max(0, Number(e.target.value) || 0) } })} aria-label="Délai" /> jour(s)</b>
                        <select className="input mt-2 w-auto" value={s.no?.kind ?? "inmail"} onChange={(e) => upd(i, { no: { after: s.no?.after ?? 3, kind: e.target.value as OutreachBranchKind, versions: s.no?.versions ?? [emptyV()] } })} aria-label="Sinon">{Object.entries(BRANCH_NO_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                        {s.no?.kind !== "skip" && <div className="mt-2"><Versions versions={s.no?.versions ?? [emptyV()]} onChange={(v) => upd(i, { no: { after: s.no?.after ?? 3, kind: s.no?.kind ?? "inmail", versions: v } })} subject={s.no?.kind === "inmail"} label={s.no?.kind === "call" ? "Script de l\'appel (poussé dans Chasse)" : undefined} /></div>}
                      </div>
                    </div>
                  ) : (
                    <Versions versions={s.versions ?? [emptyV()]} onChange={(v) => upd(i, { versions: v })} subject={(s.type === "email" && !s.reply) || s.type === "inmail"} max={s.type === "invite" ? INVITE_MAX : undefined} label={s.type === "invite" ? `Invitation · ${INVITE_MAX} caractères max.` : s.type === "task" ? (s.task === "call" ? "Script de l\'appel (affiché dans Chasse)" : "Message à dire ou consigne") : undefined} />
                  )}
                </div>
                <details className="mt-2"><summary className="muted cursor-pointer text-xs">Consigne interne (jamais envoyée){s.note ? " · " : ""}<span className="text-[var(--ink)]">{s.note ? s.note.slice(0, 80) : ""}</span></summary><input className="input mt-1" value={s.note ?? ""} onChange={(e) => upd(i, { note: e.target.value })} placeholder="Ex. : personnaliser avec un contexte frais" /></details>
              </div>
            )}
          </div>
        );
      })}
      <div className="mt-3 flex items-center gap-3"><button type="button" className="btn-sm" onClick={add}>+ Ajouter une étape</button><span className="muted text-xs">Variables : {"{{FirstName}}"} · {"{{Company}}"} · {"{{Sender}}"} (expéditeur de la campaign : Paul, Boris ou Lola)</span></div>
    </div>
  );
}
