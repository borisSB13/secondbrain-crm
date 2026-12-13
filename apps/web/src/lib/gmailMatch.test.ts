import { describe, expect, it } from "vitest";
import { addresses, cleanSubject, matchThreads, parisDay } from "./gmailMatch";

const m = (p: Partial<{ id: string; date: number; from: string; to: string; cc: string; subject: string; labels: string[] }>) => ({ id: "m", date: 0, from: "", to: "", cc: "", subject: "", labels: [], ...p });

describe("gmailMatch", () => {
  it("extrait les adresses des en-têtes (nom affiché, majuscules, doublons)", () => {
    expect(addresses('"Paul M." <Paul@Client.com>, x@y.io, paul@client.com')).toEqual(["paul@client.com", "x@y.io"]);
  });
  it("date du jour de Paris et sujet nettoyé", () => {
    expect(parisDay(Date.UTC(2026, 11, 13, 22, 50))).toBe("2026-12-13");  // 23h50 à Paris
    expect(parisDay(Date.UTC(2026, 11, 13, 23, 30))).toBe("2026-12-14");  // 00h30 à Paris le lendemain
    expect(cleanSubject("Re: RE: Fwd: Proposition")).toBe("Proposition");
  });
  it("agrège par contact et par fil : nb de messages, dernier sens, sujet du premier message", () => {
    const contacts = new Map([["paul@client.com", "c1"], ["anne@client.com", "c2"]]);
    const threads = [{ id: "t1", messages: [
      m({ id: "a", date: Date.UTC(2026, 11, 12, 10), from: "me@sbrain.io", to: "Paul <paul@client.com>", subject: "Proposition" }),
      m({ id: "b", date: Date.UTC(2026, 11, 13, 21, 50), from: "paul@client.com", to: "me@sbrain.io", cc: "anne@client.com", subject: "Re: Proposition" }),
      m({ id: "c", date: Date.UTC(2026, 11, 14), from: "me@sbrain.io", to: "paul@client.com", subject: "Re: Proposition", labels: ["DRAFT"] }),
    ] }, { id: "t2", messages: [m({ id: "d", date: 1, from: "spam@x.io", to: "me@sbrain.io", labels: ["SPAM"] })] }];
    const r = matchThreads(threads, "Me@sbrain.io", contacts, "BL");
    expect(r.get("c1")).toEqual({ t1: { by: "BL", dir: "in", dt: "2026-12-13", n: 2, s: "Proposition" } });
    expect(r.get("c2")).toEqual({ t1: { by: "BL", dir: "in", dt: "2026-12-13", n: 1, s: "Proposition" } });
    expect(r.has("spam")).toBe(false); expect(r.size).toBe(2);
  });
});
