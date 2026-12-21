/* eslint-disable react/prop-types */
export default function ProductSkeleton({ count = 8, viewMode = "grid" }) {
  if (viewMode === "list") {
    return (
      <div className="space-y-4">
        {Array.from({ length: Math.min(count, 6) }).map((_, idx) => (
          <div
            key={idx}
            className="bg-[#0b1426] border border-gray-800/70 rounded-2xl p-4 flex flex-col sm:flex-row gap-5 animate-pulse"
          >
            <div className="w-full sm:w-44 h-40 rounded-xl bg-slate-800/80 shrink-0" />
            <div className="flex-1 flex flex-col justify-between py-1">
              <div className="space-y-2.5">
                <div className="h-3 w-20 bg-slate-800 rounded" />
                <div className="h-5 w-2/3 bg-slate-800 rounded" />
                <div className="h-3.5 w-full bg-slate-800 rounded" />
                <div className="h-3.5 w-4/5 bg-slate-800 rounded" />
              </div>
              <div className="flex items-center justify-between pt-4 mt-4 border-t border-gray-800">
                <div className="h-6 w-24 bg-slate-800 rounded" />
                <div className="h-9 w-28 bg-slate-800 rounded-xl" />
              </div>
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-5">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="bg-[#0b1426] border border-gray-800/70 rounded-2xl overflow-hidden flex flex-col animate-pulse"
        >
          <div className="h-48 bg-slate-800/80" />
          <div className="p-4 flex-1 flex flex-col space-y-3">
            <div className="h-3 w-16 bg-slate-800 rounded" />
            <div className="h-4 w-5/6 bg-slate-800 rounded" />
            <div className="h-3 w-full bg-slate-800 rounded" />
            <div className="h-5 w-24 bg-slate-800 rounded" />
            <div className="pt-3 mt-auto border-t border-gray-800 flex items-center justify-between">
              <div className="h-6 w-16 bg-slate-800 rounded" />
              <div className="h-9 w-24 bg-slate-800 rounded-xl" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
