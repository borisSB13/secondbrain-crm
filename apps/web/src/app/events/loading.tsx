/** Squelette affiché immédiatement à l'arrivée sur Events (les données arrivent en flux). */
export default function Loading() {
  return (
    <div className="flex animate-pulse flex-col gap-4" aria-busy="true" aria-label="Chargement des Events">
      <section className="card flex flex-col gap-3"><div className="h-10 w-2/3 rounded-full bg-[#eef1f5]" /><div className="h-3 w-1/2 rounded bg-[#eef1f5]" /><div className="h-2 rounded-full bg-[#eef1f5]" /><div className="h-3 w-1/3 rounded bg-[#eef1f5]" /><div className="h-2 rounded-full bg-[#eef1f5]" /></section>
      <div className="h-12 rounded-[var(--radius)] bg-white shadow-[var(--shadow)]" />
      {[0, 1, 2, 3].map((i) => <div key={i} className="h-16 rounded-[var(--radius)] bg-white shadow-[var(--shadow)]" />)}
    </div>
  );
}
