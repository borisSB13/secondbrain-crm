"use client";
import DOMPurify from "dompurify";
import { isHtmlNote } from "@sbcrm/core";
import Markdown from "./Markdown";

/**
 * Corps d'une note : HTML de l'éditeur WYSIWYG (assaini) ou Markdown des anciennes notes.
 * onTask permet de cocher les cases directement en lecture (n = rang de la case dans le document).
 */
export default function NoteBody({ src, onTask, className }: { src: string; onTask?: (n: number, done: boolean) => void; className?: string }) {
  if (!isHtmlNote(src)) return <Markdown src={src} onTask={onTask} className={className} />;
  const clean = typeof window === "undefined" ? "" : DOMPurify.sanitize(src, { ADD_ATTR: ["target"], FORBID_TAGS: ["style", "script", "iframe", "form"] });
  const html = onTask ? clean : clean.replace(/<input\b/gi, "<input disabled");
  const onClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement;
    if (!onTask || t.tagName !== "INPUT") return;
    const boxes = Array.from(e.currentTarget.querySelectorAll('li[data-type="taskItem"] input[type="checkbox"]'));
    const n = boxes.indexOf(t);
    if (n >= 0) onTask(n, (t as HTMLInputElement).checked);
  };
  return <div className={`mdv notehtml ${className ?? ""}`} dangerouslySetInnerHTML={{ __html: html }} onClick={onClick} />;
}
