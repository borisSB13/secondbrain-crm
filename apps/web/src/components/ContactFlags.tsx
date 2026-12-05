"use client";
import { useTransition } from "react";
import { flagBad } from "@/app/actions/contacts";

/** Téléphone / email avec signalement « faux ». Un email signalé bloque l'enrichissement FullEnrich. */
export default function ContactFlags({ id, phone, phone2, email, badPhones, badEmails }: { id: string; phone: string; phone2: string; email: string; badPhones: string[]; badEmails: string[] }) {
  const [pending, start] = useTransition();
  const Row = ({ kind, value }: { kind: "phone" | "email"; value: string }) => {
    if (!value) return null;
    const bad = (kind === "phone" ? badPhones : badEmails).includes(value);
    return (
      <div className="flex items-center gap-2 text-sm" id={kind === "phone" ? "tel" : undefined}>
        <a className={`link ${bad ? "line-through text-red-600" : ""}`} href={kind === "phone" ? `tel:${value.replace(/\s+/g, "")}` : `mailto:${value}`}>{value}</a>
        <button type="button" className={`btn-sm ${bad ? "border-red-300 text-red-600" : "text-zinc-500"}`} disabled={pending} title={bad ? "Annuler le signalement" : kind === "phone" ? "Signaler un mauvais numéro" : "Signaler un mauvais email"} onClick={() => start(() => { flagBad(id, kind, value, !bad); })}>{bad ? (kind === "phone" ? "mauvais numéro" : "wrong email") : "⚑"}</button>
      </div>
    );
  };
  return (
    <div className="flex flex-col gap-1">
      <Row kind="phone" value={phone} /><Row kind="phone" value={phone2} /><Row kind="email" value={email} />
      {email && badEmails.includes(email) && <button type="button" className="btn-sm w-fit cursor-not-allowed border-red-300 bg-red-50 text-red-700" title="Wrong email" disabled>Enrichir (FullEnrich)</button>}
      {email && !badEmails.includes(email) && <button type="button" className="btn-sm w-fit" disabled title="Disponible à l'étape (e)">Enrichir (FullEnrich)</button>}
    </div>
  );
}
