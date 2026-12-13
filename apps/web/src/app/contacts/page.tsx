import { getConfig } from "@/lib/config";
import { getMe } from "@/lib/me";
import ContactsList from "./ContactsList";

export default async function ContactsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [cfg, me, sp] = await Promise.all([getConfig(), getMe(), searchParams]);
  return <ContactsList cfg={{ ct: cfg.ct, jc: cfg.jc, ap: cfg.ap, events: cfg.events, users: cfg.users }} me={me} initial={{ q: typeof sp.q === "string" ? sp.q : "", travel: sp.mode === "deplacement", nouveau: sp.nouveau === "1", compte: typeof sp.compte === "string" ? sp.compte : "" }} />;
}
