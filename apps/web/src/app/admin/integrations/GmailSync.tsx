"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { syncGmailNow } from "@/app/actions/integrations";

/** Admin › Intégrations › Gmail : scan immédiat de ma boîte (sinon automatique toutes les 15 min à l'usage). */
export default function GmailSync({ connected }: { connected: boolean }) {
  const router = useRouter(); const [busy, start] = useTransition(); const [msg, setMsg] = useState("");
  const sync = () => start(async () => {
    const r = await syncGmailNow();
    setMsg(r.error ? r.error : `${r.threads} fil${r.threads > 1 ? "s" : ""} analysé${r.threads > 1 ? "s" : ""} · ${r.matched} rattaché${r.matched > 1 ? "s" : ""} à ${r.contacts} contact${r.contacts > 1 ? "s" : ""}`);
    router.refresh();
  });
  return <div className="mt-3 flex flex-wrap items-center gap-2.5"><button type="button" className="btn btn-primary" disabled={busy || !connected} onClick={sync}>{busy ? "Scan en cours…" : "↻ Scanner ma boîte maintenant"}</button><span className="muted text-xs">{msg}</span></div>;
}
