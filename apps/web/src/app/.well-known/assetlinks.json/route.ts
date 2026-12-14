import { NextResponse } from "next/server";

/**
 * Digital Asset Links pour l'app Android (TWA) : l'APK signé avec l'empreinte SHA-256 listée dans ANDROID_SHA256
 * (variable GitHub → réglage de l'app) ouvre le site en plein écran, sans barre d'adresse. Vide tant que non configuré.
 */
export function GET() {
  const pkg = (process.env.ANDROID_PACKAGE ?? "io.sbrain.crm").trim();
  const prints = (process.env.ANDROID_SHA256 ?? "").split(/[,\s]+/).map((x) => x.trim().toUpperCase()).filter((x) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(x));
  const body = prints.length ? [{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: pkg, sha256_cert_fingerprints: prints } }] : [];
  return NextResponse.json(body, { headers: { "Cache-Control": "public, max-age=3600" } });
}
