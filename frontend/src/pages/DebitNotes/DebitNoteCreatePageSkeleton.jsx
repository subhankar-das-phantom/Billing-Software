import { ShimmerBone } from '../../features/salesAnalytics/components/SkeletonCards';

export default function DebitNoteCreatePageSkeleton() {
  return (
    <div className="p-3 sm:p-6 max-w-7xl mx-auto space-y-6">
      <div className="space-y-3">
        <ShimmerBone className="h-4 w-32" />
        <div className="flex items-center gap-3">
          <ShimmerBone className="w-11 h-11 rounded-xl shrink-0" />
          <div className="space-y-2">
            <ShimmerBone className="h-6 w-56 sm:w-72" />
            <ShimmerBone className="h-3.5 w-48 sm:w-64" />
          </div>
        </div>
      </div>

      {/* Purchase Summary Banner */}
      <div className="glass-card p-4 border border-slate-800/80 grid grid-cols-2 sm:grid-cols-4 gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="space-y-1.5">
            <ShimmerBone className="h-3 w-20" />
            <ShimmerBone className="h-5 w-28" />
          </div>
        ))}
      </div>

      {/* Return Items Selection */}
      <div className="glass-card p-4 sm:p-6 border border-slate-800/80 space-y-3">
        <ShimmerBone className="h-5 w-52" />
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="p-4 rounded-xl bg-slate-900/50 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-2 flex-1">
              <ShimmerBone className="h-4 w-48" />
              <ShimmerBone className="h-3 w-72" />
            </div>
            <div className="flex items-center gap-3">
              <ShimmerBone className="h-10 w-24 rounded-lg" />
              <ShimmerBone className="h-10 w-24 rounded-lg" />
            </div>
          </div>
        ))}
      </div>

      {/* Return Metadata & Totals Summary */}
      <div className="glass-card p-4 sm:p-6 border border-slate-800/80 space-y-4">
        <ShimmerBone className="h-5 w-60" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <ShimmerBone className="h-10 rounded-lg" />
          <ShimmerBone className="h-10 rounded-lg" />
          <ShimmerBone className="h-10 rounded-lg" />
        </div>
        <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 space-y-2">
          <ShimmerBone className="h-4 w-full" />
          <ShimmerBone className="h-4 w-full" />
          <ShimmerBone className="h-6 w-full" />
        </div>
      </div>
    </div>
  );
}
