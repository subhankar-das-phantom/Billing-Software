/**
 * checkSubscription Middleware
 *
 * Runs AFTER auth.protect middleware.
 * Fetches subscription info for the tenant and attaches it to req.subscription.
 *
 * Fails closed: returns 401 when tenant context is missing and 503 if
 * subscription lookup fails so downstream guards never run without context.
 */

import type { Response, NextFunction } from 'express';
import type { SaaSRequest } from '../types';
import { getSubscriptionInfo } from '../services/featureService';

const getTenantId = require('../../utils/getTenantId');

export async function checkSubscription(
  req: SaaSRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    // Resolve tenant ID using existing utility (Admin._id or Employee.createdByAdmin)
    const tenantId = getTenantId(req);

    if (!tenantId) {
      res.status(401).json({
        success: false,
        code: 'TENANT_CONTEXT_MISSING',
        message: 'Authentication context missing. Please log in again.',
      });
      return;
    }

    // Fetch subscription info (cached for 60s)
    const subscriptionInfo = await getSubscriptionInfo(tenantId.toString());

    // Attach to request
    req.subscription = subscriptionInfo;

    next();
  } catch (error) {
    console.error('checkSubscription middleware error:', error);
    res.status(503).json({
      success: false,
      code: 'SUBSCRIPTION_CHECK_UNAVAILABLE',
      message: 'Unable to verify subscription status right now. Please try again shortly.',
    });
  }
}
