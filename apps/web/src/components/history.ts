/** Types partagés de l'historique d'un contact (bandeau, notes, fil du compte). */
export type HistoryIx = { id: string; version: number; date: string; type: string; text: string; title: string; body: string; brief: string; notionUrl: string; authorCode: string; callOutcome: string | null; secondMeetingDate: string | null; approved: boolean; source: string; /** note démarrée avec Granola : "await" (résumé attendu) ou "done" (résumé ajouté) */ granola?: "await" | "done" | null; participants: { id: string; name: string; isPrimary: boolean }[] };
export type HistoryNote = { pageKey: string; date: string; title: string; url: string };
export type HistoryMail = { key: string; date: string; dir: string; by: string; n: number };
export type HistoryEvent = { eventId: string; label: string; met: { at?: number; by?: string; nt?: string; oc?: string; ix?: string } | null };
