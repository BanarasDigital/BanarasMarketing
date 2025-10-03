const { Lead, User, Branch, AuditLog } = require('../models');

class ReportController {
  // Get dashboard statistics
  static async getDashboard(req, res) {
    try {
      let query = { isActive: true };

      // Role-based filtering
      if (req.user.role === 'sales_user') {
        query.assignedTo = req.user._id;
      } else if (req.user.role === 'branch_admin') {
        query.branch = req.user.branch._id;
      }

      const [
        totalLeads,
        newLeads,
        inProgressLeads,
        convertedLeads,
        recentLeads,
        followUpDue,
        leadsByStatus,
        leadsBySource,
        conversionRate,
      ] = await Promise.all([
        // Total leads
        Lead.countDocuments(query),

        // New leads (last 7 days)
        Lead.countDocuments({
          ...query,
          createdAt: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
        }),

        // In progress leads
        Lead.countDocuments({
          ...query,
          status: { $in: ['new', 'in_progress', 'interested', 'follow_up'] },
        }),

        // Converted leads
        Lead.countDocuments({
          ...query,
          status: 'converted',
        }),

        // Recent leads (last 5)
        Lead.find(query)
          .populate('assignedTo', 'name')
          .populate('branch', 'name code')
          .sort({ createdAt: -1 })
          .limit(5)
          .select('personalInfo.name personalInfo.email status createdAt'),

        // Follow-up due
        Lead.countDocuments({
          ...query,
          followUpDate: { $lte: new Date() },
          status: { $in: ['new', 'in_progress', 'interested', 'follow_up'] },
        }),

        // Leads by status
        Lead.aggregate([
          { $match: query },
          { $group: { _id: '$status', count: { $sum: 1 } } },
          { $sort: { count: -1 } },
        ]),

        // Leads by source
        Lead.aggregate([
          { $match: query },
          { $group: { _id: '$leadSource', count: { $sum: 1 } } },
          { $sort: { count: -1 } },
        ]),

        // Conversion rate calculation
        Lead.aggregate([
          { $match: query },
          {
            $group: {
              _id: null,
              total: { $sum: 1 },
              converted: {
                $sum: { $cond: [{ $eq: ['$status', 'converted'] }, 1, 0] },
              },
            },
          },
        ]),
      ]);

      const conversionRatePercent =
        conversionRate.length > 0 && conversionRate[0].total > 0
          ? (
              (conversionRate[0].converted / conversionRate[0].total) *
              100
            ).toFixed(2)
          : 0;

      const dashboard = {
        summary: {
          totalLeads,
          newLeads,
          inProgressLeads,
          convertedLeads,
          followUpDue,
          conversionRate: parseFloat(conversionRatePercent),
        },
        recentLeads,
        charts: {
          leadsByStatus,
          leadsBySource,
        },
      };

      res.json({
        success: true,
        data: dashboard,
      });
    } catch (error) {
      console.error('Get dashboard error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while fetching dashboard data',
      });
    }
  }

  // Get conversion reports
  static async getConversionReport(req, res) {
    try {
      const { startDate, endDate, branch, groupBy = 'month' } = req.query;

      // Build base query
      let query = { isActive: true };

      // Role-based filtering
      if (req.user.role === 'branch_admin') {
        query.branch = req.user.branch._id;
      } else if (branch) {
        query.branch = branch;
      }

      // Date range filter
      if (startDate || endDate) {
        query.createdAt = {};
        if (startDate) query.createdAt.$gte = new Date(startDate);
        if (endDate) query.createdAt.$lte = new Date(endDate);
      }

      // Group by configuration
      let groupByFormat;
      switch (groupBy) {
        case 'day':
          groupByFormat = {
            $dateToString: { format: '%Y-%m-%d', date: '$createdAt' },
          };
          break;
        case 'week':
          groupByFormat = {
            $dateToString: { format: '%Y-W%U', date: '$createdAt' },
          };
          break;
        case 'month':
          groupByFormat = {
            $dateToString: { format: '%Y-%m', date: '$createdAt' },
          };
          break;
        case 'year':
          groupByFormat = {
            $dateToString: { format: '%Y', date: '$createdAt' },
          };
          break;
        default:
          groupByFormat = {
            $dateToString: { format: '%Y-%m', date: '$createdAt' },
          };
      }

      const [
        conversionTrend,
        conversionByBranch,
        conversionBySource,
        conversionBySegment,
        conversionByUser,
        totalStats,
      ] = await Promise.all([
        // Conversion trend over time
        Lead.aggregate([
          { $match: query },
          {
            $group: {
              _id: groupByFormat,
              totalLeads: { $sum: 1 },
              convertedLeads: {
                $sum: { $cond: [{ $eq: ['$status', 'converted'] }, 1, 0] },
              },
              totalValue: {
                $sum: {
                  $cond: [
                    { $eq: ['$status', 'converted'] },
                    '$conversionValue',
                    0,
                  ],
                },
              },
            },
          },
          {
            $addFields: {
              conversionRate: {
                $multiply: [
                  { $divide: ['$convertedLeads', '$totalLeads'] },
                  100,
                ],
              },
            },
          },
          { $sort: { _id: 1 } },
        ]),

        // Conversion by branch (Super Admin only)
        req.user.role === 'super_admin'
          ? Lead.aggregate([
              { $match: query },
              {
                $group: {
                  _id: '$branch',
                  totalLeads: { $sum: 1 },
                  convertedLeads: {
                    $sum: { $cond: [{ $eq: ['$status', 'converted'] }, 1, 0] },
                  },
                  totalValue: {
                    $sum: {
                      $cond: [
                        { $eq: ['$status', 'converted'] },
                        '$conversionValue',
                        0,
                      ],
                    },
                  },
                },
              },
              {
                $lookup: {
                  from: 'branches',
                  localField: '_id',
                  foreignField: '_id',
                  as: 'branch',
                },
              },
              { $unwind: '$branch' },
              {
                $addFields: {
                  conversionRate: {
                    $multiply: [
                      { $divide: ['$convertedLeads', '$totalLeads'] },
                      100,
                    ],
                  },
                },
              },
              { $sort: { conversionRate: -1 } },
            ])
          : [],

        // Conversion by source
        Lead.aggregate([
          { $match: query },
          {
            $group: {
              _id: '$leadSource',
              totalLeads: { $sum: 1 },
              convertedLeads: {
                $sum: { $cond: [{ $eq: ['$status', 'converted'] }, 1, 0] },
              },
              totalValue: {
                $sum: {
                  $cond: [
                    { $eq: ['$status', 'converted'] },
                    '$conversionValue',
                    0,
                  ],
                },
              },
            },
          },
          {
            $addFields: {
              conversionRate: {
                $multiply: [
                  { $divide: ['$convertedLeads', '$totalLeads'] },
                  100,
                ],
              },
            },
          },
          { $sort: { conversionRate: -1 } },
        ]),

        // Conversion by segment
        Lead.aggregate([
          { $match: query },
          {
            $group: {
              _id: '$segment',
              totalLeads: { $sum: 1 },
              convertedLeads: {
                $sum: { $cond: [{ $eq: ['$status', 'converted'] }, 1, 0] },
              },
              totalValue: {
                $sum: {
                  $cond: [
                    { $eq: ['$status', 'converted'] },
                    '$conversionValue',
                    0,
                  ],
                },
              },
            },
          },
          {
            $addFields: {
              conversionRate: {
                $multiply: [
                  { $divide: ['$convertedLeads', '$totalLeads'] },
                  100,
                ],
              },
            },
          },
          { $sort: { conversionRate: -1 } },
        ]),

        // Conversion by user
        Lead.aggregate([
          {
            $match: {
              ...query,
              assignedTo: { $exists: true },
            },
          },
          {
            $group: {
              _id: '$assignedTo',
              totalLeads: { $sum: 1 },
              convertedLeads: {
                $sum: { $cond: [{ $eq: ['$status', 'converted'] }, 1, 0] },
              },
              totalValue: {
                $sum: {
                  $cond: [
                    { $eq: ['$status', 'converted'] },
                    '$conversionValue',
                    0,
                  ],
                },
              },
            },
          },
          {
            $lookup: {
              from: 'users',
              localField: '_id',
              foreignField: '_id',
              as: 'user',
            },
          },
          { $unwind: '$user' },
          {
            $addFields: {
              conversionRate: {
                $multiply: [
                  { $divide: ['$convertedLeads', '$totalLeads'] },
                  100,
                ],
              },
            },
          },
          { $sort: { conversionRate: -1 } },
          { $limit: 10 },
        ]),

        // Total statistics
        Lead.aggregate([
          { $match: query },
          {
            $group: {
              _id: null,
              totalLeads: { $sum: 1 },
              convertedLeads: {
                $sum: { $cond: [{ $eq: ['$status', 'converted'] }, 1, 0] },
              },
              totalValue: {
                $sum: {
                  $cond: [
                    { $eq: ['$status', 'converted'] },
                    '$conversionValue',
                    0,
                  ],
                },
              },
              avgValue: {
                $avg: {
                  $cond: [
                    { $eq: ['$status', 'converted'] },
                    '$conversionValue',
                    null,
                  ],
                },
              },
            },
          },
        ]),
      ]);

      const report = {
        summary: totalStats[0] || {
          totalLeads: 0,
          convertedLeads: 0,
          totalValue: 0,
          avgValue: 0,
        },
        trends: {
          conversionTrend,
          conversionBySource,
          conversionBySegment,
          conversionByUser,
        },
      };

      if (req.user.role === 'super_admin') {
        report.trends.conversionByBranch = conversionByBranch;
      }

      res.json({
        success: true,
        data: report,
      });
    } catch (error) {
      console.error('Get conversion report error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while fetching conversion report',
      });
    }
  }

  // Get performance reports
  static async getPerformanceReport(req, res) {
    try {
      const { startDate, endDate, branch } = req.query;

      // Build base query
      let query = { isActive: true };

      // Role-based filtering
      if (req.user.role === 'branch_admin') {
        query.branch = req.user.branch._id;
      } else if (branch) {
        query.branch = branch;
      }

      // Date range filter
      if (startDate || endDate) {
        query.createdAt = {};
        if (startDate) query.createdAt.$gte = new Date(startDate);
        if (endDate) query.createdAt.$lte = new Date(endDate);
      }

      const [
        userPerformance,
        branchPerformance,
        sourcePerformance,
        segmentPerformance,
        activitySummary,
      ] = await Promise.all([
        // User performance
        Lead.aggregate([
          {
            $match: {
              ...query,
              assignedTo: { $exists: true },
            },
          },
          {
            $group: {
              _id: '$assignedTo',
              totalLeads: { $sum: 1 },
              newLeads: {
                $sum: { $cond: [{ $eq: ['$status', 'new'] }, 1, 0] },
              },
              inProgressLeads: {
                $sum: {
                  $cond: [
                    {
                      $in: [
                        '$status',
                        ['in_progress', 'interested', 'follow_up'],
                      ],
                    },
                    1,
                    0,
                  ],
                },
              },
              convertedLeads: {
                $sum: { $cond: [{ $eq: ['$status', 'converted'] }, 1, 0] },
              },
              droppedLeads: {
                $sum: {
                  $cond: [
                    { $in: ['$status', ['not_interested', 'dropped']] },
                    1,
                    0,
                  ],
                },
              },
              totalValue: {
                $sum: {
                  $cond: [
                    { $eq: ['$status', 'converted'] },
                    '$conversionValue',
                    0,
                  ],
                },
              },
            },
          },
          {
            $lookup: {
              from: 'users',
              localField: '_id',
              foreignField: '_id',
              as: 'user',
            },
          },
          { $unwind: '$user' },
          {
            $addFields: {
              conversionRate: {
                $multiply: [
                  { $divide: ['$convertedLeads', '$totalLeads'] },
                  100,
                ],
              },
            },
          },
          { $sort: { conversionRate: -1 } },
        ]),

        // Branch performance (Super Admin only)
        req.user.role === 'super_admin'
          ? Lead.aggregate([
              { $match: query },
              {
                $group: {
                  _id: '$branch',
                  totalLeads: { $sum: 1 },
                  convertedLeads: {
                    $sum: { $cond: [{ $eq: ['$status', 'converted'] }, 1, 0] },
                  },
                  totalValue: {
                    $sum: {
                      $cond: [
                        { $eq: ['$status', 'converted'] },
                        '$conversionValue',
                        0,
                      ],
                    },
                  },
                  avgLeadsPerUser: { $avg: 1 },
                },
              },
              {
                $lookup: {
                  from: 'branches',
                  localField: '_id',
                  foreignField: '_id',
                  as: 'branch',
                },
              },
              { $unwind: '$branch' },
              {
                $addFields: {
                  conversionRate: {
                    $multiply: [
                      { $divide: ['$convertedLeads', '$totalLeads'] },
                      100,
                    ],
                  },
                },
              },
              { $sort: { conversionRate: -1 } },
            ])
          : [],

        // Source performance
        Lead.aggregate([
          { $match: query },
          {
            $group: {
              _id: '$leadSource',
              totalLeads: { $sum: 1 },
              convertedLeads: {
                $sum: { $cond: [{ $eq: ['$status', 'converted'] }, 1, 0] },
              },
              totalValue: {
                $sum: {
                  $cond: [
                    { $eq: ['$status', 'converted'] },
                    '$conversionValue',
                    0,
                  ],
                },
              },
              avgValue: {
                $avg: {
                  $cond: [
                    { $eq: ['$status', 'converted'] },
                    '$conversionValue',
                    null,
                  ],
                },
              },
            },
          },
          {
            $addFields: {
              conversionRate: {
                $multiply: [
                  { $divide: ['$convertedLeads', '$totalLeads'] },
                  100,
                ],
              },
              roi: {
                $divide: ['$totalValue', '$totalLeads'],
              },
            },
          },
          { $sort: { conversionRate: -1 } },
        ]),

        // Segment performance
        Lead.aggregate([
          { $match: query },
          {
            $group: {
              _id: '$segment',
              totalLeads: { $sum: 1 },
              convertedLeads: {
                $sum: { $cond: [{ $eq: ['$status', 'converted'] }, 1, 0] },
              },
              totalValue: {
                $sum: {
                  $cond: [
                    { $eq: ['$status', 'converted'] },
                    '$conversionValue',
                    0,
                  ],
                },
              },
              avgValue: {
                $avg: {
                  $cond: [
                    { $eq: ['$status', 'converted'] },
                    '$conversionValue',
                    null,
                  ],
                },
              },
            },
          },
          {
            $addFields: {
              conversionRate: {
                $multiply: [
                  { $divide: ['$convertedLeads', '$totalLeads'] },
                  100,
                ],
              },
            },
          },
          { $sort: { conversionRate: -1 } },
        ]),

        // Activity summary from audit logs
        AuditLog.getActivitySummary(
          startDate
            ? new Date(startDate)
            : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
          endDate ? new Date(endDate) : new Date(),
          req.user.role === 'branch_admin' ? req.user.branch._id : null,
        ),
      ]);

      const report = {
        userPerformance,
        sourcePerformance,
        segmentPerformance,
        activitySummary,
      };

      if (req.user.role === 'super_admin') {
        report.branchPerformance = branchPerformance;
      }

      res.json({
        success: true,
        data: report,
      });
    } catch (error) {
      console.error('Get performance report error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while fetching performance report',
      });
    }
  }

  // Export leads data
  static async exportLeads(req, res) {
    try {
      const {
        format = 'json',
        startDate,
        endDate,
        status,
        branch,
        assignedTo,
      } = req.query;

      // Build query
      let query = { isActive: true };

      // Role-based filtering
      if (req.user.role === 'branch_admin') {
        query.branch = req.user.branch._id;
      } else if (branch) {
        query.branch = branch;
      }

      // Additional filters
      if (status) query.status = status;
      if (assignedTo) query.assignedTo = assignedTo;

      // Date range filter
      if (startDate || endDate) {
        query.createdAt = {};
        if (startDate) query.createdAt.$gte = new Date(startDate);
        if (endDate) query.createdAt.$lte = new Date(endDate);
      }

      const leads = await Lead.find(query)
        .populate('assignedTo', 'name email')
        .populate('branch', 'name code location')
        .populate('createdBy', 'name email')
        .sort({ createdAt: -1 });

      // Log export action
      await AuditLog.logAction({
        action: 'export',
        entityType: 'Lead',
        performedBy: req.user._id,
        details: {
          description: `Exported ${leads.length} leads in ${format} format`,
          metadata: {
            format,
            recordCount: leads.length,
            filters: { status, branch, assignedTo, startDate, endDate },
          },
        },
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
        category: 'data',
      });

      if (format === 'csv') {
        // Convert to CSV format
        const csvData = leads.map(lead => ({
          'Lead ID': lead._id,
          Date: lead.date.toISOString().split('T')[0],
          Name: lead.personalInfo.name,
          Email: lead.personalInfo.email,
          Phone: lead.personalInfo.phone,
          City: lead.personalInfo.city,
          State: lead.personalInfo.state || '',
          'Lead Source': lead.leadSource,
          Segment: lead.segment,
          'Investment Amount': lead.investmentSize?.amount || '',
          'Investment Currency': lead.investmentSize?.currency || '',
          Status: lead.status,
          Priority: lead.priority,
          'Assigned To': lead.assignedTo?.name || '',
          Branch: lead.branch?.name || '',
          'Follow Up Date': lead.followUpDate
            ? lead.followUpDate.toISOString().split('T')[0]
            : '',
          'Conversion Date': lead.conversionDate
            ? lead.conversionDate.toISOString().split('T')[0]
            : '',
          'Conversion Value': lead.conversionValue || '',
          'Created Date': lead.createdAt.toISOString().split('T')[0],
          'Last Modified': lead.updatedAt.toISOString().split('T')[0],
        }));

        // Convert to CSV string
        const csvHeaders = Object.keys(csvData[0] || {}).join(',');
        const csvRows = csvData.map(row =>
          Object.values(row)
            .map(value =>
              typeof value === 'string' && value.includes(',')
                ? `"${value}"`
                : value,
            )
            .join(','),
        );
        const csvContent = [csvHeaders, ...csvRows].join('\n');

        res.setHeader('Content-Type', 'text/csv');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename=leads-export-${new Date().toISOString().split('T')[0]}.csv`,
        );
        res.send(csvContent);
      } else {
        // Return JSON format
        res.json({
          success: true,
          data: {
            leads,
            exportInfo: {
              totalRecords: leads.length,
              exportDate: new Date().toISOString(),
              filters: { status, branch, assignedTo, startDate, endDate },
            },
          },
        });
      }
    } catch (error) {
      console.error('Export leads error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while exporting leads',
      });
    }
  }

  // Get audit logs
  static async getAuditLogs(req, res) {
    try {
      const {
        page = 1,
        limit = 50,
        action,
        entityType,
        userId,
        startDate,
        endDate,
      } = req.query;

      // Build query
      let query = {};

      // Role-based filtering
      if (req.user.role === 'branch_admin') {
        query.branch = req.user.branch._id;
      }

      // Additional filters
      if (action) query.action = action;
      if (entityType) query.entityType = entityType;
      if (userId) query.performedBy = userId;

      // Date range filter
      if (startDate || endDate) {
        query.performedAt = {};
        if (startDate) query.performedAt.$gte = new Date(startDate);
        if (endDate) query.performedAt.$lte = new Date(endDate);
      }

      // Calculate pagination
      const skip = (parseInt(page) - 1) * parseInt(limit);

      // Execute query
      const [auditLogs, total] = await Promise.all([
        AuditLog.find(query)
          .populate('performedBy', 'name email role')
          .populate('branch', 'name code')
          .sort({ performedAt: -1 })
          .skip(skip)
          .limit(parseInt(limit)),
        AuditLog.countDocuments(query),
      ]);

      res.json({
        success: true,
        data: {
          auditLogs,
          pagination: {
            current: parseInt(page),
            pages: Math.ceil(total / parseInt(limit)),
            total,
            limit: parseInt(limit),
          },
        },
      });
    } catch (error) {
      console.error('Get audit logs error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while fetching audit logs',
      });
    }
  }
}

module.exports = ReportController;
