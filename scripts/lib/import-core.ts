/**
 * Cœur de l'import : transforme un export « sbcrm-export v2 » en lignes pour la base.
 * Pur (sans accès réseau) : testable unitairement. L'écriture est dans import-export.ts.
 */
import {
  ExportSchema, type SbExport, evKey, resolveAlias, isoDateOrNull, coerceIsoDate, msToDate, toBool, toIntOrNull, norm, type AliasMap, normalizeSettings, isStage, matchStage, parseYear, parseQuarter, parseAmount, HISTORY_MAX } from "@sbcrm/core";
import { json, type Row } from "./pg-bulk";

type Any = Record<string, unknown>;
const str = (v: unknown) => (v == null ? "" : String(v));
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const strArr = (v: unknown): string[] => arr(v).map(str).filter(Boolean);
const obj = (v: unknown): Any | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Any) : null);

/** Clés connues de l'export (via dictionary) + clés traitées explicitement. Tout le reste va dans `extra`. */
const ACCOUNT_KEYS = new Set(["id","n","r","co","o","t","d","em","sa","rx","st","ind","crm","nba","rfp","vr","mk","stub","np","npNone","ntc","evs","nt","del","ais","aie","sug","sugx","imp","ts"]);
const CONTACT_KEYS = new Set(["id","a","fn","ln","ti","em","te","t2","tbad","ebad","li","st","ap","q","jc","kp","ev","evl","evm","evf","cp","lo","ci","cico","mgr","nt","gml","cl","fe","imp","ts","del","ais","accountName"]);
const INTERACTION_KEYS = new Set(["id","c","cc","participants","accountId","dt","ty","tx","nu","by","oc","rdv2","ap","src","gid","ts","del","ed","eu","cu"]);

function extraOf(o: Any, known: Set<string>): Any {
  const e: Any = {};
  for (const [k, v] of Object.entries(o)) if (!known.has(k)) e[k] = v;
  return e;
}

export interface Prepared {
  export: SbExport;
  users: Row[];
  valueLists: Row[];
  valueAliases: Row[];
  events: Row[];
  eventByKey: Map<string, string>; // legacyKey -> event id
  accounts: Row[];
  accountTracking: Row[];
  contacts: Row[];
  managerUpdates: { id: string; managerId: string }[];
  contactEvents: Row[];
  callListEntries: Row[];
  interactions: Row[];
  participants: Row[];
  notionNoteLinks: Row[];
  granolaMeetings: Row[];
  eventPhotos: { contactId: string; eventId: string; source: string; by: string; createdAt: Date | null; dataUrl: string }[];
  eventAssignments: Row[];
  importRuns: Row[];
  appSettings: Row[];
  /** Réglages pipeline : écrasés seulement si l'export en contient (`pipelineFromExport`). */
  pipelineSetting: Row;
  pipelineFromExport: boolean;
  aiSummaries: Row[];
  deals: Row[];
  dealHistory: Row[];
  warnings: string[];
  /** Lignes de l'export ignorées car orphelines (référence inexistante), par collection. */
  skipped: Record<string, number>;
}

export function parseExport(data: unknown): SbExport {
  const r = ExportSchema.safeParse(data);
  if (!r.success) throw new Error("Export invalide : " + r.error.issues.slice(0, 5).map((i) => `${i.path.join(".")}: ${i.message}`).join(" ; "));
  return r.data;
}

export type SampleSpec = { accounts: number; contacts: number };

/**
 * Échantillon (test d'import) : garde N comptes non supprimés ayant au moins M contacts, répartis entre les
 * propriétaires (N/2 de Boris, N/2 de Paul, dans l'ordre de l'export), M contacts par compte (ceux qui ont le plus d'interactions, puis un email), et tout ce qui s'y rattache
 * (interactions dont tous les participants sont gardés, inscriptions, listes d'appel, liens Notion, synthèses IA).
 * Les listes de valeurs, évènements, utilisateurs et réglages sont importés en entier. Les réunions Granola et
 * l'historique d'imports sont laissés de côté.
 */
export function sampleOf(P: Prepared, spec: SampleSpec): Prepared {
  const n = Math.max(1, spec.accounts), m = Math.max(1, spec.contacts);
  const ixPerContact = new Map<string, number>();
  for (const r of P.participants) ixPerContact.set(r.contact_id as string, (ixPerContact.get(r.contact_id as string) ?? 0) + 1);
  const byAccount = new Map<string, Row[]>();
  for (const c of P.contacts) { const a = c.account_id as string; (byAccount.get(a) ?? byAccount.set(a, []).get(a)!).push(c); }
  // Répartition entre propriétaires (BL, PM…) : n / nombre d'owners comptes chacun, dans l'ordre de l'export ;
  // si un owner n'en a pas assez, le reste est pris chez les autres.
  const owners = P.users.map((u) => u.code as string);
  const eligible = P.accounts.filter((a) => (byAccount.get(a.id as string) ?? []).length >= m);
  const picked: Row[] = []; const taken = new Set<string>();
  const quota = Math.ceil(n / Math.max(1, owners.length));
  for (const o of owners) for (const a of eligible) { if (picked.length >= n) break; if (a.owner_code === o && !taken.has(a.id as string) && picked.filter((x) => x.owner_code === o).length < quota) { picked.push(a); taken.add(a.id as string); } }
  for (const a of eligible) { if (picked.length >= n) break; if (!taken.has(a.id as string)) { picked.push(a); taken.add(a.id as string); } }
  const accounts: Row[] = P.accounts.filter((a) => taken.has(a.id as string)); const contacts: Row[] = [];
  for (const a of accounts) {
    const list = byAccount.get(a.id as string) ?? [];
    contacts.push(...[...list].sort((x, y) => (ixPerContact.get(y.id as string) ?? 0) - (ixPerContact.get(x.id as string) ?? 0) || (y.email ? 1 : 0) - (x.email ? 1 : 0)).slice(0, m));
  }
  const accIds = new Set(accounts.map((a) => a.id as string)), ctIds = new Set(contacts.map((c) => c.id as string));
  const ixOk = new Set<string>();
  const parts = new Map<string, Row[]>();
  for (const r of P.participants) (parts.get(r.interaction_id as string) ?? parts.set(r.interaction_id as string, []).get(r.interaction_id as string)!).push(r);
  for (const ix of P.interactions) { const ps = parts.get(ix.id as string) ?? []; if (accIds.has(ix.account_id as string) && ps.length && ps.every((p) => ctIds.has(p.contact_id as string))) ixOk.add(ix.id as string); }
  return {
    ...P, accounts, contacts,
    accountTracking: P.accountTracking.filter((r) => accIds.has(r.account_id as string)),
    managerUpdates: P.managerUpdates.filter((u) => ctIds.has(u.id) && ctIds.has(u.managerId)),
    contactEvents: P.contactEvents.filter((r) => ctIds.has(r.contact_id as string)),
    callListEntries: P.callListEntries.filter((r) => ctIds.has(r.contact_id as string)),
    interactions: P.interactions.filter((r) => ixOk.has(r.id as string)),
    participants: P.participants.filter((r) => ixOk.has(r.interaction_id as string)),
    notionNoteLinks: P.notionNoteLinks.filter((r) => accIds.has(r.account_id as string)).map((r) => ({ ...r, contact_ids: (r.contact_ids as string[]).filter((c) => ctIds.has(c)) })),
    granolaMeetings: [], eventPhotos: [], eventAssignments: P.eventAssignments.map((r) => ({ ...r, contact_ids: (r.contact_ids as string[]).filter((c) => ctIds.has(c)) })),
    importRuns: [],
    pipelineSetting: P.pipelineSetting, pipelineFromExport: P.pipelineFromExport,
    deals: P.deals.filter((r) => !r.account_id || accIds.has(r.account_id as string)).map((r) => ({ ...r, contact_ids: (r.contact_ids as string[]).filter((c) => ctIds.has(c)) })),
    dealHistory: P.dealHistory.filter((r) => P.deals.some((d) => d.id === r.deal_id && (!d.account_id || accIds.has(d.account_id as string)))),
    aiSummaries: P.aiSummaries.filter((r) => (r.entity === "account" ? accIds : ctIds).has(r.entity_id as string)),
    warnings: [...P.warnings.filter((w) => !/^(Contact|Interaction|Lien Notion|eventDoc) /.test(w)), `Échantillon : ${accounts.length} compte(s) (${owners.map((o) => `${o} ${accounts.filter((a) => a.owner_code === o).length}`).join(", ")}) × ${m} contact(s) = ${contacts.length} contacts, ${ixOk.size} interactions`],
    skipped: { ...P.skipped, contacts: 0, interactions: 0, notionLinks: 0, granolaMeetings: 0, eventDocs: 0 },
  };
}

export function prepare(ex: SbExport, opts: { userEmails?: Record<string, string> } = {}): Prepared {
  const warnings: string[] = [];
  const skipped: Record<string, number> = { accounts: 0, contacts: 0, interactions: 0, notionLinks: 0, granolaMeetings: 0, eventDocs: 0, events: 0 };
  const skip = (k: string, msg: string) => { skipped[k]++; warnings.push(msg); };
  const alias: AliasMap = ex.settings.alias ?? {};
  const A = (kind: string, v: string) => resolveAlias(alias, kind, v);

  // --- utilisateurs
  const users: Row[] = ex.users.map((u) => ({ id: `user_${u.code.toLowerCase()}`, code: u.code, name: u.name, email: opts.userEmails?.[u.code] ?? null, updated_at: new Date() }));

  // --- listes de valeurs (hors ev → table events)
  const valueLists: Row[] = [];
  for (const kind of ["ct", "acc", "jc", "ap"] as const) {
    (ex.settings[kind] ?? []).forEach((it, i) => valueLists.push({ id: `vl_${kind}_${norm(it.id).replace(/[^a-z0-9]+/g, "-")}`, kind, value: it.id, label: str(it.l), color: str(it.c), is_system: toBool(it.sys), sort: i }));
  }
  const valueAliases: Row[] = [];
  for (const [kind, map] of Object.entries(alias)) for (const [oldV, newV] of Object.entries(map)) valueAliases.push({ id: `va_${kind}_${norm(oldV).replace(/[^a-z0-9]+/g, "-")}`, kind, old_value: oldV, new_value: newV });

  // --- évènements : settings.ev (= export.events) + valeurs evl non listées, moins les alias
  const evItems = new Map<string, Any>();
  ex.settings.ev.forEach((e) => evItems.set(e.id, e));
  for (const c of ex.contacts) for (const e of strArr(c.evl)) if (!evItems.has(e) && A("ev", e) === e) { evItems.set(e, { id: e }); warnings.push(`Évènement « ${e} » présent sur des contacts mais absent des réglages : créé`); }
  const events: Row[] = [...evItems.values()].filter((e) => A("ev", str(e.id)) === str(e.id)).map((e, i) => ({
    id: str(e.id), label: str(e.l) || str(e.id), legacy_key: evKey(str(e.id)),
    date_from: isoDateOrNull(e.d), date_to: isoDateOrNull(e.f), color: str(e.c), sort: i,
    extra: json(Object.fromEntries(Object.entries(e).filter(([k]) => !["id", "l", "d", "f", "c"].includes(k)))), updated_at: new Date(),
  }));
  const eventByKey = new Map<string, string>();
  for (const e of events) eventByKey.set(e.legacy_key as string, e.id as string);
  // clés hachées des anciens noms (alias) → évènement cible
  for (const [oldV, newV] of Object.entries(alias.ev ?? {})) { const target = A("ev", oldV); if (target && eventByKey.has(evKey(target))) eventByKey.set(evKey(oldV), target); else if (!newV) eventByKey.set(evKey(oldV), ""); }
  const evIdSet = new Set(events.map((e) => e.id as string));

  // --- comptes
  const accounts: Row[] = []; const accountTracking: Row[] = []; const aiSummaries: Row[] = [];
  const pushSummary = (entity: string, entityId: string, kind: string, v: unknown) => {
    const o = obj(v); if (!o) return;
    const at = msToDate(o.t ?? o.at) ?? new Date();
    aiSummaries.push({ id: `ais_${entity}_${entityId}_${kind}`, entity, entity_id: entityId, kind, content: json({ sections: arr(o.sec), meta: Object.fromEntries(Object.entries(o).filter(([k]) => k !== "sec")) }), generated_by: str(o.by), generated_at: at });
  };
  for (const a of ex.accounts as Any[]) {
    if (toBool(a.del)) continue;
    const extra = extraOf(a, ACCOUNT_KEYS);
    const fieldReps = toIntOrNull(a.sa); if (fieldReps == null && str(a.sa)) extra.sa = a.sa;
    const employees = toIntOrNull(a.em); if (employees == null && str(a.em)) extra.em = a.em;
    if (a.cu) extra.cu = a.cu;
    const np = arr(a.np).map((p) => { const o = obj(p); return o ? { title: str(o.t), url: str(o.u) } : { title: "", url: str(p) }; }).filter((p) => p.url);
    const created = msToDate(a.ts);
    accounts.push({
      id: str(a.id), name: str(a.n), region: str(a.r), country: str(a.co), owner_code: str(a.o),
      is_target: toBool(a.t), is_qualified: toBool(a.d), employees, field_reps: fieldReps, segment: str(a.rx),
      status: A("acc", str(a.st)) || "0. Unknown", industry: str(a.ind), crm_in_place: str(a.crm), nba_tool: str(a.nba), rfp_tool: str(a.rfp),
      voice_reporting: str(a.vr), marketing_tool: str(a.mk), is_stub: toBool(a.stub), notes: str(a.nt),
      notion_pages: json(np), notion_none: toBool(a.npNone), notion_notes_cache: a.ntc ? json(a.ntc) : null,
      suggestions: a.sug ? json(a.sug) : null, suggestions_dismissed: strArr(a.sugx), import_id: a.imp ? str(a.imp) : null,
      extra: json(extra), created_at: created ?? new Date(), updated_at: new Date(), deleted_at: null,
    });
    pushSummary("account", str(a.id), "summary", a.ais); pushSummary("account", str(a.id), "event_brief", a.aie);
    // suivi par évènement : plusieurs clés (nom actuel + anciens noms) peuvent viser le même évènement → fusion
    const tracking = new Map<string, Any>();
    for (const [k, v] of Object.entries(obj(a.evs) ?? {})) {
      const o = obj(v); if (!o) continue;
      const ev = eventByKey.get(k);
      if (!ev) { if (ev !== "") warnings.push(`Compte ${a.id} : suivi d'évènement avec clé inconnue ${k}`); extra.evs_unmapped = { ...(obj(extra.evs_unmapped) ?? {}), [k]: v }; continue; }
      const prev = tracking.get(ev) ?? {};
      tracking.set(ev, (o.v ?? 0) >= (prev.v ?? 0) ? { ...prev, ...o } : { ...o, ...prev });
    }
    for (const [ev, o] of tracking) accountTracking.push({ account_id: str(a.id), event_id: ev, who: str(o.who), added_manually: toBool(o.add), data: json(o), updated_at: new Date() });
  }
  const accountIds = new Set(accounts.map((r) => r.id as string));

  // --- contacts
  const contacts: Row[] = []; const managerUpdates: { id: string; managerId: string }[] = []; const contactEvents: Row[] = []; const callListEntries: Row[] = [];
  const accountNameById = new Map(accounts.map((r) => [r.id as string, r.name as string]));
  for (const c of ex.contacts as Any[]) {
    if (toBool(c.del)) continue;
    if (!accountIds.has(str(c.a))) { skip("contacts", `Contact ${c.id} ignoré : compte ${c.a} inconnu`); continue; }
    const extra = extraOf(c, CONTACT_KEYS);
    if (str(c.ev)) extra.ev = c.ev;
    const created = msToDate(c.ts);
    const fn = str(c.fn), ln = str(c.ln);
    contacts.push({
      id: str(c.id), account_id: str(c.a), first_name: fn, last_name: ln, title: str(c.ti), email: str(c.em), phone: str(c.te), phone2: str(c.t2),
      bad_phones: strArr(c.tbad), bad_emails: strArr(c.ebad), linkedin_url: str(c.li), status: A("ct", str(c.st)) || "Pas adressé",
      approach_channel: A("ap", str(c.ap)), approached_by: str(c.q), job_category: A("jc", str(c.jc)), is_key_people: toBool(c.kp),
      campaign: str(c.cp), country: str(c.lo), city: str(c.ci), city_country: str(c.cico), manager_id: null, notes: str(c.nt),
      gmail_meta: c.gml ? json(c.gml) : null, enrich_meta: c.fe ? json(c.fe) : null,
      import_meta: c.imp || c.ts ? json({ importId: c.imp ?? null, importedAt: c.ts ?? null }) : null,
      search_text: norm([fn, ln, c.em, c.ti, accountNameById.get(str(c.a)), c.ci].filter(Boolean).join(" ")),
      extra: json(extra), created_at: created ?? new Date(), updated_at: new Date(), deleted_at: null,
    });
    if (str(c.mgr)) managerUpdates.push({ id: str(c.id), managerId: str(c.mgr) });
    pushSummary("contact", str(c.id), "summary", c.ais);
    // évènements : inscriptions (evl) + rencontres (evm) + suivi (evf)
    const evm = obj(c.evm) ?? {}, evf = obj(c.evf) ?? {};
    const perEvent = new Map<string, { met?: unknown; followup?: unknown }>();
    for (const e of strArr(c.evl)) { const t = A("ev", e); if (t && evIdSet.has(t)) perEvent.set(t, perEvent.get(t) ?? {}); }
    for (const [k, v] of Object.entries(evm)) { const ev = eventByKey.get(k); if (!ev) { if (ev !== "") extra.evm_unmapped = { ...(obj(extra.evm_unmapped) ?? {}), [k]: v }; continue; } if (v) perEvent.set(ev, { ...(perEvent.get(ev) ?? {}), met: v }); }
    for (const [k, v] of Object.entries(evf)) { const ev = eventByKey.get(k); if (!ev) { if (ev !== "") extra.evf_unmapped = { ...(obj(extra.evf_unmapped) ?? {}), [k]: v }; continue; } if (v) perEvent.set(ev, { ...(perEvent.get(ev) ?? {}), followup: v }); }
    for (const [eventId, d] of perEvent) contactEvents.push({ contact_id: str(c.id), event_id: eventId, met: d.met ? json(d.met) : null, followup: d.followup ? json(d.followup) : null, updated_at: new Date() });
    // liste de cold call par utilisateur (null = retiré)
    for (const [who, f] of Object.entries(obj(c.cl) ?? {})) {
      const o = obj(f); if (!o) continue;
      callListEntries.push({ id: `cl_${who}_${c.id}`, contact_id: str(c.id), owner_code: who, callback_date: isoDateOrNull(o.d), note: str(o.t), added_at: msToDate(o.ts) ?? new Date(), updated_at: new Date() });
    }
  }
  const contactIds = new Set(contacts.map((r) => r.id as string));
  const accountOfContact = new Map(contacts.map((r) => [r.id as string, r.account_id as string]));
  const validManagers = managerUpdates.filter((m) => contactIds.has(m.managerId));

  // --- interactions + participants
  const interactions: Row[] = []; const participants: Row[] = [];
  for (const x of ex.interactions as Any[]) {
    if (toBool(x.del)) continue;
    const primary = str(x.c);
    if (!contactIds.has(primary)) { skip("interactions", `Interaction ${x.id} ignorée : contact ${primary} inconnu`); continue; }
    const extra = extraOf(x, INTERACTION_KEYS);
    for (const k of ["eu", "cu", "rdv2"]) if (x[k] != null) extra[k] = x[k];
    const rdv2 = obj(x.rdv2);
    const accountId = accountIds.has(str(x.accountId)) ? str(x.accountId) : accountOfContact.get(primary)!;
    const dt = coerceIsoDate(x.dt);
    if (dt.fixed) { extra.dt_raw = x.dt; warnings.push(`Interaction ${x.id} : date « ${x.dt} » inexistante, ramenée au ${dt.date}`); }
    else if (!dt.date) { extra.dt_raw = x.dt; warnings.push(`Interaction ${x.id} : date « ${x.dt} » inexploitable, remplacée par 1970-01-01`); }
    interactions.push({
      id: str(x.id), account_id: accountId, date: dt.date ?? "1970-01-01", type: str(x.ty), text: str(x.tx), notion_url: str(x.nu),
      author_code: str(x.by), call_outcome: str(x.oc) || null, second_meeting_date: rdv2 ? isoDateOrNull(rdv2.dt) : null,
      approved: toBool(x.ap), source: str(x.src) || "manual", granola_id: str(x.gid) || null, edited_at: msToDate(x.ed),
      extra: json(extra), created_at: msToDate(x.ts) ?? new Date(), updated_at: new Date(), deleted_at: null,
    });
    const seen = new Set<string>([primary]);
    participants.push({ interaction_id: str(x.id), contact_id: primary, is_primary: true });
    for (const cid of strArr(x.cc)) { if (seen.has(cid) || !contactIds.has(cid)) continue; seen.add(cid); participants.push({ interaction_id: str(x.id), contact_id: cid, is_primary: false }); }
  }

  // --- liens de notes Notion
  for (const l of ex.notionLinks) if (!accountIds.has(l.accountId)) skip("notionLinks", `Lien Notion ${l.pageKey} ignoré : compte ${l.accountId} inconnu`);
  const notionNoteLinks: Row[] = ex.notionLinks.filter((l) => accountIds.has(l.accountId)).map((l) => ({ id: `nnl_${l.accountId}_${l.pageKey}`, account_id: l.accountId, page_key: l.pageKey, contact_ids: l.contactIds.filter((c) => contactIds.has(c)), updated_at: new Date() }));

  // --- réunions Granola
  const granolaMeetings: Row[] = (ex.granolaMeetings as Any[]).map((g) => ({
    id: str(g.id), status: str(g.st) === "skip" ? "skipped" : str(g.st) || "pending", account_id: accountIds.has(str(g.aid)) ? str(g.aid) : null,
    contact_ids: strArr(g.cids).filter((c) => contactIds.has(c)), candidate_account_ids: strArr(g.cand), title: str(g.t), date: isoDateOrNull(g.dt),
    summary: str(g.sum), external_emails: strArr(g.ext), notion_url: str(g.nu), reason: str(g.why), owner_code: str(g.by),
    fetched_at: msToDate(g.at), processed_at: msToDate(g.done), extra: json(extraOf(g, new Set(["id","st","aid","cids","cand","t","dt","sum","ext","nu","why","by","at","done"]))), updated_at: new Date(),
  }));

  // --- documents d'évènement : photos (img) et répartitions (job)
  const eventPhotos: Prepared["eventPhotos"] = []; const eventAssignments: Row[] = [];
  for (const d of ex.eventDocs as Any[]) {
    const ev = str(d.ev); const eventId = evIdSet.has(ev) ? ev : (A("ev", ev) && evIdSet.has(A("ev", ev)) ? A("ev", ev) : eventByKey.get(ev) ?? "");
    if (!eventId) { skip("eventDocs", `eventDoc ${d.id} ignoré : évènement « ${ev} » inconnu`); continue; }
    if (toBool(d.job)) { for (const code of ex.users.map((u) => u.code)) if (Array.isArray(d[code])) eventAssignments.push({ id: `ea_${eventId}_${code}`.slice(0, 190), event_id: eventId, owner_code: code, contact_ids: strArr(d[code]).filter((c) => contactIds.has(c)), updated_at: new Date() }); continue; }
    const contactId = str(d.id).replace(/^ph-/, ""); // id du doc = id du contact (ou préfixé)
    const cid = contactIds.has(contactId) ? contactId : contactIds.has(str(d.id)) ? str(d.id) : "";
    if (!cid) { skip("eventDocs", `eventDoc ${d.id} ignoré : contact inconnu`); continue; }
    eventPhotos.push({ contactId: cid, eventId, source: str(d.src), by: str(d.by), createdAt: msToDate(d.at), dataUrl: str(d.img) });
  }

  // --- historique d'imports et réglages
  const importRuns: Row[] = (ex.settings.imports as Any[]).map((r) => ({ id: str(r.id), file: str(r.file), by_code: str(r.by), event_id: str(r.ev), event_created: toBool(r.evNew), accounts_added: toIntOrNull(r.nA) ?? 0, contacts_added: toIntOrNull(r.nC) ?? 0, merged: toIntOrNull(r.nM) ?? 0, merge_details: json(r.merged ?? {}), ran_at: msToDate(r.at) ?? new Date() }));
  const appSettings: Row[] = [];
  for (const [k, v] of Object.entries(ex.settings)) if (!["ct", "acc", "jc", "ap", "ev", "alias", "imports", "pipe"].includes(k)) appSettings.push({ key: k, value: json(v), updated_at: new Date() });
  appSettings.push({ key: "constants", value: json(ex.constants), updated_at: new Date() });

  // --- pipeline : deals (section `deals[]`, sinon les données brutes raw.overlay.*.dl des exports antérieurs) + réglages (settings.pipe)
  const { deals, dealHistory } = prepareDeals(ex, new Set(accounts.map((a) => a.id as string)), new Set(contacts.map((c) => c.id as string)), warnings, skipped);
  const pipe = normalizeSettings(ex.settings.pipe ?? null);
  const sheetId = str((ex.constants as { googleSheets?: { pipeline?: unknown } } | null)?.googleSheets?.pipeline);
  const pipelineSetting: Row = { key: "pipeline", value: json({ ...pipe, sheetId: pipe.sheetId || sheetId }), updated_at: new Date() };
  const pipelineFromExport = ex.settings.pipe != null; // sinon : valeurs par défaut, posées seulement si aucun réglage n'existe déjà (objectifs saisis dans l'app conservés)

  return { export: ex, users, valueLists, valueAliases, events, eventByKey, accounts, accountTracking, contacts, managerUpdates: validManagers, contactEvents, callListEntries, interactions, participants, notionNoteLinks, granolaMeetings, eventPhotos, eventAssignments, importRuns, appSettings, pipelineSetting, pipelineFromExport, aiSummaries, deals, dealHistory, warnings, skipped };
}

/** Deals de l'export → lignes `deals` et `deal_history` (40 dernières entrées). Compte inconnu → « à rattacher » ; deal sans nom ignoré. */
export function prepareDeals(ex: SbExport, accIds: Set<string>, ctIds: Set<string>, warnings: string[], skipped: Record<string, number>): { deals: Row[]; dealHistory: Row[] } {
  let src: Any[] = (ex.deals as Any[] | undefined) ?? [];
  if (!src.length) {
    const overlay = ((ex.raw as { overlay?: Record<string, { dl?: unknown }> } | undefined)?.overlay) ?? {};
    for (const o of Object.values(overlay)) { const dl = o?.dl; if (!dl) continue; src = src.concat(Array.isArray(dl) ? dl : Object.values(dl as Record<string, Any>)); }
  }
  const deals: Row[] = []; const dealHistory: Row[] = []; const seen = new Set<string>();
  skipped.deals = 0;
  for (const d of src) {
    const id = str(d.id) || `d-${deals.length}`; const name = str(d.n ?? d.name).trim();
    if (!name) { skipped.deals++; warnings.push(`Deal ${id} sans nom : ignoré`); continue; }
    if (seen.has(id)) continue; seen.add(id);
    const acc = str(d.accountId ?? d.a); if (acc && !accIds.has(acc)) warnings.push(`Deal « ${name} » : compte ${acc} inconnu → à rattacher`);
    const stage = isStage(d.st ?? d.stage) ? str(d.st ?? d.stage) : matchStage(d.st ?? d.stage);
    const at = msToDate(d.at) ?? new Date();
    deals.push({
      id, legacy_id: id, name, account_id: acc && accIds.has(acc) ? acc : null, owner_code: str(d.o ?? d.owner), stage,
      year: parseYear(d.y ?? d.year), quarter: parseQuarter(d.q ?? d.quarter), ps: parseAmount(d.ps as string), arr: parseAmount(d.arr as string), notes: str(d.nt ?? d.notes),
      contact_ids: strArr(d.cts ?? d.contactIds).filter((c) => ctIds.has(c)), created_by: str(d.by ?? d.createdBy), version: 1, created_at: at, updated_at: at, deleted_at: toBool(d.del ?? d.deleted) ? at : null,
    });
    const h = (Array.isArray(d.h) ? d.h : []) as Any[];
    h.slice(-HISTORY_MAX).forEach((e, i) => dealHistory.push({ id: `dh_${id}_${i}`, deal_id: id, at: msToDate(e.t) ?? at, user_code: str(e.by), kind: str(e.k) || "new", from: e.f == null ? "" : String(e.f), to: e.v == null ? "" : String(e.v) }));
  }
  return { deals, dealHistory };
}
