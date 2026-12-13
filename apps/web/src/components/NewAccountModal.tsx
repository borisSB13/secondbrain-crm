"use client";
import { useRouter } from "next/navigation";
import Modal from "./Modal";
import AccountForm from "./AccountForm";
import type { ValueItem } from "@/lib/config";

/** Pop-up « Nouveau compte » : à la création, on ouvre la fiche du compte. */
export default function NewAccountModal({ cfg, onClose, onCreated }: { cfg: { acc: ValueItem[]; users: { code: string; name: string }[] }; onClose: () => void; onCreated?: (id: string) => void }) {
  const router = useRouter();
  return (
    <Modal label="Nouveau compte" title="Nouveau compte" sub="La région se déduit du pays si elle est laissée vide." onClose={onClose} width="max-w-3xl">
      <AccountForm plain cfg={cfg} onDone={onClose} onCreated={(id) => { onClose(); onCreated?.(id); router.push(`/comptes/${id}`); }}
        initial={{ name: "", region: "", country: "", ownerCode: "", isTarget: false, isQualified: false, employees: null, fieldReps: null, segment: "", status: "0. Unknown", industry: "", crmInPlace: "", nbaTool: "", rfpTool: "", voiceReporting: "", marketingTool: "", notes: "" }} />
    </Modal>
  );
}
