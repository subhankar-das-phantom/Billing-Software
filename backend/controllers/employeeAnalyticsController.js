const mongoose = require('mongoose');
const Employee = require('../models/Employee');
const Session = require('../models/Session');
const Invoice = require('../models/Invoice');
const Payment = require('../models/Payment');
const Product = require('../models/Product');
const getTenantId = require('../utils/getTenantId');
const employeeActivityService = require('../services/employeeActivityService');
const getActivityLogService = employeeActivityService.getActivityLog || employeeActivityService.default?.getActivityLog;

const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
const getISTStartOfToday = () => {
  const shifted = new Date(Date.now() + IST_OFFSET_MS);
  return new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - IST_OFFSET_MS);
};

// @desc    Get detailed activity log with session and work attribution (Activity-First)
// @route   GET /api/analytics/activity-log
// @access  Private (Admin only)
exports.getActivityLog = async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    const { range, hours, employeeId, startDate, endDate } = req.query;

    const result = await getActivityLogService(tenantId, {
      range,
      hours,
      employeeId,
      startDate,
      endDate
    });

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

// @desc    Get all employees with analytics summary (batched, zero N+1)
// @route   GET /api/analytics/employees
// @access  Private (Admin only)
exports.getEmployeeAnalytics = async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    const employees = await Employee.find({ createdByAdmin: tenantId }).select('-password').sort({ createdAt: -1 }).lean();
    const empIds = employees.map(e => e._id);

    const today = getISTStartOfToday();
    const thirtyDaysAgo = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000);

    const [activeSessions, monthSessions] = empIds.length > 0
      ? await Promise.all([
          Session.find({ user: { $in: empIds }, userModel: 'Employee', isActive: true }).select('user').lean(),
          Session.find({
            user: { $in: empIds },
            userModel: 'Employee',
            loginTime: { $gte: thirtyDaysAgo }
          }).select('user loginTime sessionDuration').lean()
        ])
      : [[], []];

    const onlineSet = new Set(activeSessions.map(s => s.user.toString()));
    const statsByEmp = new Map();
    for (const s of monthSessions) {
      const key = s.user.toString();
      const entry = statsByEmp.get(key) || { todayLogins: 0, todayDuration: 0, monthLogins: 0, monthDuration: 0 };
      const dur = s.sessionDuration || 0;
      entry.monthLogins += 1;
      entry.monthDuration += dur;
      if (new Date(s.loginTime) >= today) {
        entry.todayLogins += 1;
        entry.todayDuration += dur;
      }
      statsByEmp.set(key, entry);
    }

    const employeeAnalytics = employees.map((emp) => {
      const key = emp._id.toString();
      return {
        id: emp._id,
        name: emp.name,
        email: emp.email,
        userId: emp.userId,
        isActive: emp.isActive,
        lastLogin: emp.lastLogin,
        isOnline: onlineSet.has(key),
        metrics: emp.metrics,
        sessionStats: statsByEmp.get(key) || {
          todayLogins: 0,
          todayDuration: 0,
          monthLogins: 0,
          monthDuration: 0
        }
      };
    });

    res.status(200).json({
      success: true,
      count: employeeAnalytics.length,
      employees: employeeAnalytics
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get detailed analytics for single employee
// @route   GET /api/analytics/employees/:id
// @access  Private (Admin only)
exports.getEmployeeDetails = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid employee ID' });
    }
    const tenantId = getTenantId(req);
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 100));
    const employee = await Employee.findOne({ _id: req.params.id, createdByAdmin: tenantId }).select('-password');

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: 'Employee not found'
      });
    }

    // Get session statistics (IST boundaries)
    const now = new Date();
    const today = getISTStartOfToday();
    const thisWeek = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000);
    const thisMonth = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000);

    // Session stats & bounded recent activity in parallel
    const [dailyStats, weeklyStats, monthlyStats, invoicesCreated, paymentsRecorded] = await Promise.all([
      Session.getSessionStats(employee._id, 'Employee', today, now),
      Session.getSessionStats(employee._id, 'Employee', thisWeek, now),
      Session.getSessionStats(employee._id, 'Employee', thisMonth, now),
      Invoice.find({
        tenantId,
        'createdBy.user': employee._id,
        'createdBy.userModel': 'Employee'
      })
        .sort({ createdAt: -1 })
        .limit(limit)
        .select('invoiceNumber invoiceDate totals.netTotal customer.customerName status createdAt'),
      Payment.find({
        tenantId,
        'createdBy.user': employee._id,
        'createdBy.userModel': 'Employee'
      })
        .sort({ createdAt: -1 })
        .limit(limit)
        .select('amount paymentDate paymentMethod invoiceSnapshot.invoiceNumber createdAt')
    ]);

    res.status(200).json({
      success: true,
      employee: employee.getFullProfile(),
      sessionStats: {
        today: dailyStats,
        thisWeek: weeklyStats,
        thisMonth: monthlyStats
      },
      recentActivity: {
        invoices: invoicesCreated,
        payments: paymentsRecorded
      }
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get employee session history
// @route   GET /api/analytics/employees/:id/sessions
// @access  Private (Admin only)
exports.getEmployeeSessions = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid employee ID' });
    }
    const tenantId = getTenantId(req);
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;

    const employee = await Employee.findOne({ _id: req.params.id, createdByAdmin: tenantId });

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: 'Employee not found'
      });
    }

    // Date filter
    const query = {
      user: employee._id,
      userModel: 'Employee'
    };

    if (req.query.startDate) {
      query.loginTime = { $gte: new Date(req.query.startDate) };
    }
    if (req.query.endDate) {
      query.loginTime = { ...query.loginTime, $lte: new Date(req.query.endDate) };
    }

    const sessions = await Session.find(query)
      .sort({ loginTime: -1 })
      .skip(skip)
      .limit(limit);

    const total = await Session.countDocuments(query);

    res.status(200).json({
      success: true,
      count: sessions.length,
      total,
      page,
      pages: Math.ceil(total / limit),
      sessions: sessions.map(s => ({
        id: s._id,
        loginTime: s.loginTime,
        logoutTime: s.logoutTime,
        duration: s.sessionDuration,
        isActive: s.isActive,
        ipAddress: s.ipAddress,
        userAgent: s.userAgent
      }))
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get employee comparison (side-by-side)
// @route   GET /api/analytics/employees/comparison
// @access  Private (Admin only)
exports.getEmployeeComparison = async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    const tenantObjectId = new mongoose.Types.ObjectId(String(tenantId));
    const days = Math.min(365, Math.max(1, parseInt(req.query.days, 10) || 30));
    const endDate = new Date();
    const startDate = new Date(endDate.getTime() - days * 24 * 60 * 60 * 1000);

    const employees = await Employee.find({ isActive: true, createdByAdmin: tenantId }).select('-password').lean();
    const empIds = employees.map(e => e._id);

    const [sessionAgg, invoiceAgg, paymentAgg] = empIds.length > 0
      ? await Promise.all([
          Session.aggregate([
            {
              $match: {
                user: { $in: empIds },
                userModel: 'Employee',
                loginTime: { $gte: startDate, $lte: endDate }
              }
            },
            {
              $group: {
                _id: '$user',
                totalSessions: { $sum: 1 },
                totalDuration: { $sum: { $ifNull: ['$sessionDuration', 0] } },
                avgDuration: { $avg: { $ifNull: ['$sessionDuration', 0] } }
              }
            }
          ]),
          Invoice.aggregate([
            {
              $match: {
                tenantId: tenantObjectId,
                'createdBy.user': { $in: empIds },
                'createdBy.userModel': 'Employee',
                status: { $ne: 'Cancelled' },
                createdAt: { $gte: startDate, $lte: endDate }
              }
            },
            {
              $group: {
                _id: '$createdBy.user',
                invoiceCount: { $sum: 1 },
                totalSales: { $sum: { $ifNull: ['$totals.netTotal', 0] } }
              }
            }
          ]),
          Payment.aggregate([
            {
              $match: {
                tenantId: tenantObjectId,
                'createdBy.user': { $in: empIds },
                'createdBy.userModel': 'Employee',
                createdAt: { $gte: startDate, $lte: endDate }
              }
            },
            {
              $group: {
                _id: '$createdBy.user',
                paymentCount: { $sum: 1 },
                totalPayments: { $sum: { $ifNull: ['$amount', 0] } }
              }
            }
          ])
        ])
      : [[], [], []];

    const sessionMap = new Map(sessionAgg.map(r => [r._id.toString(), r]));
    const invoiceMap = new Map(invoiceAgg.map(r => [r._id.toString(), r]));
    const paymentMap = new Map(paymentAgg.map(r => [r._id.toString(), r]));

    const comparison = employees.map((emp) => {
      const key = emp._id.toString();
      const s = sessionMap.get(key) || { totalSessions: 0, totalDuration: 0, avgDuration: 0 };
      const inv = invoiceMap.get(key) || { invoiceCount: 0, totalSales: 0 };
      const pay = paymentMap.get(key) || { paymentCount: 0, totalPayments: 0 };

      return {
        id: emp._id,
        name: emp.name,
        userId: emp.userId,
        period: {
          startDate,
          endDate,
          invoicesCreated: inv.invoiceCount,
          salesGenerated: inv.totalSales,
          paymentsRecorded: pay.paymentCount,
          paymentsAmount: pay.totalPayments,
          sessionsCount: s.totalSessions,
          totalSessionTime: s.totalDuration,
          avgSessionTime: Math.round(s.avgDuration || 0)
        },
        allTimeMetrics: emp.metrics
      };
    });

    // Sort by total sales generated in period
    comparison.sort((a, b) => b.period.salesGenerated - a.period.salesGenerated);

    res.status(200).json({
      success: true,
      period: {
        startDate,
        endDate,
        days
      },
      employees: comparison
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get overall session summary
// @route   GET /api/analytics/sessions/summary
// @access  Private (Admin only)
exports.getSessionSummary = async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const thisWeek = new Date();
    thisWeek.setDate(thisWeek.getDate() - 7);

    const thisMonth = new Date();
    thisMonth.setDate(thisMonth.getDate() - 30);
    const tenantEmployees = await Employee.find({ createdByAdmin: tenantId }).select('_id');
    const tenantEmployeeIds = tenantEmployees.map((e) => e._id);
    const baseSessionQuery = {
      userModel: 'Employee',
      user: { $in: tenantEmployeeIds }
    };

    // Get active sessions
    const activeSessions = await Session.find({ ...baseSessionQuery, isActive: true })
      .populate('user', 'name email userId')
      .sort({ loginTime: -1 });

    // Get session counts
    const [todayCount, weekCount, monthCount] = await Promise.all([
      Session.countDocuments({ ...baseSessionQuery, loginTime: { $gte: today } }),
      Session.countDocuments({ ...baseSessionQuery, loginTime: { $gte: thisWeek } }),
      Session.countDocuments({ ...baseSessionQuery, loginTime: { $gte: thisMonth } })
    ]);

    // Get average session duration this month
    const monthSessions = await Session.find({
      ...baseSessionQuery,
      loginTime: { $gte: thisMonth },
      sessionDuration: { $gt: 0 }
    });
    const avgDuration = monthSessions.length > 0
      ? Math.round(monthSessions.reduce((sum, s) => sum + s.sessionDuration, 0) / monthSessions.length)
      : 0;

    res.status(200).json({
      success: true,
      activeSessions: activeSessions.map(s => ({
        user: s.user,
        userModel: s.userModel,
        loginTime: s.loginTime,
        lastActivity: s.lastActivityAt,
        ipAddress: s.ipAddress
      })),
      stats: {
        activeNow: activeSessions.length,
        todayLogins: todayCount,
        weekLogins: weekCount,
        monthLogins: monthCount,
        avgSessionDuration: avgDuration // minutes
      }
    });
  } catch (error) {
    next(error);
  }
};
