/**
 * checkWriteAccess Middleware
 *
 * Blocks write operations when subscription is expired beyond grace.
 * Fails closed: rejects with 503 if req.subscription is missing.
 * Used on POST/PUT/DELETE routes for creating/modifying business data.
 *
 * Usage:
 *   router.post('/', protect, checkSubscription, checkWriteAccess, createInvoice);
 */

import type { Response, NextFunction } from 'express';
import type { SaaSRequest } from '../types';

export function checkWriteAccess(
  req: SaaSRequest,
  res: Response,
  next: NextFunction,
): void {
  if (!req.subscription) {
    res.status(503).json({
      success: false,
      code: 'SUBSCRIPTION_CONTEXT_MISSING',
      message: 'Unable to verify write access right now. Please try again shortly.',
    });
    return;
  }

  if (!req.subscription.canWrite) {
    res.status(403).json({
      success: false,
      message:
        'Your subscription has expired. Please renew to create or edit records. You can still view your existing data.',
      code: 'SUBSCRIPTION_EXPIRED',
      status: req.subscription.status,
    });
    return;
  }

  // If in grace period, allow but the response header signals the frontend
  if (req.subscription.isGrace) {
    res.setHeader('X-Subscription-Grace', 'true');
    res.setHeader(
      'X-Subscription-Grace-Days',
      String(req.subscription.daysRemaining),
    );
  }

  next();
}
