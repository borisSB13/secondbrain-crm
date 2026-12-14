/** Coque Android (Capacitor, dossier `app-android/`) : reconnaissance du WebView et schéma de retour après connexion. */
export const NATIVE_UA_TAG = "SecondBrainApp"; // `android.appendUserAgent` de app-android/capacitor.config.json
export const NATIVE_SCHEME = "io.sbrain.crm"; // intent-filter de AndroidManifest.xml : io.sbrain.crm://auth?t=…

/** Vrai si la requête vient du WebView de l'app Android. */
export function isNativeApp(ua: string | null | undefined): boolean { return ua?.includes(NATIVE_UA_TAG) ?? false; }
