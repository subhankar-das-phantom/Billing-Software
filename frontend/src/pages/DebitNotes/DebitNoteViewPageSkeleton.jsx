import { ShimmerBone } from '../../features/salesAnalytics/components/SkeletonCards';

export default function DebitNoteViewPageSkeleton() {
  return (
    <div className="p-3 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* Actions Bar */}
      <div className="glass-card p-4 border border-slate-800/80 flex flex-wrap justify-between gap-3">
        <div className="flex gap-2">
          <ShimmerBone className="h-10 w-20 rounded-lg" />
          <ShimmerBone className="h-10 w-36 rounded-lg" />
          <ShimmerBone className="h-10 w-36 rounded-lg" />
        </div>
        <ShimmerBone className="h-7 w-24 rounded-full" />
      </div>

      {/* 3 Detail Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="glass-card p-4 border border-slate-800/80 space-y-3">
            <div className="flex items-center gap-3">
              <ShimmerBone className="w-9 h-9 rounded-lg shrink-0" />
              <div className="space-y-1.5 flex-1">
                <ShimmerBone className="h-3 w-24" />
                <ShimmerBone className="h-5 w-36" />
              </div>
            </div>
            <div className="space-y-1.5 pt-2 border-t border-slate-800">
              <ShimmerBone className="h-3.5 w-full" />
              <ShimmerBone className="h-3.5 w-4/5" />
            </div>
          </div>
        ))}
      </div>

      {/* Reconciliation Panel */}
      <div className="glass-card p-4 sm:p-5 border border-slate-800/80 space-y-4">
        <ShimmerBone className="h-5 w-72" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <ShimmerBone className="h-20 rounded-xl" />
          <ShimmerBone className="h-20 rounded-xl" />
        </div>
      </div>

      {/* Returned Items Table */}
      <div className="glass-card p-4 sm:p-6 border border-slate-800/80 space-y-3">
        <ShimmerBone className="h-5 w-52" />
        {Array.from({ length: 3 }).map((_, i) => (
          <ShimmerBone key={i} className="h-12 rounded-lg" />
        ))}
      </div>

      {/* Print Preview Block */}
      <div className="glass-card p-4 border border-slate-800/80 space-y-3">
        <div className="flex justify-between items-center">
          <ShimmerBone className="h-5 w-44" />
          <div className="flex gap-1.5">
            <ShimmerBone className="h-8 w-16 rounded-lg" />
            <ShimmerBone className="h-8 w-24 rounded-lg" />
            <ShimmerBone className="h-8 w-24 rounded-lg" />
          </div>
        </div>
        <ShimmerBone className="h-64 w-full max-w-2xl mx-auto rounded-xl" />
      </div>
    </div>
  );
}
