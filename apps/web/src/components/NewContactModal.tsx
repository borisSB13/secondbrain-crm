"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Modal from "./Modal";
import ContactForm from "./ContactForm";
import { openContact } from "./openContact";
import { useIndex } from "./useIndex";
import type { ContactRow } from "@/lib/queries/contacts";
import type { AccountRow } from "@/lib/queries/accounts";
import type { ValueItem, EventItem } from "@/lib/config";

export type ContactCfg = { ct: ValueItem[]; jc: ValueItem[]; ap: ValueItem[]; events: EventItem[]; users: { code: string; name: string }[] };

/** Pop-up « Nouveau contact » : le compte peut être pré-sélectionné ; à la création, la fiche s'ouvre dans le panneau latéral. */
export default function NewContactModal({ cfg, accountId, onClose, onCreated }: { cfg: ContactCfg; accountId?: string; onClose: () => void; onCreated?: (id: string) => void }) {
  const router = useRouter();
  const accIdx = useIndex<AccountRow>("/api/accounts/index"); const ctIdx = useIndex<ContactRow>("/api/contacts/index");
  const accounts = useMemo(() => accIdx.rows.map((a) => ({ id: a.id, name: a.n })).sort((a, b) => a.name.localeCompare(b.name, "fr")), [accIdx.rows]);
  const [acc, setAcc] = useState(accountId ?? "");
  const current = acc || accounts[0]?.id || "";
  const colleagues = useMemo(() => ctIdx.rows.filter((c) => c.a === current).map((c) => ({ id: c.id, firstName: c.fn, lastName: c.ln, title: c.ti })), [ctIdx.rows, current]);
  const created = (id: string) => { ctIdx.mutate(); onClose(); onCreated?.(id); router.refresh(); openContact(id); };
  if (!accIdx.rows.length) return <Modal label="Nouveau contact" title="Nouveau contact" onClose={onClose} width="max-w-3xl"><div className="muted py-6 text-center text-sm">{accIdx.error ? "Impossible de charger les comptes" : "Chargement des comptes…"}</div></Modal>;
  return (
    <Modal label="Nouveau contact" title="Nouveau contact" sub="La fiche s'ouvre dans le panneau de droite une fois créée." onClose={onClose} width="max-w-3xl">
      <ContactForm plain cfg={cfg} accounts={accounts} colleagues={colleagues} onAccountChange={setAcc} onDone={onClose} onCreated={created}
        initial={{ accountId: current, firstName: "", lastName: "", title: "", email: "", phone: "", phone2: "", linkedinUrl: "", status: "Pas adressé", approachChannel: "", approachedBy: "", jobCategory: "", isKeyPeople: false, campaign: "", country: "", city: "", cityCountry: "", managerId: "", notes: "", events: [] }} />
    </Modal>
  );
}
