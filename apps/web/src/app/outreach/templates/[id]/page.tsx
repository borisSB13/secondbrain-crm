import { notFound } from "next/navigation";
import { templateDetail } from "@/lib/outreach/queries";
import TemplateEditor from "./TemplateEditor";

export const dynamic = "force-dynamic";

export default async function TemplatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (id === "nouveau") return <TemplateEditor template={{ id: "", name: "Nouveau template", purpose: "", targets: "", note: "", anchor: null, rules: { reply: { task: "voice" }, ooo: { on: true, days: 7 }, bounce: "linkedin" }, steps: [{ type: "invite", day: 0, when: "always", versions: [{ name: "", subject: "", body: "" }] }] }} />;
  const t = await templateDetail(id); if (!t) notFound();
  return <TemplateEditor template={t} />;
}
