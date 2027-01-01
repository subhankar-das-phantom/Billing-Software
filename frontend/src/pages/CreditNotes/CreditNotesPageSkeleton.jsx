import React from 'react';
import { ShimmerBone } from '../../features/salesAnalytics/components/SkeletonCards';

export default function CreditNotesPageSkeleton() {
  return (
    <div className="space-y-6">
      {/* Header Skeleton */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <ShimmerBone className="w-11 h-11 rounded-xl shrink-0" />
          <div className="space-y-1.5">
            <ShimmerBone className="h-6 w-48 rounded-lg" />
            <ShimmerBone className="h-3.5 w-72 rounded-md" />
          </div>
        </div>
        <div className="flex gap-2">
          <ShimmerBone className="h-10 w-28 rounded-xl" />
          <ShimmerBone className="h-10 w-40 rounded-xl" />
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="glass-card p-4 border border-slate-800/80">
            <div className="flex items-center justify-between mb-3">
              <ShimmerBone className="h-3.5 w-24 rounded" />
              <ShimmerBone className="w-8 h-8 rounded-lg" />
            </div>
            <ShimmerBone className="h-7 w-28 rounded mb-1.5" />
            <ShimmerBone className="h-3 w-32 rounded" />
          </div>
        ))}
      </div>

      {/* Filter Bar + List */}
      <div className="glass-card p-4 sm:p-5 border border-slate-800/80 space-y-4">
        <div className="flex flex-col lg:flex-row gap-3">
          <ShimmerBone className="h-10 flex-1 rounded-xl" />
          <ShimmerBone className="h-10 w-48 rounded-xl" />
          <ShimmerBone className="h-10 w-36 rounded-xl" />
          <ShimmerBone className="h-10 w-36 rounded-xl" />
        </div>
        <div className="space-y-2.5 pt-2">
          {[1, 2, 3, 4, 5, 6].map((r) => (
            <ShimmerBone key={r} className="h-14 w-full rounded-xl" />
          ))}
        </div>
      </div>
    </div>
  );
}
