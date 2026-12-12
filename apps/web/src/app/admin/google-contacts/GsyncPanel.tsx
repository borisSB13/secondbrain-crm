"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { regenerateGsyncToken, setGsyncOnRemove } from "@/app/actions/integrations";

type U = { code: string; name: string; n: number; fetched: string; hasToken: boolean; url: string; script: string };
const dt = (iso: string) => (iso ? new Date(iso).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");

/** Synchro Google Contacts (viewGsync) : compteurs par personne, état, et installation du script. */
export default function GsyncPanel({ me, users, onRemove, manifest }: { me: string; users: U[]; onRemove: string; manifest: string }) {
  const router = useRouter(); const [pending, start] = useTransition();
  const [who, setWho] = useState(users.some((u) => u.code === me) ? me : users[0]?.code ?? ""); const [rm, setRm] = useState(onRemove); const [toast, setToast] = useState("");
  const u = users.find((x) => x.code === who);
  const copy = async (text: string, what: string) => { try { await navigator.clipboard.writeText(text); setToast(`${what} copié`); } catch { setToast("Copie impossible : sélectionne le texte ci-dessous"); } setTimeout(() => setToast(""), 2500); };
  const state = (x: U) => !x.hasToken ? ["Non installé", "var(--muted)"] : !x.fetched ? ["En attente du script", "#9a6614"] : Date.now() - new Date(x.fetched).getTime() < 2 * 3600e3 ? ["OK", "var(--green-dark)"] : ["Pas de lecture depuis 2 h", "var(--red)"];
  return (
    <div className="flex flex-col gap-4">
      <section className="card">
        <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold text-[var(--navy)]">Synchro Google Contacts <span className="muted text-xs font-normal">listes de cold call → libellé « Prospection »</span></h1>
        <div className="muted mb-3 text-[12.5px] leading-relaxed">Le CRM expose la liste de cold call de chaque personne (les contacts avec un numéro valide) sur une adresse protégée par un jeton. Un petit script dans le compte Google de chacun la lit toutes les heures et met à jour ses contacts.</div>
        <div className="kpis">
          {users.map((x, i) => <div key={x.code} className={`kpi ${i === 0 ? "accent" : ""}`}><div className="lab">Liste {x.name}</div><div className="val">{x.n}</div><div className="det">contacts avec numéro</div></div>)}
          <div className="kpi"><div className="lab">Dernière lecture par un script</div><div className="val text-base">{dt(users.map((x) => x.fetched).filter(Boolean).sort().reverse()[0] ?? "")}</div><div className="det">{users.map((x) => `${x.name} : ${dt(x.fetched)}`).join(" · ")}</div></div>
          <div className="kpi"><div className="lab">État</div>{users.map((x) => { const [t, c] = state(x); return <div key={x.code} className="text-sm font-semibold" style={{ color: c }}>{x.name} : {t}</div>; })}</div>
        </div>
      </section>
      <section className="card">
        <h2 className="flex flex-wrap items-center gap-2 font-semibold text-[var(--navy)]">Installer le script dans un compte Google <span className="muted text-xs font-normal">une seule fois par personne</span></h2>
        <div className="fields tight mb-2">
          <div className="fld"><label>Pour qui</label><span className="seg">{users.map((x) => <button key={x.code} type="button" className={who === x.code ? "on" : ""} onClick={() => setWho(x.code)}>{x.name}</button>)}</span></div>
          <div className="fld"><label>Quand un contact sort de la liste</label><select className="input" value={rm} onChange={(e) => { setRm(e.target.value); start(async () => { await setGsyncOnRemove(e.target.value); router.refresh(); }); }}><option value="unlabel">Le retirer du libellé Prospection</option><option value="delete">Supprimer le contact (s'il a été créé par le script)</option><option value="keep">Ne rien faire</option></select></div>
        </div>
        {toast && <div className="mb-2 rounded-lg bg-[var(--green-soft)] px-3 py-1.5 text-sm text-[var(--green-dark)]">{toast}</div>}
        {u && (
          <ol className="list-decimal space-y-2 pl-5 text-[13px] leading-relaxed">
            <li>Jeton d'accès de {u.name} : {u.hasToken ? <span className="pill pill-ok">généré</span> : <span className="pill pill-warn">à générer</span>} <button type="button" className="btn-sm ml-1" disabled={pending} onClick={() => { if (u.hasToken && !confirm("Régénérer le jeton ? Le script déjà installé cessera de fonctionner tant que le nouveau script n'est pas collé.")) return; start(async () => { await regenerateGsyncToken(u.code); router.refresh(); }); }}>{u.hasToken ? "Régénérer le jeton" : "Générer le jeton"}</button><div className="muted text-xs">Le jeton est inclus dans le script : ne le partage pas. Le régénérer invalide l'ancien.</div></li>
            <li>Connecte-toi au compte Google de {u.name}, ouvre <a className="link" href="https://script.google.com/home/projects/create" target="_blank" rel="noopener">script.google.com › Nouveau projet</a>, nomme-le « CRM → Contacts ».</li>
            <li>Efface le contenu et colle le script : <button type="button" className="btn-sm btn-primary" disabled={!u.script} onClick={() => copy(u.script, "Script")}>Copier le script ({u.name})</button></li>
            <li>Active <b>People API</b> :
              <div className="mt-1 rounded-lg bg-zinc-50 px-3 py-2"><b>Méthode simple :</b> à gauche, <b>Services</b> (+) → <b>People API</b> → Ajouter.</div>
              <div className="mt-1 rounded-lg bg-zinc-50 px-3 py-2"><b>Si le bouton Services (+) ne réagit pas :</b>
                <ol className="list-[lower-alpha] pl-5"><li>Icône engrenage ⚙️ <b>Paramètres du projet</b> → coche <b>« Afficher le fichier manifeste appsscript.json dans l'éditeur »</b>.</li>
                  <li>Reviens dans l'<b>Éditeur</b>, ouvre le fichier <b>appsscript.json</b>, remplace tout son contenu : <button type="button" className="btn-sm" onClick={() => copy(manifest, "Manifeste")}>Copier le manifeste</button> puis enregistre (⌘S).</li>
                  <li>Vérifie que <b>People</b> apparaît sous « Services » à gauche, puis reviens dans <b>Code.gs</b>.</li></ol></div></li>
            <li>En haut, choisis la fonction <b>setup</b> puis <b>Exécuter</b>, et autorise l'accès (contacts + requêtes externes).</li>
            <li>En cas d'erreur : « People is not defined » → le manifeste n'est pas enregistré · « application bloquée » → l'administrateur Google Workspace doit autoriser les scripts.</li>
            <li>C'est tout : la synchro tourne ensuite toute seule toutes les heures. Les contacts arrivent dans le libellé <b>Prospection</b>.</li>
          </ol>
        )}
        {u?.script && <details className="mt-3"><summary className="muted cursor-pointer text-xs">Voir le script</summary><pre className="mt-1 max-h-72 overflow-auto rounded-lg bg-zinc-50 p-3 text-[11px] leading-snug">{u.script}</pre></details>}
        <div className="muted mt-3 text-xs">Seuls les contacts de la liste de cold call avec un numéro valide sont synchronisés (pas les numéros signalés faux). Avant de créer un contact, le script cherche un doublon dans tes contacts Google (même numéro ou même email) : s'il existe, il l'ajoute simplement au libellé Prospection sans modifier ses informations. Le libellé Prospection existant est réutilisé.</div>
      </section>
    </div>
  );
}
