const { Lead, User, Branch, AuditLog } = require('../models');
const {
  autoAssignLead,
  bulkAutoAssignLeads,
  redistributeLeads,
  getDistributionStats,
  getAvailableSalesUsers,
  DISTRIBUTION_STRATEGIES,
} = require('../utils/leadDistribution');

class DistributionController {
  // Auto-assign a single lead
  static async autoAssignLead(req, res) {
    try {
      const { leadId, rules = {} } = req.body;

      if (!leadId) {
        return res.status(400).json({
          success: false,
          message: 'Lead ID is required',
        });
      }

      // Validate lead exists and is not assigned
      const lead = await Lead.findById(leadId).populate('branch');

      if (!lead) {
        return res.status(404).json({
          success: false,
          message: 'Lead not found',
        });
      }

      if (lead.assignedTo) {
        return res.status(400).json({
          success: false,
          message: 'Lead is already assigned',
        });
      }

      // Branch admin can only assign leads in their branch
      if (
        req.user.role === 'branch_admin' &&
        lead.branch._id.toString() !== req.user.branch._id.toString()
      ) {
        return res.status(403).json({
          success: false,
          message: 'Access denied. Cannot assign leads from other branches',
        });
      }

      const result = await autoAssignLead(leadId, rules, req.user._id);

      if (result.success) {
        res.json({
          success: true,
          message: 'Lead assigned successfully',
          data: {
            leadId,
            assignedTo: result.assignedTo,
            strategy: result.strategy,
          },
        });
      } else {
        res.status(400).json({
          success: false,
          message: result.error,
        });
      }
    } catch (error) {
      console.error('Auto-assign lead error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error during auto-assignment',
      });
    }
  }

  // Auto-assign multiple leads
  static async bulkAutoAssignLeads(req, res) {
    try {
      const { leadIds, rules = {} } = req.body;

      if (!leadIds || !Array.isArray(leadIds) || leadIds.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Lead IDs array is required',
        });
      }

      // Validate leads exist and filter by branch access
      let query = {
        _id: { $in: leadIds },
        isActive: true,
        assignedTo: { $exists: false },
      };

      // Branch admin can only assign leads in their branch
      if (req.user.role === 'branch_admin') {
        query.branch = req.user.branch._id;
      }

      const validLeads = await Lead.find(query).select('_id');
      const validLeadIds = validLeads.map(lead => lead._id.toString());

      if (validLeadIds.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'No valid unassigned leads found',
        });
      }

      const results = await bulkAutoAssignLeads(
        validLeadIds,
        rules,
        req.user._id,
      );

      // Log bulk assignment
      await AuditLog.logAction({
        action: 'assign',
        entityType: 'Lead',
        performedBy: req.user._id,
        details: {
          description: `Bulk auto-assigned ${results.successful.length} leads`,
          metadata: {
            totalRequested: leadIds.length,
            validLeads: validLeadIds.length,
            successful: results.successful.length,
            failed: results.failed.length,
            strategy: rules.strategy || 'workload_based',
          },
        },
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
        category: 'business',
      });

      res.json({
        success: true,
        message: `Successfully assigned ${results.successful.length} out of ${validLeadIds.length} leads`,
        data: results,
      });
    } catch (error) {
      console.error('Bulk auto-assign error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error during bulk auto-assignment',
      });
    }
  }

  // Redistribute leads from one user to others
  static async redistributeLeads(req, res) {
    try {
      const { fromUserId, toUserIds, leadIds } = req.body;

      if (
        !fromUserId ||
        !toUserIds ||
        !Array.isArray(toUserIds) ||
        toUserIds.length === 0
      ) {
        return res.status(400).json({
          success: false,
          message: 'From user ID and to user IDs array are required',
        });
      }

      // Validate users exist and belong to accessible branches
      const [fromUser, toUsers] = await Promise.all([
        User.findById(fromUserId).populate('branch'),
        User.find({
          _id: { $in: toUserIds },
          isActive: true,
          role: 'sales_user',
        }).populate('branch'),
      ]);

      if (!fromUser) {
        return res.status(404).json({
          success: false,
          message: 'Source user not found',
        });
      }

      if (toUsers.length === 0) {
        return res.status(404).json({
          success: false,
          message: 'No valid target users found',
        });
      }

      // Branch admin can only redistribute within their branch
      if (req.user.role === 'branch_admin') {
        const userBranchId = req.user.branch._id.toString();

        if (fromUser.branch._id.toString() !== userBranchId) {
          return res.status(403).json({
            success: false,
            message:
              'Access denied. Cannot redistribute leads from users in other branches',
          });
        }

        const invalidToUsers = toUsers.filter(
          user => user.branch._id.toString() !== userBranchId,
        );

        if (invalidToUsers.length > 0) {
          return res.status(403).json({
            success: false,
            message:
              'Access denied. Cannot redistribute leads to users in other branches',
          });
        }
      }

      const result = await redistributeLeads(
        fromUserId,
        toUserIds,
        leadIds,
        req.user._id,
      );

      if (result.success) {
        res.json({
          success: true,
          message: result.message,
          data: result.redistributed,
        });
      } else {
        res.status(400).json({
          success: false,
          message: result.error,
        });
      }
    } catch (error) {
      console.error('Redistribute leads error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error during redistribution',
      });
    }
  }

  // Get distribution statistics
  static async getDistributionStats(req, res) {
    try {
      const { branch } = req.query;

      let branchId = null;

      // Branch admin can only see their branch stats
      if (req.user.role === 'branch_admin') {
        branchId = req.user.branch._id;
      } else if (branch) {
        branchId = branch;
      }

      const stats = await getDistributionStats(branchId);

      res.json({
        success: true,
        data: stats,
      });
    } catch (error) {
      console.error('Get distribution stats error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while fetching distribution statistics',
      });
    }
  }

  // Get available sales users for assignment
  static async getAvailableUsers(req, res) {
    try {
      const { branchId } = req.params;
      const { maxLeadsPerUser } = req.query;

      // Branch admin can only get users from their branch
      if (
        req.user.role === 'branch_admin' &&
        branchId !== req.user.branch._id.toString()
      ) {
        return res.status(403).json({
          success: false,
          message: 'Access denied. Cannot view users from other branches',
        });
      }

      const rules = {};
      if (maxLeadsPerUser) {
        rules.maxLeadsPerUser = parseInt(maxLeadsPerUser);
      }

      const availableUsers = await getAvailableSalesUsers(branchId, rules);

      // Get current workload for each user
      const usersWithWorkload = await Promise.all(
        availableUsers.map(async user => {
          const [totalLeads, activeLeads, convertedLeads] = await Promise.all([
            Lead.countDocuments({ assignedTo: user._id, isActive: true }),
            Lead.countDocuments({
              assignedTo: user._id,
              status: {
                $in: ['new', 'in_progress', 'interested', 'follow_up'],
              },
              isActive: true,
            }),
            Lead.countDocuments({
              assignedTo: user._id,
              status: 'converted',
              isActive: true,
            }),
          ]);

          return {
            ...user.toObject(),
            workload: {
              totalLeads,
              activeLeads,
              convertedLeads,
              conversionRate:
                totalLeads > 0
                  ? ((convertedLeads / totalLeads) * 100).toFixed(2)
                  : 0,
            },
          };
        }),
      );

      res.json({
        success: true,
        data: usersWithWorkload,
      });
    } catch (error) {
      console.error('Get available users error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while fetching available users',
      });
    }
  }

  // Get unassigned leads
  static async getUnassignedLeads(req, res) {
    try {
      const {
        page = 1,
        limit = 20,
        branch,
        leadSource,
        segment,
        priority,
      } = req.query;

      // Build query: treat unassigned as either missing assignedTo, assignedTo null, or status 'unassigned'
      let query = {
        isActive: true,
        $or: [
          { assignedTo: { $exists: false } },
          { assignedTo: null },
          { status: 'unassigned' },
        ],
      };

      // Role-based filtering
      if (req.user.role === 'branch_admin') {
        query.branch = req.user.branch._id;
      } else if (branch) {
        query.branch = branch;
      }

      // Additional filters
      if (leadSource) query.leadSource = leadSource;
      if (segment) query.segment = segment;
      if (priority) query.priority = priority;

      // Calculate pagination
      const skip = (parseInt(page) - 1) * parseInt(limit);

      // Execute query
      const [leads, total] = await Promise.all([
        Lead.find(query)
          .populate('branch', 'name code')
          .populate('createdBy', 'name email')
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(parseInt(limit)),
        Lead.countDocuments(query),
      ]);

      res.json({
        success: true,
        data: {
          leads,
          pagination: {
            current: parseInt(page),
            pages: Math.ceil(total / parseInt(limit)),
            total,
            limit: parseInt(limit),
          },
        },
      });
    } catch (error) {
      console.error('Get unassigned leads error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while fetching unassigned leads',
      });
    }
  }

  // Get available distribution strategies
  static async getDistributionStrategies(req, res) {
    try {
      const strategies = Object.values(DISTRIBUTION_STRATEGIES).map(
        strategy => ({
          value: strategy,
          label: strategy
            .replace(/_/g, ' ')
            .replace(/\b\w/g, l => l.toUpperCase()),
          description: DistributionController.getStrategyDescription(strategy),
        }),
      );

      res.json({
        success: true,
        data: strategies,
      });
    } catch (error) {
      console.error('Get strategies error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while fetching strategies',
      });
    }
  }

  // Manually assign leads to specific users
  static async manualAssignLeads(req, res) {
    try {
      const { assignments } = req.body; // Array of { leadId, userId }

      if (
        !assignments ||
        !Array.isArray(assignments) ||
        assignments.length === 0
      ) {
        return res.status(400).json({
          success: false,
          message: 'Assignments array is required',
        });
      }

      const results = {
        successful: [],
        failed: [],
      };

      for (const assignment of assignments) {
        try {
          const { leadId, userId } = assignment;

          if (!leadId || !userId) {
            results.failed.push({
              leadId,
              userId,
              error: 'Lead ID and User ID are required',
            });
            continue;
          }

          const [lead, user] = await Promise.all([
            Lead.findById(leadId).populate('branch'),
            User.findById(userId).populate('branch'),
          ]);

          if (!lead) {
            results.failed.push({
              leadId,
              userId,
              error: 'Lead not found',
            });
            continue;
          }

          if (!user || !user.isActive || user.role !== 'sales_user') {
            results.failed.push({
              leadId,
              userId,
              error: 'Invalid or inactive sales user',
            });
            continue;
          }

          // Branch admin restrictions
          if (req.user.role === 'branch_admin') {
            const userBranchId = req.user.branch._id.toString();

            if (
              lead.branch._id.toString() !== userBranchId ||
              user.branch._id.toString() !== userBranchId
            ) {
              results.failed.push({
                leadId,
                userId,
                error: 'Access denied. Lead and user must be in your branch',
              });
              continue;
            }
          }

          // Check if lead and user are in the same branch
          if (lead.branch._id.toString() !== user.branch._id.toString()) {
            results.failed.push({
              leadId,
              userId,
              error: 'Lead and user must be in the same branch',
            });
            continue;
          }

          // Assign the lead
          await lead.assignTo(userId, req.user._id);

          results.successful.push({
            leadId,
            userId,
            leadName: lead.personalInfo.name,
            userName: user.name,
          });
        } catch (error) {
          results.failed.push({
            leadId: assignment.leadId,
            userId: assignment.userId,
            error: error.message,
          });
        }
      }

      // Log manual assignment
      await AuditLog.logAction({
        action: 'assign',
        entityType: 'Lead',
        performedBy: req.user._id,
        details: {
          description: `Manual assignment of ${results.successful.length} leads`,
          metadata: {
            totalAssignments: assignments.length,
            successful: results.successful.length,
            failed: results.failed.length,
            isManualAssignment: true,
          },
        },
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
        category: 'business',
      });

      res.json({
        success: true,
        message: `Successfully assigned ${results.successful.length} out of ${assignments.length} leads`,
        data: results,
      });
    } catch (error) {
      console.error('Manual assign error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error during manual assignment',
      });
    }
  }

  // Get available users for assignment
  static async getAvailableUsers(req, res) {
    try {
      const { branch } = req.query;

      // Build query for available users
      let query = {
        isActive: true,
        role: { $in: ['sales_user', 'user'] },
      };

      // Role-based filtering
      if (req.user.role === 'branch_admin') {
        query.branch = req.user.branch._id;
      } else if (branch) {
        query.branch = branch;
      }

      // Get available users
      const users = await User.find(query)
        .populate('branch', 'name code')
        .select('name email role branch isActive')
        .sort({ name: 1 });

      // Add assigned leads count for each user
      const usersWithLeadsCount = await Promise.all(
        users.map(async user => {
          const assignedLeadsCount = await Lead.countDocuments({
            assignedTo: user._id,
            isActive: true,
          });

          return {
            ...user.toObject(),
            assignedLeadsCount,
          };
        }),
      );

      res.json({
        success: true,
        data: {
          users: usersWithLeadsCount,
          total: usersWithLeadsCount.length,
        },
      });
    } catch (error) {
      console.error('Get available users error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while fetching available users',
      });
    }
  }

  // Assign lead to specific user
  static async assignLeadToUser(req, res) {
    try {
      const { leadId, userId } = req.body;

      if (!leadId || !userId) {
        return res.status(400).json({
          success: false,
          message: 'Lead ID and User ID are required',
        });
      }

      // Validate lead exists and is not assigned
      const lead = await Lead.findById(leadId).populate('branch');

      if (!lead) {
        return res.status(404).json({
          success: false,
          message: 'Lead not found',
        });
      }

      if (lead.assignedTo) {
        return res.status(400).json({
          success: false,
          message: 'Lead is already assigned',
        });
      }

      // Validate user exists and is active
      const user = await User.findById(userId).populate('branch');

      if (!user) {
        return res.status(404).json({
          success: false,
          message: 'User not found',
        });
      }

      if (!user.isActive) {
        return res.status(400).json({
          success: false,
          message: 'User is not active',
        });
      }

      // Branch admin can only assign leads in their branch to users in their branch
      if (req.user.role === 'branch_admin') {
        const userBranchId = req.user.branch._id.toString();
        
        if (lead.branch._id.toString() !== userBranchId) {
          return res.status(403).json({
            success: false,
            message: 'Access denied. Cannot assign leads from other branches',
          });
        }

        if (user.branch._id.toString() !== userBranchId) {
          return res.status(403).json({
            success: false,
            message: 'Access denied. Cannot assign leads to users from other branches',
          });
        }
      }

      // Assign the lead
      lead.assignedTo = userId;
      lead.assignedAt = new Date();
      lead.status = 'assigned';
      await lead.save();

      // Create audit log
      await AuditLog.create({
        action: 'lead_assigned',
        performedBy: req.user._id,
        targetModel: 'Lead',
        targetId: leadId,
        details: {
          assignedTo: userId,
          assignedBy: req.user._id,
          method: 'manual',
        },
      });

      // Populate the assigned user for response
      await lead.populate('assignedTo', 'name email');

      res.json({
        success: true,
        message: 'Lead assigned successfully',
        data: {
          leadId,
          assignedTo: {
            id: user._id,
            name: user.name,
            email: user.email,
          },
          assignedAt: lead.assignedAt,
        },
      });
    } catch (error) {
      console.error('Assign lead to user error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error during lead assignment',
      });
    }
  }

  // Helper function to get strategy descriptions
  static getStrategyDescription(strategy) {
    const descriptions = {
      [DISTRIBUTION_STRATEGIES.ROUND_ROBIN]:
        'Assigns leads to users in a rotating order',
      [DISTRIBUTION_STRATEGIES.WORKLOAD_BASED]:
        'Assigns leads to users with the least active leads',
      [DISTRIBUTION_STRATEGIES.LOCATION_BASED]:
        "Assigns leads to users with experience in the lead's location",
      [DISTRIBUTION_STRATEGIES.SOURCE_BASED]:
        'Assigns leads to users with experience in the lead source',
      [DISTRIBUTION_STRATEGIES.SEGMENT_BASED]:
        'Assigns leads to users with experience in the lead segment',
      [DISTRIBUTION_STRATEGIES.RANDOM]:
        'Assigns leads randomly to available users',
    };

    return descriptions[strategy] || 'No description available';
  }
}

module.exports = DistributionController;
