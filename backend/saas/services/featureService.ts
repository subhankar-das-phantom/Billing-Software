/**
 * Feature Service — determines what a tenant can access.
 *
 * Reads the tenant's active subscription, resolves effective features
 * and commercial permissions through the platform control plane precedence engine.
 * Used by middleware and also directly by controllers when needed.
 */

import Subscription from '../models/Subscription';
import Plan from '../models/Plan';
import {
  Feature,
  SubscriptionStatus,
  PlanCode,
  DEFAULT_PLAN_FEATURES,
} from '../shared/features';
import type { SubscriptionInfo } from '../types';

// ─── In-Memory Cache ─────────────────────────────────────────────
interface SubCacheEntry {
  info: SubscriptionInfo;
  expiresAt: number;
}

const subCache = new Map<string, SubCacheEntry>();
const inFlightSubs = new Map<string, Promise<SubscriptionInfo>>();
const planCache = new Map<string, { plan: any; expiresAt: number }>();
const SUB_CACHE_TTL_MS = 60 * 1000; // 60 seconds
const PLAN_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

async function getCachedPlan(planId: any): Promise<any> {
  const key = String(planId);
  const hit = planCache.get(key);
  if (hit && Date.now() < hit.expiresAt) return hit.plan;
  const planDoc = await Plan.findById(planId).lean();
  if (planDoc) {
    planCache.set(key, { plan: planDoc, expiresAt: Date.now() + PLAN_CACHE_TTL_MS });
  }
  return planDoc;
}

function getCached(tenantId: string): SubscriptionInfo | undefined {
  const entry = subCache.get(tenantId);
  if (entry && Date.now() < entry.expiresAt) {
    return entry.info;
  }
  subCache.delete(tenantId);
  return undefined;
}

function setCache(tenantId: string, info: SubscriptionInfo): void {
  subCache.set(tenantId, { info, expiresAt: Date.now() + SUB_CACHE_TTL_MS });
}

// ─── Public API ──────────────────────────────────────────────────

/**
 * Get the full subscription info for a tenant.
 * Evaluates through the 5-level precedence engine (IAM, Commercial, Base Plan, Subtractive, Additive).
 * This is what gets attached to req.subscription by middleware.
 */
export async function getSubscriptionInfo(
  tenantId: string,
): Promise<SubscriptionInfo> {
  const key = String(tenantId);
  // Check cache
  const cached = getCached(key);
  if (cached) return cached;

  // Deduplicate concurrent cold lookups for the same tenant (prevents 6x DB stampede on page load)
  const existingFlight = inFlightSubs.get(key);
  if (existingFlight) return existingFlight;

  const flight = (async (): Promise<SubscriptionInfo> => {
    // Find the most recent active/trial/grace/expired/suspended subscription
    const now = new Date();

    const subscription = await Subscription.findOne({
      tenantId,
      status: {
        $in: [
          SubscriptionStatus.ACTIVE,
          SubscriptionStatus.TRIAL,
          SubscriptionStatus.GRACE,
          SubscriptionStatus.EXPIRED,
          SubscriptionStatus.SUSPENDED,
        ],
      },
    })
      .sort({ createdAt: -1 })
      .lean();

    if (!subscription) {
      // No subscription at all — evaluate through precedence engine in case IAM or emergency bypass applies
      let effectiveFeatures: Feature[] = [];
      let effectiveCanWrite = false;
      try {
        const featureOverrideService = require('../../../admin/backend/services/featureOverrideService');
        const effective = await featureOverrideService.resolveEffectiveFeatures(tenantId);
        effectiveFeatures = effective.effectiveFeatures as Feature[];
        effectiveCanWrite = effective.canWrite;
      } catch {
        // Non-blocking fallback
      }

      const info = buildNoSubscriptionInfo();
      info.plan.features = effectiveFeatures;
      info.canWrite = effectiveCanWrite;
      setCache(key, info);
      return info;
    }

    // Recalculate actual status based on dates
    const actualStatus = resolveStatus(subscription, now);

    const expiryTime = subscription.expiresAt ? new Date(subscription.expiresAt).getTime() : NaN;
    const daysRemaining = (!isNaN(expiryTime) && expiryTime > 0)
      ? Math.max(0, Math.ceil((expiryTime - now.getTime()) / (1000 * 60 * 60 * 24)))
      : 0;

    const isGrace = actualStatus === SubscriptionStatus.GRACE;

    let canWrite =
      actualStatus === SubscriptionStatus.ACTIVE ||
      actualStatus === SubscriptionStatus.TRIAL ||
      actualStatus === SubscriptionStatus.GRACE;

    // Resolve plan document to ensure features include any newly added capabilities for this tier
    let resolvedFeatures = (subscription.currentPricingSnapshot?.features || []) as Feature[];
    let planName = subscription.currentPricingSnapshot?.planName || 'Starter';
    let planCode = (subscription.currentPricingSnapshot?.planCode || PlanCode.STARTER) as PlanCode;

    if (subscription.planId) {
      const planDoc = await getCachedPlan(subscription.planId);
      if (planDoc) {
        resolvedFeatures = (planDoc.features || resolvedFeatures) as Feature[];
        planName = planDoc.name || planName;
        planCode = (planDoc.code || planCode) as PlanCode;
      }
    }

    // Evaluate through 5-level precedence engine from platform control plane
    try {
      const featureOverrideService = require('../../../admin/backend/services/featureOverrideService');
      const effective = await featureOverrideService.resolveEffectiveFeatures(tenantId);
      resolvedFeatures = effective.effectiveFeatures as Feature[];
      canWrite = effective.canWrite;
    } catch {
      // Non-blocking fallback to base plan evaluation
    }

    const info: SubscriptionInfo = {
      status: actualStatus,
      plan: {
        code: planCode,
        name: planName,
        features: resolvedFeatures,
      },
      canWrite,
      expiresAt: (subscription.expiresAt && !isNaN(new Date(subscription.expiresAt).getTime()))
        ? new Date(subscription.expiresAt)
        : new Date(0),
      daysRemaining,
      isGrace,
      subscriptionId: subscription._id,
    };

    setCache(key, info);
    return info;
  })();

  inFlightSubs.set(key, flight);
  try {
    return await flight;
  } finally {
    inFlightSubs.delete(key);
  }
}

/**
 * Check if a tenant has access to a specific feature.
 * Evaluates through resolveEffectiveFeatures via getSubscriptionInfo.
 */
export async function canAccess(
  tenantId: string,
  feature: Feature,
): Promise<boolean> {
  const info = await getSubscriptionInfo(tenantId);
  return info.plan.features.includes(feature);
}

/**
 * Check if a tenant can perform write operations.
 * Evaluates through resolveEffectiveFeatures (including emergency commercial bypass).
 */
export async function canWrite(tenantId: string): Promise<boolean> {
  const info = await getSubscriptionInfo(tenantId);
  return info.canWrite;
}

/**
 * Get all accessible features for a tenant.
 */
export async function getAccessibleFeatures(
  tenantId: string,
): Promise<Feature[]> {
  const info = await getSubscriptionInfo(tenantId);
  return info.plan.features;
}

/**
 * Invalidate the subscription cache for a tenant.
 * Call this after subscription changes (payment, upgrade, adjustment, feature override).
 */
export function invalidateSubscriptionCache(tenantId?: string): void {
  if (tenantId) {
    subCache.delete(tenantId);
  } else {
    subCache.clear();
  }
}

// ─── Internal Helpers ────────────────────────────────────────────

function resolveStatus(
  sub: Record<string, unknown>,
  now: Date,
): SubscriptionStatus {
  const expiresAt = new Date(sub.expiresAt as string | Date);
  const graceUntil = new Date(sub.graceUntil as string | Date);
  const currentStatus = sub.status as SubscriptionStatus;

  // If explicitly suspended, keep it
  if (currentStatus === SubscriptionStatus.SUSPENDED) {
    return SubscriptionStatus.SUSPENDED;
  }

  // Trial or Active and not expired yet
  if (now <= expiresAt) {
    if (
      currentStatus === SubscriptionStatus.TRIAL ||
      currentStatus === SubscriptionStatus.ACTIVE
    ) {
      return currentStatus;
    }
    // Subscription was re-activated (edge case)
    return SubscriptionStatus.ACTIVE;
  }

  // Past expiry but within grace
  if (now <= graceUntil) {
    return SubscriptionStatus.GRACE;
  }

  // Past grace period
  return SubscriptionStatus.EXPIRED;
}

export function buildNoSubscriptionInfo(): SubscriptionInfo {
  return {
    status: SubscriptionStatus.EXPIRED,
    plan: {
      code: null,
      name: 'No Plan',
      features: [],
    },
    canWrite: false,
    expiresAt: new Date(0),
    daysRemaining: 0,
    isGrace: false,
  };
}
