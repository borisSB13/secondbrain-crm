/** Squelette affiché immédiatement à l'arrivée sur Chasse (version light). */
export default function Loading() {
  return (
    <div className="flex animate-pulse flex-col gap-3" aria-busy="true" aria-label="Chargement de la chasse">
      <section className="lhero"><div className="h-6 w-1/2 rounded bg-[#eef1f5]" /><div className="tiles">{[0, 1, 2, 3].map((i) => <div key={i} className="tile h-14" />)}</div></section>
      <div className="h-[58px] rounded-[18px] bg-[var(--green-soft)]" />
      {[0, 1, 2, 3].map((i) => <div key={i} className="h-[108px] rounded-[18px] bg-white shadow-[var(--shadow)]" />)}
    </div>
  );
}
