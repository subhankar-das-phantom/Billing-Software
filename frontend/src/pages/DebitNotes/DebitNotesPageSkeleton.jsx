import { ShimmerBone } from '../../features/salesAnalytics/components/SkeletonCards';

export default function DebitNotesPageSkeleton() {
  return (
    <div className="p-3 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* 4 KPI Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="glass-card p-3 sm:p-5 border border-slate-800/80 space-y-2">
            <div className="flex justify-between items-start gap-2">
              <div className="space-y-2 flex-1">
                <ShimmerBone className="h-3 w-24" />
                <ShimmerBone className="h-6 sm:h-7 w-28" />
                <ShimmerBone className="h-2.5 w-32" />
              </div>
              <ShimmerBone className="w-9 h-9 rounded-lg shrink-0" />
            </div>
          </div>
        ))}
      </div>

      {/* Header & Filter Card (Mobile 1-row / Desktop 5-col) */}
      <div className="glass-card p-3.5 sm:p-6 space-y-4 border border-slate-800/80">
        <div className="flex justify-between items-center gap-2">
          <div className="flex items-center gap-3">
            <ShimmerBone className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg shrink-0" />
            <div className="space-y-1.5">
              <ShimmerBone className="h-5 w-44 sm:w-60" />
              <ShimmerBone className="h-3 w-36 sm:w-52" />
            </div>
          </div>
          <ShimmerBone className="h-10 w-20 sm:w-36 rounded-xl shrink-0" />
        </div>

        {/* Mobile single-row search + filter + export */}
        <div className="flex items-center gap-2 sm:hidden">
          <ShimmerBone className="h-11 flex-1 rounded-xl" />
          <ShimmerBone className="h-11 w-11 rounded-xl shrink-0" />
          <ShimmerBone className="h-11 w-11 rounded-xl shrink-0" />
        </div>

        {/* Desktop 5-column filter bar */}
        <div className="hidden sm:grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <ShimmerBone key={i} className="h-10 rounded-lg" />
          ))}
        </div>
      </div>

      {/* Desktop Table / Mobile Cards */}
      <div className="glass-card border border-slate-800/80 overflow-hidden">
        <div className="hidden sm:flex justify-between px-4 py-3 border-b border-slate-800 bg-slate-950/40">
          <ShimmerBone className="h-3.5 w-28" />
          <ShimmerBone className="h-3.5 w-24" />
          <ShimmerBone className="h-3.5 w-32" />
          <ShimmerBone className="h-3.5 w-20" />
        </div>
        <div className="divide-y divide-slate-800/80 p-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="p-3.5 flex items-center justify-between gap-4">
              <div className="space-y-1.5 flex-1">
                <ShimmerBone className="h-4 w-36" />
                <ShimmerBone className="h-3 w-48" />
              </div>
              <ShimmerBone className="h-4 w-24 hidden md:block" />
              <ShimmerBone className="h-5 w-24" />
              <ShimmerBone className="h-6 w-20 rounded-full hidden sm:block" />
              <ShimmerBone className="h-8 w-16 rounded-lg" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
