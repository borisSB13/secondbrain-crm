"use client";
import { forwardRef, useImperativeHandle, type ReactNode } from "react";
import { useEditor, useEditorState, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import { Placeholder } from "@tiptap/extensions";
import { htmlEscape } from "@sbcrm/core";
import { DictationPreview, dictationPreviewKey } from "./dictationPreview";

export type RichEditorHandle = {
  /** Ajoute un nouveau paragraphe à la fin. */
  insertText: (t: string) => void;
  /** Ajoute du texte à la suite du dernier paragraphe (dictée : les phrases d'une même session se suivent). */
  appendText: (t: string) => void;
  /** Texte provisoire de la dictée affiché en gris à la fin (vide pour l'effacer). */
  setPreview: (t: string) => void;
  focus: () => void;
};

/** HTML « vide » de Tiptap. */
const EMPTY = /^(<p>\s*<\/p>)?$/;

/**
 * Éditeur WYSIWYG des notes de RDV (Tiptap) : titres, gras, italique, listes, cases à cocher, citations, liens.
 * Le contenu est échangé en HTML (voir isHtmlNote / htmlPlain dans @sbcrm/core).
 */
const RichEditor = forwardRef<RichEditorHandle, { value: string; onChange: (html: string) => void; onBlur?: () => void; placeholder?: string; ariaLabel?: string; extra?: ReactNode }>(
  function RichEditor({ value, onChange, onBlur, placeholder, ariaLabel, extra }, ref) {
    const editor = useEditor({
      extensions: [
        StarterKit.configure({ heading: { levels: [2, 3] }, codeBlock: false, link: { openOnClick: false, autolink: true, defaultProtocol: "https" } }),
        TaskList, TaskItem.configure({ nested: true }),
        Placeholder.configure({ placeholder: placeholder ?? "" }),
        DictationPreview,
      ],
      content: value,
      immediatelyRender: false,
      editorProps: { attributes: { class: "editor mdv tiptap", role: "textbox", "aria-multiline": "true", "aria-label": ariaLabel ?? "Contenu de la note" } },
      onUpdate: ({ editor: e }) => { const h = e.getHTML(); onChange(EMPTY.test(h) ? "" : h); },
      onBlur: () => onBlur?.(),
    });
    useImperativeHandle(ref, () => ({
      insertText: (t) => { if (!editor) return; editor.chain().focus("end").insertContent(`<p>${htmlEscape(t)}</p>`).run(); },
      appendText: (t) => {
        if (!editor) return;
        const end = editor.state.doc.content.size; const $end = editor.state.doc.resolve(Math.max(0, end - 1));
        // dernier bloc vide (ou pas de bloc de texte) : on écrit dedans ; sinon on ajoute après le texte existant
        const empty = $end.parent.isTextblock && $end.parent.content.size === 0;
        editor.chain().focus("end").insertContent((empty ? "" : " ") + htmlEscape(t)).run();
      },
      setPreview: (t) => { if (!editor) return; editor.view.dispatch(editor.state.tr.setMeta(dictationPreviewKey, t)); },
      focus: () => editor?.commands.focus(),
    }), [editor]);
    const st = useEditorState({
      editor,
      selector: ({ editor: e }) => ({
        h2: !!e?.isActive("heading", { level: 2 }), h3: !!e?.isActive("heading", { level: 3 }), b: !!e?.isActive("bold"), i: !!e?.isActive("italic"),
        ul: !!e?.isActive("bulletList"), ol: !!e?.isActive("orderedList"), task: !!e?.isActive("taskList"), q: !!e?.isActive("blockquote"),
        undo: !!e?.can().undo(), redo: !!e?.can().redo(),
      }),
    });
    const B = ({ on, title, label, run, cls, disabled }: { on?: boolean; title: string; label: ReactNode; run: () => void; cls?: string; disabled?: boolean }) => (
      <button type="button" title={title} aria-label={title} aria-pressed={on} className={`${cls ?? ""} ${on ? "on" : ""}`} disabled={disabled || !editor} onMouseDown={(e) => e.preventDefault()} onClick={run}>{label}</button>
    );
    const c = () => editor!.chain().focus();
    return (
      <div className="richeditor">
        <div className="toolbar" role="toolbar" aria-label="Mise en forme">
          <B on={st?.h2} title="Titre (H2)" label="H2" run={() => c().toggleHeading({ level: 2 }).run()} />
          <B on={st?.h3} title="Sous-titre (H3)" label="H3" run={() => c().toggleHeading({ level: 3 }).run()} />
          <B on={st?.b} title="Gras" label="B" cls="font-bold" run={() => c().toggleBold().run()} />
          <B on={st?.i} title="Italique" label="I" cls="italic" run={() => c().toggleItalic().run()} />
          <B on={st?.ul} title="Liste" label="• liste" run={() => c().toggleBulletList().run()} />
          <B on={st?.ol} title="Liste numérotée" label="1. liste" run={() => c().toggleOrderedList().run()} />
          <B on={st?.task} title="Tâche" label="☐ tâche" run={() => c().toggleTaskList().run()} />
          <B on={st?.q} title="Citation" label="❝" run={() => c().toggleBlockquote().run()} />
          <B title="Annuler" label="↶" disabled={!st?.undo} run={() => c().undo().run()} />
          <B title="Rétablir" label="↷" disabled={!st?.redo} run={() => c().redo().run()} />
          {extra}
        </div>
        {editor ? <EditorContent editor={editor} /> : <div className="editor mdv tiptap muted">Chargement de l'éditeur…</div>}
      </div>
    );
  },
);
export default RichEditor;
