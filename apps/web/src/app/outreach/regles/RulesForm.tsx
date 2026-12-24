"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { AccountRowUI } from "@/lib/outreach/queries";
import type { OutreachSettings } from "@sbcrm/core";
import { saveOutreachSettings, saveOutreachAccount, removeOutreachAccount, refreshOutreachAccounts } from "@/app/actions/outreach";
import { fmtDate, ownerName } from "@/lib/format";

const DAYS = ["D", "L", "M", "M", "J", "V", "S"];
const SLOTS: [string, string, string][] = [["PM", "linkedin", "Paul · LinkedIn"], ["PM", "email", "Paul · Email"], ["BL", "linkedin", "Boris · LinkedIn"], ["BL", "email", "Boris · Email"], ["LO", "email", "Lola · Email marketing"]];

/** Règles : comptes connectés (Unipile), fenêtre d'envoi, rythme et plafonds, sécurité, arrêts, fiche contact. */
export default function RulesForm({ settings, accounts, unipile, webhookSecret }: { settings: OutreachSettings; accounts: AccountRowUI[]; unipile: boolean; webhookSecret: boolean }) {
  const router = useRouter(); const [pending, start] = useTransition();
  const [s, setS] = useState(settings); const [dirty, setDirty] = useState(false); const [msg, setMsg] = useState("");
  const [edit, setEdit] = useState<{ owner: string; channel: string; providerAccountId: string; label: string } | null>(null);
  const [link, setLink] = useState<{ label: string; url: string } | null>(null);
  const set = (patch: Partial<OutreachSettings>) => { setS((x) => ({ ...x, ...patch })); setDirty(true); };
  const flash = (t: string) => { setMsg(t); setTimeout(() => setMsg(""), 3000); };
  const save = () => start(async () => { const r = await saveOutreachSettings(s); flash(r.ok ? "Règles enregistrées" : r.error); if (r.ok) setDirty(false); router.refresh(); });
  const connect = () => { if (!edit) return; const label = `${ownerName(edit.owner)} · ${edit.channel === "linkedin" ? "LinkedIn" : "Email"}`; start(async () => { const r = await saveOutreachAccount(edit); if (!r.ok) { flash(r.error); return; } setEdit(null); if (r.link) { setLink({ label, url: r.link }); const w = window.open(r.link, "_blank", "noopener"); if (!w) flash("Clique sur « Ouvrir Unipile » ci-dessous (fenêtre bloquée par le navigateur)"); } else flash("Compte enregistré"); router.refresh(); }); };
  const num = (k: keyof OutreachSettings, v: string) => set({ [k]: Number(v) || 0 } as Partial<OutreachSettings>);
  const st = (a?: AccountRowUI) => (!a ? ["Non connecté", "bg-[#eef1f5] text-[var(--muted)]"] : a.status === "connected" ? ["Connecté", "pill-ok"] : a.status === "pending" ? ["En attente · termine chez Unipile puis « Relire l'état »", "pill-warn"] : ["Déconnecté", "pill-red"]);
  return (
    <section className="card">
      <div className="flex flex-wrap items-center gap-3"><h2 className="text-xl font-bold text-[var(--navy)]">Règles</h2><span className="muted text-sm">Valables pour toutes les campaigns.</span><span className="flex-1" />{msg && <span className="text-sm text-[var(--green-dark)]">{msg}</span>}<button type="button" className="btn-primary" disabled={pending || !dirty} onClick={save}>Enregistrer</button></div>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="obox bg-white">
          <h3 className="text-[15px] font-semibold text-[var(--navy)]">Comptes connectés</h3>
          <p className="muted mt-1 text-xs">Via Unipile. Chaque campaign choisit son expéditeur : Paul, Boris, Lola (adresse marketing, email uniquement) ou le propriétaire de chaque contact. Les plafonds s&apos;appliquent par compte.</p>
          {!unipile && <p className="mt-2 rounded-lg bg-[var(--amber-soft)] px-2.5 py-1.5 text-xs text-[#7d5410]">Unipile n&apos;est pas configuré (UNIPILE_API_KEY, UNIPILE_DSN dans l&apos;environnement) : les campaigns tournent en mode essai, sans envoi réel.</p>}
          <div className="mt-2 flex flex-col">
            {SLOTS.map(([o, ch, label]) => { const a = accounts.find((x) => x.owner === o && x.channel === ch); const [l, cls] = st(a); return (
              <div key={label} className="flex items-center gap-2 border-b border-[var(--line)] py-2 text-sm"><span className="flex-1">{label}{a?.label && <span className="muted text-xs"> · {a.label}</span>}{a?.lastError && <div className="muted text-xs">{a.lastError}</div>}</span><span className={`pill ${cls}`}>{l}</span><button type="button" className="btn-sm" onClick={() => setEdit({ owner: o, channel: ch, providerAccountId: a?.providerAccountId ?? "", label: a?.label ?? "" })}>{a ? "Gérer" : "Connecter"}</button>{a && <button type="button" className="btn-sm border-0" title="Retirer" disabled={pending} onClick={() => start(async () => { await removeOutreachAccount(a.id); router.refresh(); })}>×</button>}</div>
            ); })}
          </div>
          {edit && (
            <div className="mt-3 rounded-lg border border-[var(--line)] bg-[#f8fafc] p-3 text-sm">
              <b>{ownerName(edit.owner)} · {edit.channel === "linkedin" ? "LinkedIn" : "Email"}</b>
              <label className="label mt-2">Identifiant du compte chez Unipile <span className="muted">(laisser vide pour ouvrir le lien de connexion hébergé)</span></label><input className="input" value={edit.providerAccountId} onChange={(e) => setEdit({ ...edit, providerAccountId: e.target.value })} placeholder="ex. 5Z2…" />
              <label className="label mt-2">Libellé</label><input className="input" value={edit.label} onChange={(e) => setEdit({ ...edit, label: e.target.value })} placeholder="adresse ou nom du profil" />
              <div className="mt-2 flex gap-2"><button type="button" className="btn-primary" disabled={pending} onClick={connect}>{edit.providerAccountId ? "Enregistrer" : "Ouvrir le lien de connexion"}</button><button type="button" className="btn" onClick={() => setEdit(null)}>Annuler</button></div>
            </div>
          )}
          {link && <div className="mt-3 rounded-lg border border-[var(--green)] bg-[#f6fcf9] p-3 text-sm"><b>{link.label}</b> : termine la connexion chez Unipile, puis reviens ici et clique « Relire l&apos;état chez Unipile ».<div className="mt-2 flex gap-2"><a className="btn-primary" href={link.url} target="_blank" rel="noopener noreferrer">Ouvrir Unipile</a><button type="button" className="btn" onClick={() => setLink(null)}>Fermer</button></div></div>}
          <div className="mt-3 flex gap-2"><button type="button" className="btn-sm" disabled={pending || !unipile} onClick={() => start(async () => { const r = await refreshOutreachAccounts(); flash(r.ok ? `État relu (${r.n} compte${(r.n ?? 0) > 1 ? "s" : ""})` : r.error); router.refresh(); })}>Relire l&apos;état chez Unipile</button></div>
          <p className="muted mt-2 text-xs">Webhooks Unipile : {webhookSecret ? "secret configuré" : "UNIPILE_WEBHOOK_SECRET absent, les réponses ne remontent pas automatiquement"}. Adresse à déclarer chez Unipile : <code>https://&lt;votre-app&gt;/api/webhooks/unipile?token=&lt;UNIPILE_WEBHOOK_SECRET&gt;</code> (le tableau de bord Unipile ne propose pas d&apos;en-tête personnalisé, le secret passe dans l&apos;adresse).</p>
        </div>
        <div className="obox bg-white">
          <h3 className="text-[15px] font-semibold text-[var(--navy)]">Fenêtre d&apos;envoi</h3>
          <p className="muted mt-1 text-xs">Une étape qui tombe hors fenêtre attend la prochaine plage. Les suivantes sont décalées d&apos;autant.</p>
          <div className="label mt-2">Jours</div>
          <div className="flex gap-1.5">{[1, 2, 3, 4, 5, 6, 0].map((d) => <button key={d} type="button" className={`inline-flex h-9 w-9 items-center justify-center rounded-lg text-sm font-bold ${s.window.days.includes(d) ? "bg-[var(--green)] text-white" : "bg-[#eef1f5] text-[var(--navy)]"}`} onClick={() => set({ window: { ...s.window, days: s.window.days.includes(d) ? s.window.days.filter((x) => x !== d) : [...s.window.days, d] } })} aria-pressed={s.window.days.includes(d)}>{DAYS[d]}</button>)}</div>
          <div className="mt-3 grid grid-cols-2 gap-3"><div><label className="label">De</label><input type="time" className="input" aria-label="Début de la fenêtre" value={s.window.from} onChange={(e) => set({ window: { ...s.window, from: e.target.value } })} /></div><div><label className="label">À</label><input type="time" className="input" aria-label="Fin de la fenêtre" value={s.window.to} onChange={(e) => set({ window: { ...s.window, to: e.target.value } })} /></div></div>
          <div className="label mt-3">Fuseau horaire</div><div className="input bg-[#f8fafc]">Celui du prospect (pays du contact, sinon du compte), sinon Europe/Paris</div>
          <label className="toggle mt-3"><input type="checkbox" className="accent-[var(--green)]" checked={s.holidays} onChange={(e) => set({ holidays: e.target.checked })} /> Pas d&apos;envoi les jours fériés du pays du prospect</label>
        </div>
        <div className="obox bg-white">
          <h3 className="text-[15px] font-semibold text-[var(--navy)]">Rythme et plafonds</h3>
          <p className="muted mt-1 text-xs">Par compte et par jour. Les envois sont espacés au hasard, jamais à heure fixe.</p>
          <div className="mt-2 grid grid-cols-2 gap-3">
            <div><label className="label">Écart min. (minutes)</label><input type="number" className="input" aria-label="Écart min. (minutes)" value={s.gapMin} onChange={(e) => num("gapMin", e.target.value)} /></div><div><label className="label">Écart max. (minutes)</label><input type="number" className="input" aria-label="Écart max. (minutes)" value={s.gapMax} onChange={(e) => num("gapMax", e.target.value)} /></div>
            <div><label className="label">Emails / jour</label><input type="number" className="input" value={s.caps.email} onChange={(e) => set({ caps: { ...s.caps, email: Number(e.target.value) || 0 } })} /></div><div><label className="label">Invitations LinkedIn / jour</label><input type="number" className="input" value={s.caps.invite} onChange={(e) => set({ caps: { ...s.caps, invite: Number(e.target.value) || 0 } })} /></div>
            <div><label className="label">Messages LinkedIn / jour</label><input type="number" className="input" value={s.caps.limsg} onChange={(e) => set({ caps: { ...s.caps, limsg: Number(e.target.value) || 0 } })} /></div><div><label className="label">InMails / jour</label><input type="number" className="input" value={s.caps.inmail} onChange={(e) => set({ caps: { ...s.caps, inmail: Number(e.target.value) || 0 } })} /></div>
          </div>
          <label className="toggle mt-3"><input type="checkbox" className="accent-[var(--green)]" checked={s.ramp.on} onChange={(e) => set({ ramp: { ...s.ramp, on: e.target.checked } })} /> <b>Montée en charge pour un nouveau compte</b></label>
          <div className="grid grid-cols-2 gap-3"><div><label className="label">Départ (invitations / jour)</label><input type="number" className="input" value={s.ramp.start} onChange={(e) => set({ ramp: { ...s.ramp, start: Number(e.target.value) || 0 } })} /></div><div><label className="label">+ par semaine</label><input type="number" className="input" value={s.ramp.perWeek} onChange={(e) => set({ ramp: { ...s.ramp, perWeek: Number(e.target.value) || 0 } })} /></div></div>
        </div>
        <div className="obox bg-white">
          <h3 className="text-[15px] font-semibold text-[var(--navy)]">Sécurité</h3>
          <p className="muted mt-1 text-xs">Garde-fous appliqués à chaque import et à chaque envoi.</p>
          <ul className="mt-2 flex flex-col gap-1.5 text-sm">
            <li>✓ Un prospect ne peut être actif que dans une campaign à la fois</li>
            <li className="flex items-center gap-2">✓ Ne pas réinscrire un prospect contacté par une campaign il y a moins de <input type="number" className="input w-16" value={s.reenrollDays} onChange={(e) => num("reenrollDays", e.target.value)} /> jours</li>
            <li>✓ Chaque étape n&apos;est envoyée qu&apos;une fois (registre des envois)</li>
            <li>✓ La fiche contact est relue juste avant chaque envoi (ne plus contacter, statut du compte, RDV)</li>
            <li><label className="toggle px-0"><input type="checkbox" className="accent-[var(--green)]" checked={s.dryRun} onChange={(e) => set({ dryRun: e.target.checked })} /> <b>Mode essai</b> : aucun envoi réel, historique simulé sur les fiches</label>{s.dryRun ? <span className="pill pill-warn ml-1">activé</span> : <span className="pill pill-red ml-1">envois réels</span>}</li>
          </ul>
        </div>
        <div className="obox bg-white">
          <h3 className="text-[15px] font-semibold text-[var(--navy)]">Arrêt d&apos;une campaign pour un prospect</h3>
          <p className="muted mt-1 text-xs">Par défaut ; chaque template peut ajuster.</p>
          <dl className="mt-2 grid grid-cols-[150px_1fr] gap-x-3 gap-y-2 text-sm">
            <dt className="font-semibold">Il répond</dt><dd className="muted">Arrêt · réponse écrite sur sa fiche · tâche « répondre » ou note vocale selon le template</dd>
            <dt className="font-semibold">RDV pris, compte en Pipe ou Customer</dt><dd className="muted">Arrêt immédiat, dans la même transaction que le changement</dd>
            <dt className="font-semibold">Il demande à ne plus être contacté</dt><dd className="muted">Tu cliques « Ne plus contacter » sur sa fiche : arrêt, champ coché</dd>
            <dt className="font-semibold">Absence du bureau</dt><dd className="muted">Pause jusqu&apos;à la date de retour, 7 j par défaut</dd>
            <dt className="font-semibold">Email invalide</dt><dd className="muted">Emails sautés, LinkedIn continue</dd>
            <dt className="font-semibold">Contact supprimé ou fusionné</dt><dd className="muted">Arrêt, ou prospect rattaché à la fiche conservée</dd>
          </dl>
        </div>
        <div className="obox bg-white">
          <h3 className="text-[15px] font-semibold text-[var(--navy)]">Fiche contact</h3>
          <p className="muted mt-1 text-xs">Le module vit dans le CRM : rien à connecter. Ce qu&apos;il écrit sur la fiche :</p>
          <ul className="mt-2 flex flex-col gap-1.5 text-sm">
            <li>✓ Chaque message envoyé, invitation, note vocale, réponse, rebond dans la timeline du contact</li>
            <li>✓ « Dernier échange » mis à jour</li>
            <li><label className="toggle px-0"><input type="checkbox" className="accent-[var(--green)]" checked={s.replyTask} onChange={(e) => set({ replyTask: e.target.checked })} /> Créer aussi une ligne dans Chasse quand un prospect répond</label></li>
            <li>✓ Étape « Cold call » poussée dans Chasse avec script, fenêtre et origine ; retirée si la campaign s&apos;arrête</li>
            <li>✓ Résultat d&apos;appel saisi dans Chasse → suite de la campaign</li>
          </ul>
          <div className="label mt-3">Adresses de test (mode essai avec Unipile configuré)</div><input className="input" value={s.testEmails.join(", ")} onChange={(e) => set({ testEmails: e.target.value.split(/[,;\s]+/).filter(Boolean) })} placeholder="test@secondbrain… (facultatif)" />
          <p className="muted mt-1 text-xs">Dernier compte relu : {accounts.length ? accounts.map((a) => `${ownerName(a.owner)} ${a.channel}${a.connectedAt ? " · " + fmtDate(a.connectedAt.slice(0, 10)) : ""}`).join(" · ") : "aucun"}</p>
        </div>
      </div>
    </section>
  );
}
