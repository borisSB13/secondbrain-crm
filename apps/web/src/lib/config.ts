import "server-only";
import { getDb } from "./db";

export type ValueItem = { value: string; label: string; color: string; isSystem: boolean };
export type EventItem = { id: string; label: string; dateFrom: string | null; dateTo: string | null; color: string };
export interface AppConfig {
  users: { code: string; name: string }[];
  ct: ValueItem[]; acc: ValueItem[]; jc: ValueItem[]; ap: ValueItem[];
  events: EventItem[];
  aliases: Record<string, Record<string, string>>;
  constants: Record<string, unknown>;
}

const d = (x: Date | null) => (x ? x.toISOString().slice(0, 10) : null);

/** Listes de valeurs, évènements, alias et constantes : lus à chaque requête (petit volume). */
export async function getConfig(): Promise<AppConfig> {
  const db = getDb();
  const [users, lists, events, aliases, constants] = await Promise.all([
    db.user.findMany({ orderBy: { code: "asc" }, select: { code: true, name: true } }),
    db.valueList.findMany({ orderBy: [{ kind: "asc" }, { sort: "asc" }] }),
    db.event.findMany({ orderBy: [{ dateFrom: "desc" }, { sort: "asc" }] }),
    db.valueAlias.findMany(),
    db.appSetting.findUnique({ where: { key: "constants" } }),
  ]);
  const byKind = (kind: string): ValueItem[] => lists.filter((l) => l.kind === kind).map((l) => ({ value: l.value, label: l.label || l.value, color: l.color, isSystem: l.isSystem }));
  const al: Record<string, Record<string, string>> = {};
  for (const a of aliases) (al[a.kind] ??= {})[a.oldValue] = a.newValue;
  return {
    users, ct: byKind("ct"), acc: byKind("acc"), jc: byKind("jc"), ap: byKind("ap"),
    events: events.map((e) => ({ id: e.id, label: e.label, dateFrom: d(e.dateFrom), dateTo: d(e.dateTo), color: e.color })),
    aliases: al, constants: (constants?.value as Record<string, unknown>) ?? {},
  };
}

export function labelOf(list: ValueItem[], value: string): string {
  return list.find((v) => v.value === value)?.label ?? value;
}
