import "server-only";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { getDb } from "@/lib/db";
import { telHref } from "@sbcrm/core";

/**
 * Synchro Google Contacts (brief §7.1, artefact viewGsync) : le CRM expose la liste de cold call de chaque
 * personne sur une URL protégée par un jeton ; un script Apps Script dans son compte Google la lit toutes
 * les heures et met à jour le libellé « Prospection » de ses contacts (People API).
 */
export type GsyncSettings = { tokens: Record<string, string>; fetched: Record<string, string>; onRemove: "unlabel" | "delete" | "keep" };
const KEY = "gsync";

export async function gsyncSettings(): Promise<GsyncSettings> {
  const row = await getDb().appSetting.findUnique({ where: { key: KEY } });
  const v = (row?.value as Partial<GsyncSettings> | null) ?? {};
  return { tokens: v.tokens ?? {}, fetched: { ...(v.fetched ?? {}), ...(await gsyncFetched()) }, onRemove: v.onRemove ?? "unlabel" };
}
export async function saveGsyncSettings(s: GsyncSettings): Promise<void> {
  await getDb().appSetting.upsert({ where: { key: KEY }, create: { key: KEY, value: s }, update: { value: s } });
}
/** Date de dernière lecture par le script Apps Script, stockée à part : la route publique ne réécrit jamais les jetons. */
export async function markGsyncFetched(owner: string): Promise<string> {
  const at = new Date().toISOString();
  await getDb().appSetting.upsert({ where: { key: `${KEY}:fetched:${owner}` }, create: { key: `${KEY}:fetched:${owner}`, value: at }, update: { value: at } });
  return at;
}
export async function gsyncFetched(): Promise<Record<string, string>> {
  const rows = await getDb().appSetting.findMany({ where: { key: { startsWith: `${KEY}:fetched:` } } });
  const out: Record<string, string> = {};
  for (const r of rows) out[r.key.slice(`${KEY}:fetched:`.length)] = String(r.value);
  return out;
}
export const newToken = (): string => randomBytes(24).toString("base64url");
export function tokenMatches(given: string, expected: string | undefined): boolean {
  if (!expected || !given || given.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

export type GsyncRow = [string, string, string, string, string, string, string];
/** Contacts de la liste d'appels d'un owner avec un numéro valide (pas signalé faux) : id, prénom, nom, société, poste, téléphone, email. */
export async function gsyncRows(owner: string): Promise<GsyncRow[]> {
  const L = await getDb().callListEntry.findMany({ where: { ownerCode: owner, contact: { deletedAt: null } }, include: { contact: { include: { account: { select: { name: true } } } } } });
  const rows: GsyncRow[] = [];
  for (const e of L) {
    const c = e.contact; const tel = [c.phone, c.phone2].find((t) => t && !c.badPhones.includes(t) && telHref(t)) ?? "";
    if (!tel) continue;
    rows.push([c.id, c.firstName, c.lastName, c.account.name, c.title, tel, c.badEmails.includes(c.email) ? "" : c.email]);
  }
  return rows.sort((a, b) => `${a[1]} ${a[2]}`.localeCompare(`${b[1]} ${b[2]}`, "fr"));
}

/** Script Apps Script à coller dans le compte Google de la personne (People API, libellé « Prospection »). */
export function gsyncScript(url: string, who: string, onRemove: string): string {
  return `/**
 * SecondBrain CRM → Google Contacts (${who})
 * Lit la liste de cold call de ${who} dans le CRM toutes les heures et la synchronise dans le libellé « Prospection ».
 * - Un contact déjà présent dans Google Contacts (même téléphone ou même email) n'est pas recréé :
 *   il est simplement ajouté au libellé, et ses informations ne sont pas modifiées.
 * - Le libellé « Prospection » est réutilisé s'il existe déjà, sinon il est créé.
 * - Le poste et la société sont ajoutés au nom de famille : « Jean Martin (DSI - Ipsen) ».
 * Installation : Services (+) → « People API », puis exécuter setup() une fois et autoriser.
 */
const CRM_URL = '${url}';
const LABEL = 'Prospection';
const ON_REMOVE = '${onRemove}';   // 'unlabel' = retirer du libellé · 'delete' = supprimer (seulement les contacts créés par le script) · 'keep' = ne rien faire
const MAX_OPS = 120;               // écritures max par passage (le reste au passage suivant)

function setup() {
  ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === 'sync') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('sync').timeBased().everyHours(1).create();
  sync();
}

function sync() {
  const lock = LockService.getUserLock();
  if (!lock.tryLock(2000)) return;
  try {
    const res = UrlFetchApp.fetch(CRM_URL, { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) throw new Error('CRM : HTTP ' + res.getResponseCode());
    const rows = JSON.parse(res.getContentText()).rows.filter(r => r[0] && r[5]);
    const props = PropertiesService.getUserProperties();
    const all = props.getProperties(), state = {};
    Object.keys(all).forEach(k => { if (k.indexOf('c_') === 0) { const p = all[k].split('|'); state[k.slice(2)] = { rn: p[0], h: p[1], out: p[2] === '1', ext: p[3] === '1' }; } });
    const save = id => { const s = state[id]; if (s) props.setProperty('c_' + id, [s.rn, s.h, s.out ? '1' : '', s.ext ? '1' : ''].join('|')); else props.deleteProperty('c_' + id); };
    const group = getGroup_();
    const index = loadIndex_();           // contacts Google existants, par téléphone et par email
    const inList = {}; rows.forEach(r => inList[r[0]] = true);
    const toAdd = [];
    let ops = 0;
    for (const r of rows) {
      if (ops >= MAX_OPS) break;
      const [id, fn, ln, co, ti, tel, em] = r;
      const h = hash_(['v2', fn, ln, co, ti, tel, em].join('|'));
      const extra = [ti, co].filter(x => x && String(x).trim()).join(' - ');
      const family = extra ? (ln ? ln + ' (' + extra + ')' : '(' + extra + ')') : ln;
      let st = state[id];
      if (st && st.rn && (st.h === h || st.ext)) {
        if (st.out) { toAdd.push(st.rn); st.out = false; save(id); }
        continue;
      }
      try {
        if (!st || !st.rn) {
          const hit = index.byTel[telKey_(tel)] || (em && index.byEmail[em.toLowerCase()]);
          if (hit) {
            state[id] = { rn: hit, h: h, out: false, ext: true };
            if (!index.inGroup[hit]) toAdd.push(hit);
            save(id); continue;
          }
        }
        const body = {
          names: [{ givenName: fn, familyName: family }],
          phoneNumbers: [{ value: tel, type: 'mobile' }],
          organizations: [{ name: co, title: ti }],
          emailAddresses: em ? [{ value: em, type: 'work' }] : []
        };
        if (st && st.rn) {
          const p = People.People.get(st.rn, { personFields: 'metadata' });
          body.etag = p.etag;
          People.People.updateContact(body, st.rn, { updatePersonFields: 'names,phoneNumbers,organizations,emailAddresses' });
          if (st.out) toAdd.push(st.rn);
          state[id] = { rn: st.rn, h: h, out: false, ext: false };
        } else {
          body.memberships = [{ contactGroupMembership: { contactGroupResourceName: group } }];
          body.clientData = [{ key: 'sbcrm_id', value: id }];
          const p = People.People.createContact(body);
          state[id] = { rn: p.resourceName, h: h, out: false, ext: false };
          index.byTel[telKey_(tel)] = p.resourceName; if (em) index.byEmail[em.toLowerCase()] = p.resourceName;
        }
        save(id);
      } catch (e) {
        if (st && st.rn && /not.?found|404/i.test(String(e))) { delete state[id]; save(id); }
        else console.warn(id, e);
      }
      ops++;
      Utilities.sleep(300);
    }
    for (let i = 0; i < toAdd.length; i += 500) People.ContactGroups.Members.modify({ resourceNamesToAdd: toAdd.slice(i, i + 500) }, group);
    if (ON_REMOVE !== 'keep') {
      const gone = Object.keys(state).filter(id => !inList[id] && !state[id].out && state[id].rn);
      const toRemove = [];
      gone.forEach(id => {
        const s = state[id];
        if (ON_REMOVE === 'delete' && !s.ext) { try { People.People.deleteContact(s.rn); } catch (e) {} delete state[id]; save(id); Utilities.sleep(250); }
        else { toRemove.push(s.rn); s.out = true; save(id); }   // un contact qui existait avant n'est jamais supprimé, seulement retiré du libellé
      });
      for (let i = 0; i < toRemove.length; i += 500) People.ContactGroups.Members.modify({ resourceNamesToRemove: toRemove.slice(i, i + 500) }, group);
    }
  } finally {
    lock.releaseLock();
  }
}

function getGroup_() {
  const res = People.ContactGroups.list({ pageSize: 1000 });
  const g = (res.contactGroups || []).find(x => x.groupType === 'USER_CONTACT_GROUP' && String(x.name || '').trim().toLowerCase() === LABEL.toLowerCase());
  if (g) return g.resourceName;
  return People.ContactGroups.create({ contactGroup: { name: LABEL } }).resourceName;
}

function loadIndex_() {
  const idx = { byTel: {}, byEmail: {}, inGroup: {} };
  const group = getGroup_();
  let pageToken;
  do {
    const res = People.People.Connections.list('people/me', { personFields: 'phoneNumbers,emailAddresses,memberships', pageSize: 1000, pageToken: pageToken });
    (res.connections || []).forEach(p => {
      (p.phoneNumbers || []).forEach(n => { const k = telKey_(n.canonicalForm || n.value); if (k) idx.byTel[k] = p.resourceName; });
      (p.emailAddresses || []).forEach(e => { if (e.value) idx.byEmail[e.value.toLowerCase()] = p.resourceName; });
      (p.memberships || []).forEach(m => { if (m.contactGroupMembership && m.contactGroupMembership.contactGroupResourceName === group) idx.inGroup[p.resourceName] = true; });
    });
    pageToken = res.nextPageToken;
  } while (pageToken);
  return idx;
}

// Compare les numéros sur leurs 9 derniers chiffres (ignore +33 / 0 / espaces)
function telKey_(t) {
  const d = String(t || '').replace(/\\D/g, '');
  return d.length >= 8 ? d.slice(-9) : '';
}

function hash_(s) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, s, Utilities.Charset.UTF_8)).slice(0, 12);
}
`;
}

export const GSYNC_MANIFEST = `{
  "timeZone": "Europe/Paris",
  "dependencies": {
    "enabledAdvancedServices": [{ "userSymbol": "People", "version": "v1", "serviceId": "peopleapi" }]
  },
  "exceptionLogging": "STACKDRIVER",
  "runtimeVersion": "V8",
  "oauthScopes": ["https://www.googleapis.com/auth/contacts", "https://www.googleapis.com/auth/script.external_request"]
}`;
