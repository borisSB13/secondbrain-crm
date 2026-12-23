import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

const key = new PluginKey<string>("dictationPreview");

/**
 * Aperçu en direct de la dictée : le texte provisoire (reconnaissance en cours) s'affiche en gris à la fin de la note,
 * sous forme de décoration ProseMirror, donc sans toucher au contenu (ni brouillon, ni historique d'annulation).
 * À chaque fin de phrase, le texte définitif est inséré pour de bon par `insertText` / `appendText`.
 */
export const DictationPreview = Extension.create({
  name: "dictationPreview",
  addProseMirrorPlugins() {
    return [new Plugin<string>({
      key,
      state: { init: () => "", apply: (tr, prev) => { const m = tr.getMeta(key) as string | undefined; return m !== undefined ? m : prev; } },
      props: {
        decorations(state) {
          const text = key.getState(state);
          if (!text) return DecorationSet.empty;
          const dom = document.createElement("p"); dom.className = "dictating"; dom.setAttribute("aria-live", "polite");
          dom.textContent = text;
          return DecorationSet.create(state.doc, [Decoration.widget(state.doc.content.size, dom, { side: 1, key: "dictation:" + text })]);
        },
      },
    })];
  },
});

export const dictationPreviewKey = key;
