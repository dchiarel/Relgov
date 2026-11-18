/** Enquanto a tela carrega: o esqueleto de um título e de dois painéis, no lugar de um spinner. */
export default function Loading() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Carregando">
      <div className="flex flex-col gap-3">
        <div className="skeleton h-4 w-24" />
        <div className="skeleton h-7 w-2/3 max-w-80" />
        <div className="skeleton h-4 w-full max-w-[34rem]" />
      </div>
      {[0, 1].map((p) => (
        <div key={p} className="overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
          <div className="border-b border-line px-4 py-3.5 sm:px-5">
            <div className="skeleton h-4 w-40" />
          </div>
          <div className="flex flex-col gap-4 p-4 sm:p-5">
            {[0, 1, 2].map((r) => (
              <div key={r} className="flex items-start gap-3">
                <div className="skeleton size-10 shrink-0 rounded-control" />
                <div className="flex flex-1 flex-col gap-2 pt-1">
                  <div className="skeleton h-4 w-1/2" />
                  <div className="skeleton h-3.5 w-5/6" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
