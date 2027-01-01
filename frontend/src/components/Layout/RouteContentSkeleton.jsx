import React from 'react';
import { ShimmerBone } from '../../features/salesAnalytics/components/SkeletonCards';
import { resolveBreadcrumbs } from './navigationConfig';

/**
 * RouteContentSkeleton
 * Scoped strictly inside DashboardLayout <main> so Sidebar, Header & Banners remain
 * mounted with zero layout shift while a lazy page chunk downloads over cellular.
 */
export default function RouteContentSkeleton({ targetPath = null }) {
  const resolved = targetPath ? resolveBreadcrumbs(targetPath) : null;

  return (
    <div
      className="space-y-6"
      role="status"
      aria-live="polite"
      aria-label={resolved?.title ? `Loading ${resolved.title}` : 'Loading page'}
    >
      {/* Page Title Header */}
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-2">
          {resolved?.title ? (
            <div className="flex items-center gap-2.5">
              <h2 className="text-xl sm:text-2xl font-bold text-slate-200 tracking-tight">
                {resolved.title}
              </h2>
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium bg-blue-500/10 text-blue-400 border border-blue-500/20">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse" />
                Loading
              </span>
            </div>
          ) : (
            <ShimmerBone className="h-7 w-44 rounded-lg" />
          )}
          <ShimmerBone className="h-3.5 w-60 rounded-md" />
        </div>
        <ShimmerBone className="h-9 w-28 sm:w-36 rounded-xl shrink-0" />
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="glass-card p-4 sm:p-5 border border-slate-800/80">
            <div className="flex items-center justify-between mb-3">
              <ShimmerBone className="h-3.5 w-20 rounded" />
              <ShimmerBone className="w-8 h-8 rounded-lg" />
            </div>
            <ShimmerBone className="h-6 sm:h-7 w-24 rounded mb-1.5" />
            <ShimmerBone className="h-3 w-28 rounded" />
          </div>
        ))}
      </div>

      {/* Filter + Table Card */}
      <div className="glass-card p-4 sm:p-5 border border-slate-800/80 space-y-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <ShimmerBone className="h-10 flex-1 rounded-xl" />
          <ShimmerBone className="h-10 w-full sm:w-40 rounded-xl" />
          <ShimmerBone className="h-10 w-full sm:w-32 rounded-xl" />
        </div>
        <div className="space-y-2.5 pt-2">
          {[1, 2, 3, 4, 5, 6].map((row) => (
            <ShimmerBone key={row} className="h-12 w-full rounded-xl" />
          ))}
        </div>
      </div>
    </div>
  );
}
