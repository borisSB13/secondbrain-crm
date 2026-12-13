import { NextResponse } from "next/server";
import { apiUser, unauthorized } from "@/lib/me";
import { getConfig } from "@/lib/config";
import { aiEnabled } from "@/lib/ai";
import { classifyTitles, classifyCountries } from "@/lib/ai/classify";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Import, après la vérification : catégorie de poste par intitulé et région par pays (IA, usages `import_categories` / `import_regions`). */
export async function POST(req: Request) {
  if (!(await apiUser())) return unauthorized();
  const body = (await req.json()) as { titles?: string[]; countries?: string[] };
  const titles = Array.isArray(body.titles) ? body.titles.slice(0, 5000).map(String) : [];
  const countries = Array.isArray(body.countries) ? body.countries.slice(0, 5000).map(String) : [];
  const cfg = await getConfig();
  const [categories, regions] = await Promise.all([classifyTitles(titles, cfg.jc.map((j) => ({ value: j.value, label: j.label }))), classifyCountries(countries)]);
  return NextResponse.json({ ok: true, enabled: aiEnabled(), categories, regions });
}
