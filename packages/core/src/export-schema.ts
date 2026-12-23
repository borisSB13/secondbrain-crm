import { z } from "zod";

/** Schéma (tolérant) de l'export « sbcrm-export » v2. Les champs inconnus sont conservés. */
const loose = z.record(z.string(), z.unknown());

export const ValueItem = z.object({ id: z.string(), l: z.string().optional(), c: z.string().optional(), sys: z.unknown().optional(), d: z.string().optional(), f: z.string().optional() }).passthrough();

export const ExportSchema = z.object({
  app: z.string(),
  format: z.literal("sbcrm-export"),
  version: z.number().int().min(2), // 2 = format actuel ; une version supérieure (ex. export avec deals[]) est acceptée telle quelle
  exportedAt: z.string(),
  exportedBy: z.string().optional(),
  counts: z.object({
    accounts: z.number(), contacts: z.number(), interactions: z.number(), notionLinks: z.number(),
    granolaMeetings: z.number(), eventDocs: z.number(), events: z.number(),
  }),
  users: z.array(z.object({ code: z.string(), name: z.string() })),
  dictionary: z.record(z.string(), z.record(z.string(), z.string())),
  constants: loose,
  settings: z.object({
    ct: z.array(ValueItem).default([]),
    acc: z.array(ValueItem).default([]),
    jc: z.array(ValueItem).default([]),
    ap: z.array(ValueItem).default([]),
    ev: z.array(ValueItem).default([]),
    alias: z.record(z.string(), z.record(z.string(), z.string())).default({}),
    imports: z.array(loose).default([]),
  }).passthrough(),
  events: z.array(ValueItem),
  accounts: z.array(z.object({ id: z.string(), n: z.string() }).passthrough()),
  contacts: z.array(z.object({ id: z.string(), a: z.string() }).passthrough()),
  interactions: z.array(z.object({ id: z.string(), c: z.string(), dt: z.string(), ty: z.string() }).passthrough()),
  notionLinks: z.array(z.object({ accountId: z.string(), pageKey: z.string(), contactIds: z.array(z.string()).default([]) })),
  granolaMeetings: z.array(z.object({ id: z.string() }).passthrough()),
  eventDocs: z.array(loose),
  deals: z.array(loose).optional(),
  raw: z.unknown().optional(),
});

export type SbExport = z.infer<typeof ExportSchema>;
