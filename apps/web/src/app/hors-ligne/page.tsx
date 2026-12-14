/** Page affichée par le service worker quand le réseau est coupé (version light). */
export default function OfflinePage() {
  return <div className="card mx-auto mt-10 max-w-sm text-center"><div className="text-4xl">📵</div><h1 className="mt-2 text-lg font-semibold">Pas de connexion</h1><p className="muted text-sm">Le CRM a besoin du réseau. Réessaie dès que tu as du signal.</p></div>;
}
