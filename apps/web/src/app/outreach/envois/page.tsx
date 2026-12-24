import { sendsOfDay, manualTasks } from "@/lib/outreach/queries";
import { getMe } from "@/lib/me";
import OutreachKpis from "../OutreachKpis";
import SendsDay from "./SendsDay";

export const dynamic = "force-dynamic";

export default async function EnvoisPage({ searchParams }: { searchParams: Promise<{ qui?: string; jour?: string }> }) {
  const sp = await searchParams; const owner = sp.qui === "BL" || sp.qui === "PM" ? sp.qui : undefined; const me = await getMe();
  const day = sp.jour && /^\d{4}-\d{2}-\d{2}$/.test(sp.jour) ? sp.jour : new Date().toISOString().slice(0, 10);
  const [{ sends, caps, settings }, tasks] = await Promise.all([sendsOfDay(day, owner), manualTasks(owner)]);
  return (
    <>
      <OutreachKpis owner={owner} />
      <SendsDay day={day} sends={sends} caps={caps} settings={settings} tasks={tasks} me={me} />
    </>
  );
}
