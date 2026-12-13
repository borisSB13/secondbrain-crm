"use client";
import { mdParse, type MdInline } from "@sbcrm/core";

function Inl({ inl }: { inl: MdInline[] }) {
  return <>{inl.map((x, i) => x.t === "b" ? <strong key={i}>{x.v}</strong> : x.t === "i" ? <em key={i}>{x.v}</em> : x.t === "code" ? <code key={i}>{x.v}</code> : x.t === "a" ? <a key={i} className="link" href={x.href} target="_blank" rel="noreferrer">{x.v}</a> : <span key={i}>{x.v}</span>)}</>;
}

/** Rendu d'un Markdown de note (sans HTML brut). onTask permet de cocher les cases directement dans l'historique. */
export default function Markdown({ src, onTask, className }: { src: string; onTask?: (n: number, done: boolean) => void; className?: string }) {
  const blocks = mdParse(src);
  let task = -1;
  return (
    <div className={`mdv ${className ?? ""}`}>
      {blocks.map((b, i) => {
        if (b.t === "h") { const H = (`h${b.level + 1}`) as "h2" | "h3" | "h4"; return <H key={i}><Inl inl={b.inl} /></H>; }
        if (b.t === "p") return <p key={i}><Inl inl={b.inl} /></p>;
        if (b.t === "quote") return <blockquote key={i}><Inl inl={b.inl} /></blockquote>;
        if (b.t === "hr") return <hr key={i} />;
        if (b.t === "ol") return <ol key={i}>{b.items.map((it, k) => <li key={k}><Inl inl={it.inl} /></li>)}</ol>;
        return (
          <ul key={i}>
            {b.items.map((it, k) => {
              if (!it.task) return <li key={k}><Inl inl={it.inl} /></li>;
              const n = ++task;
              return <li key={k} className={`task ${it.done ? "done" : ""}`}><label><input type="checkbox" checked={!!it.done} disabled={!onTask} onChange={(e) => onTask?.(n, e.target.checked)} /> <span><Inl inl={it.inl} /></span></label></li>;
            })}
          </ul>
        );
      })}
    </div>
  );
}
