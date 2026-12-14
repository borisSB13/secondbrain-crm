import { NextResponse } from "next/server";

/** Quitte la version light : retire le cookie sb_light et ouvre le CRM complet (redirection relative : l'hôte vu par Node n'est pas fiable derrière le reverse proxy). */
export function GET() {
  const res = new NextResponse(null, { status: 307, headers: { Location: "/comptes" } });
  res.cookies.set("sb_light", "", { path: "/", maxAge: 0 });
  return res;
}
