import { headers } from "next/headers";
import { getDb } from "@/lib/db";
import { getMe } from "@/lib/me";
import { gsyncSettings, gsyncRows, gsyncScript, GSYNC_MANIFEST } from "@/lib/admin/gsync";
import { ownerName } from "@/lib/format";
import GsyncPanel from "./GsyncPanel";

export const dynamic = "force-dynamic";

/** Admin › Google Contacts : listes de cold call → libellé « Prospection » via un script Apps Script par personne. */
export default async function GsyncPage() {
  const me = await getMe(); const s = await gsyncSettings();
  const users = await getDb().user.findMany({ orderBy: { code: "asc" }, select: { code: true, name: true } });
  const h = await headers(); const base = (process.env.APP_BASE_URL ?? "").trim() || `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const perUser = await Promise.all(users.map(async (u) => {
    const n = (await gsyncRows(u.code)).length; const token = s.tokens[u.code] ?? "";
    const url = token ? `${base}/api/gsync/${u.code}?key=${token}` : "";
    return { code: u.code, name: u.name || ownerName(u.code), n, fetched: s.fetched[u.code] ?? "", hasToken: !!token, url, script: token ? gsyncScript(url, u.name || ownerName(u.code), s.onRemove) : "" };
  }));
  return <GsyncPanel me={me} users={perUser} onRemove={s.onRemove} manifest={GSYNC_MANIFEST} />;
}
