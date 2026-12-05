"use client";
import { useMemo, useState, useDeferredValue } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { norm } from "@sbcrm/core";
import type { AccountRow } from "@/lib/queries/accounts";
import type { ValueItem } from "@/lib/config";
import { useIndex, countBy } from "@/components/useIndex";
import MultiSelect from "@/components/MultiSelect";
import VirtualTable, { type Column } from "@/components/VirtualTable";
import { Badge } from "@/components/Badge";
import { relDate, fmtDate, ownerName } from "@/lib/format";

export default function AccountsList({ cfg }: { cfg: { acc: ValueItem[]; users: { code: string; name: string }[] } }) {
  const router = useRouter();
  const { rows, isLoading, error } = useIndex<AccountRow>("/api/accounts/index");
  const [q, setQ] = useState(""); const dq = useDeferredValue(q);
  const [st, setSt] = useState<string[]>([]); const [co, setCo] = useState<string[]>([]); const [ind, setInd] = useState<string[]>([]);
  const [crm, setCrm] = useState<string[]>([]); const [own, setOwn] = useState<string[]>([]); const [target, setTarget] = useState(false);
  const [sort, setSort] = useState<"last" | "name" | "nc">("last");
  const opts = useMemo(() => ({
    st: countBy(rows, (r) => r.st).map((o) => ({ ...o, label: cfg.acc.find((v) => v.value === o.value)?.label ?? o.label })),
    co: countBy(rows, (r) => r.co), ind: countBy(rows, (r) => r.ind), crm: countBy(rows, (r) => r.crm),
    own: countBy(rows, (r) => r.o).map((o) => ({ ...o, label: ownerName(o.value) || "(sans)" })),
  }), [rows, cfg]);
  const filtered = useMemo(() => {
    const words = norm(dq).split(" ").filter(Boolean);
    const S = new Set(st), C = new Set(co), I = new Set(ind), R = new Set(crm), O = new Set(own);
    const L = rows.filter((r) => (!words.length || words.every((w) => r.s.includes(w))) && (!S.size || S.has(r.st)) && (!C.size || C.has(r.co)) && (!I.size || I.has(r.ind)) && (!R.size || R.has(r.crm)) && (!O.size || O.has(r.o)) && (!target || r.t));
    return L.sort((a, b) => sort === "name" ? a.n.localeCompare(b.n, "fr") : sort === "nc" ? b.nc - a.nc : (b.last || "").localeCompare(a.last || "") || a.n.localeCompare(b.n, "fr"));
  }, [rows, dq, st, co, ind, crm, own, target, sort]);

  const columns: Column<AccountRow>[] = [
    { key: "n", header: "Compte", width: "minmax(200px,1.5fr)", cell: (r) => <div className="truncate"><Link href={`/comptes/${r.id}`} className="font-medium hover:underline" onClick={(e) => e.stopPropagation()}>{r.t && <span className="mr-1 text-amber-500" title="Cible prioritaire">◆</span>}{r.n}</Link>{r.stub && <span className="ml-1 rounded bg-zinc-100 px-1 text-[10px] text-zinc-500">auto</span>}<div className="truncate text-xs text-zinc-500">{r.ind}{r.r && ` · ${r.r}`}</div></div> },
    { key: "st", header: "Statut", width: "120px", cell: (r) => <Badge value={r.st} list={cfg.acc} /> },
    { key: "co", header: "Pays", width: "100px", cell: (r) => r.co },
    { key: "crm", header: "CRM", width: "110px", cell: (r) => <span className="truncate">{r.crm || <span className="text-zinc-400">—</span>}</span> },
    { key: "o", header: "Propriétaire", width: "90px", cell: (r) => ownerName(r.o) },
    { key: "nc", header: "Contacts", width: "90px", className: "text-right", cell: (r) => <span>{r.nc}{r.nkp ? <span className="ml-1 text-xs text-amber-600">★{r.nkp}</span> : null}</span> },
    { key: "nix", header: "Interactions", width: "90px", className: "text-right", cell: (r) => r.nix },
    { key: "last", header: "Dernier contact", width: "130px", cell: (r) => r.last ? <span title={`${fmtDate(r.last)} · ${r.lastSrc}`}>{relDate(r.last)} <span className="text-xs text-zinc-400">{r.lastSrc}</span></span> : <span className="text-zinc-400">jamais</span> },
    { key: "np", header: "Notion", width: "60px", className: "text-right", cell: (r) => r.np ? <span title={`${r.np} page(s) Notion`}>📄 {r.np}</span> : null },
  ];
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-2 text-xl font-semibold">Comptes <span className="text-sm font-normal text-zinc-500">{isLoading && !rows.length ? "…" : `${filtered.length} / ${rows.length}`}</span></h1>
        <input className="input w-64" placeholder="Rechercher…" value={q} onChange={(e) => setQ(e.target.value)} />
        <MultiSelect label="Statut" options={opts.st} value={st} onChange={setSt} />
        <MultiSelect label="Pays" options={opts.co} value={co} onChange={setCo} />
        <MultiSelect label="Industrie" options={opts.ind} value={ind} onChange={setInd} />
        <MultiSelect label="CRM en place" options={opts.crm} value={crm} onChange={setCrm} />
        <MultiSelect label="Propriétaire" options={opts.own} value={own} onChange={setOwn} width="w-40" />
        <button type="button" className={`chip ${target ? "on" : ""}`} onClick={() => setTarget(!target)}>◆ Cibles</button>
        <select className="input w-auto py-1" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
          <option value="last">Tri : dernier contact</option><option value="name">Tri : nom</option><option value="nc">Tri : nb contacts</option>
        </select>
        <span className="flex-1" />
        <Link href="/comptes/nouveau" className="btn-primary">+ Compte</Link>
      </div>
      {error && <p className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">Chargement impossible : {String(error.message)}</p>}
      <VirtualTable rows={filtered} columns={columns} rowKey={(r) => r.id} rowHeight={44} onRowClick={(r) => router.push(`/comptes/${r.id}`)} />
    </div>
  );
}
