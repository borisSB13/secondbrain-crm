"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { refreshNotionInventory } from "@/app/actions/notes";

/** Fiche compte : relit la page Notion du compte (liaison automatique, bases, lignes des bases de notes). */
export default function NotionRefresh({ accountId }: { accountId: string }) {
  const router = useRouter(); const [pending, start] = useTransition(); const [msg, setMsg] = useState("");
  return <span className="inline-flex items-center gap-1.5"><button type="button" className="btn-sm" disabled={pending} title="Relire la page Notion du compte (bases et notes)" onClick={() => start(async () => { const r = await refreshNotionInventory(accountId); setMsg(r.ok ? (r.data.nolink ? "Aucune page Notion liée" : `${r.data.notes} note${r.data.notes > 1 ? "s" : ""} · ${r.data.databases} base${r.data.databases > 1 ? "s" : ""}`) : r.error); router.refresh(); })}>{pending ? "…" : "↻ Notion"}</button>{msg && <span className="muted text-xs">{msg}</span>}</span>;
}
