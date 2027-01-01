import { NextFunction, Request, Response } from 'express';
import { purchaseReportService } from '../services/purchaseReportService';

const getTenantId = require('../utils/getTenantId');

interface AuthRequest extends Request {
  user?: any;
  admin?: any;
}

export const getPurchaseSummary = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const tenantId = getTenantId(req);
    const { dateFrom, dateTo } = req.query;

    const data = await purchaseReportService.getPurchaseSummary(tenantId, {
      dateFrom: dateFrom as string,
      dateTo: dateTo as string
    });

    res.status(200).json({ success: true, data });
  } catch (error: any) {
    next(error);
  }
};

export const getSupplierWisePurchases = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const tenantId = getTenantId(req);
    const { dateFrom, dateTo } = req.query;

    const data = await purchaseReportService.getSupplierWisePurchases(tenantId, {
      dateFrom: dateFrom as string,
      dateTo: dateTo as string
    });

    res.status(200).json({ success: true, data });
  } catch (error: any) {
    next(error);
  }
};

export const getProductWisePurchases = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const tenantId = getTenantId(req);
    const { dateFrom, dateTo } = req.query;

    const data = await purchaseReportService.getProductWisePurchases(tenantId, {
      dateFrom: dateFrom as string,
      dateTo: dateTo as string
    });

    res.status(200).json({ success: true, data });
  } catch (error: any) {
    next(error);
  }
};

export const getPurchaseStatusSummary = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const tenantId = getTenantId(req);
    const { dateFrom, dateTo } = req.query;

    const data = await purchaseReportService.getPurchaseStatusSummary(tenantId, {
      dateFrom: dateFrom as string,
      dateTo: dateTo as string
    });

    res.status(200).json({ success: true, data });
  } catch (error: any) {
    next(error);
  }
};

export const getInventoryFlowSummary = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const tenantId = getTenantId(req);
    const { dateFrom, dateTo } = req.query;

    const data = await purchaseReportService.getInventoryFlowSummary(tenantId, {
      dateFrom: dateFrom as string,
      dateTo: dateTo as string
    });

    res.status(200).json({ success: true, data });
  } catch (error: any) {
    next(error);
  }
};
