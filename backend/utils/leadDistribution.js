const { User, Lead, Branch, AuditLog } = require('../models');

// Distribution strategies
const DISTRIBUTION_STRATEGIES = {
  ROUND_ROBIN: 'round_robin',
  WORKLOAD_BASED: 'workload_based',
  LOCATION_BASED: 'location_based',
  SOURCE_BASED: 'source_based',
  SEGMENT_BASED: 'segment_based',
  RANDOM: 'random',
};

// Auto-assign lead to sales user based on rules
const autoAssignLead = async (leadId, rules = {}, performedBy) => {
  try {
    const lead = await Lead.findById(leadId).populate('branch');

    if (!lead) {
      throw new Error('Lead not found');
    }

    if (lead.assignedTo) {
      throw new Error('Lead is already assigned');
    }

    // Get available sales users in the branch
    const availableUsers = await getAvailableSalesUsers(lead.branch._id, rules);

    if (availableUsers.length === 0) {
      throw new Error('No available sales users in the branch');
    }

    // Apply distribution strategy
    const strategy = rules.strategy || DISTRIBUTION_STRATEGIES.WORKLOAD_BASED;
    const selectedUser = await selectUserByStrategy(
      lead,
      availableUsers,
      strategy,
      rules,
    );

    if (!selectedUser) {
      throw new Error('Could not select a user for assignment');
    }

    // Assign the lead
    await lead.assignTo(selectedUser._id, performedBy);

    // Log the auto-assignment
    await AuditLog.logAction({
      action: 'assign',
      entityType: 'Lead',
      entityId: lead._id,
      performedBy: performedBy,
      details: {
        description: `Lead auto-assigned to ${selectedUser.name} using ${strategy} strategy`,
        metadata: {
          leadName: lead.personalInfo.name,
          leadEmail: lead.personalInfo.email,
          assignedUserName: selectedUser.name,
          assignedUserEmail: selectedUser.email,
          strategy,
          isAutoAssignment: true,
        },
      },
      category: 'business',
    });

    return {
      success: true,
      assignedTo: selectedUser,
      strategy,
    };
  } catch (error) {
    console.error('Auto-assign error:', error);
    return {
      success: false,
      error: error.message,
    };
  }
};

// Bulk auto-assign multiple leads
const bulkAutoAssignLeads = async (leadIds, rules = {}, performedBy) => {
  const results = {
    successful: [],
    failed: [],
  };

  for (const leadId of leadIds) {
    const result = await autoAssignLead(leadId, rules, performedBy);

    if (result.success) {
      results.successful.push({
        leadId,
        assignedTo: result.assignedTo,
        strategy: result.strategy,
      });
    } else {
      results.failed.push({
        leadId,
        error: result.error,
      });
    }
  }

  return results;
};

// Get available sales users in a branch
const getAvailableSalesUsers = async (branchId, rules = {}) => {
  const query = {
    branch: branchId,
    role: 'sales_user',
    isActive: true,
  };

  // Apply additional filters based on rules
  if (rules.excludeUsers && rules.excludeUsers.length > 0) {
    query._id = { $nin: rules.excludeUsers };
  }

  const users = await User.find(query).select('name email');

  // Filter by workload if specified
  if (rules.maxLeadsPerUser) {
    const usersWithWorkload = await Promise.all(
      users.map(async user => {
        const currentLeadCount = await Lead.countDocuments({
          assignedTo: user._id,
          status: { $in: ['new', 'in_progress', 'interested', 'follow_up'] },
          isActive: true,
        });

        return {
          ...user.toObject(),
          currentLeadCount,
        };
      }),
    );

    return usersWithWorkload.filter(
      user => user.currentLeadCount < rules.maxLeadsPerUser,
    );
  }

  return users;
};

// Select user based on distribution strategy
const selectUserByStrategy = async (lead, availableUsers, strategy, rules) => {
  switch (strategy) {
    case DISTRIBUTION_STRATEGIES.ROUND_ROBIN:
      return selectByRoundRobin(availableUsers, lead.branch._id);

    case DISTRIBUTION_STRATEGIES.WORKLOAD_BASED:
      return await selectByWorkload(availableUsers);

    case DISTRIBUTION_STRATEGIES.LOCATION_BASED:
      return await selectByLocation(lead, availableUsers);

    case DISTRIBUTION_STRATEGIES.SOURCE_BASED:
      return await selectBySource(lead, availableUsers, rules.sourceMapping);

    case DISTRIBUTION_STRATEGIES.SEGMENT_BASED:
      return await selectBySegment(lead, availableUsers, rules.segmentMapping);

    case DISTRIBUTION_STRATEGIES.RANDOM:
      return selectRandomly(availableUsers);

    default:
      return await selectByWorkload(availableUsers);
  }
};

// Round-robin selection
const selectByRoundRobin = async (users, branchId) => {
  // Get the last assigned user for this branch
  const lastAssignment = await Lead.findOne({
    branch: branchId,
    assignedTo: { $exists: true },
  })
    .populate('assignedTo')
    .sort({ updatedAt: -1 });

  if (!lastAssignment || !lastAssignment.assignedTo) {
    return users[0];
  }

  // Find the next user in the list
  const lastUserIndex = users.findIndex(
    user => user._id.toString() === lastAssignment.assignedTo._id.toString(),
  );

  if (lastUserIndex === -1) {
    return users[0];
  }

  const nextIndex = (lastUserIndex + 1) % users.length;
  return users[nextIndex];
};

// Workload-based selection (assign to user with least active leads)
const selectByWorkload = async users => {
  const usersWithWorkload = await Promise.all(
    users.map(async user => {
      const activeLeadCount = await Lead.countDocuments({
        assignedTo: user._id,
        status: { $in: ['new', 'in_progress', 'interested', 'follow_up'] },
        isActive: true,
      });

      return {
        ...user.toObject(),
        activeLeadCount,
      };
    }),
  );

  // Sort by workload (ascending) and return the user with least leads
  usersWithWorkload.sort((a, b) => a.activeLeadCount - b.activeLeadCount);
  return usersWithWorkload[0];
};

// Location-based selection
const selectByLocation = async (lead, users) => {
  // Try to find users who have handled leads from the same city
  const leadCity = lead.personalInfo.city.toLowerCase();

  const usersWithLocationExperience = await Promise.all(
    users.map(async user => {
      const cityLeadCount = await Lead.countDocuments({
        assignedTo: user._id,
        'personalInfo.city': new RegExp(leadCity, 'i'),
        isActive: true,
      });

      return {
        ...user.toObject(),
        cityExperience: cityLeadCount,
      };
    }),
  );

  // Sort by city experience (descending)
  usersWithLocationExperience.sort(
    (a, b) => b.cityExperience - a.cityExperience,
  );

  // If no one has experience with this city, fall back to workload-based
  if (usersWithLocationExperience[0].cityExperience === 0) {
    return await selectByWorkload(users);
  }

  return usersWithLocationExperience[0];
};

// Source-based selection
const selectBySource = async (lead, users, sourceMapping = {}) => {
  const leadSource = lead.leadSource;

  // Check if there's a specific user mapped for this source
  if (sourceMapping[leadSource]) {
    const mappedUser = users.find(
      user => user._id.toString() === sourceMapping[leadSource].toString(),
    );
    if (mappedUser) {
      return mappedUser;
    }
  }

  // Find users with experience in this source
  const usersWithSourceExperience = await Promise.all(
    users.map(async user => {
      const sourceLeadCount = await Lead.countDocuments({
        assignedTo: user._id,
        leadSource: leadSource,
        isActive: true,
      });

      return {
        ...user.toObject(),
        sourceExperience: sourceLeadCount,
      };
    }),
  );

  // Sort by source experience (descending)
  usersWithSourceExperience.sort(
    (a, b) => b.sourceExperience - a.sourceExperience,
  );

  // If no one has experience with this source, fall back to workload-based
  if (usersWithSourceExperience[0].sourceExperience === 0) {
    return await selectByWorkload(users);
  }

  return usersWithSourceExperience[0];
};

// Segment-based selection
const selectBySegment = async (lead, users, segmentMapping = {}) => {
  const leadSegment = lead.segment;

  // Check if there's a specific user mapped for this segment
  if (segmentMapping[leadSegment]) {
    const mappedUser = users.find(
      user => user._id.toString() === segmentMapping[leadSegment].toString(),
    );
    if (mappedUser) {
      return mappedUser;
    }
  }

  // Find users with experience in this segment
  const usersWithSegmentExperience = await Promise.all(
    users.map(async user => {
      const segmentLeadCount = await Lead.countDocuments({
        assignedTo: user._id,
        segment: leadSegment,
        isActive: true,
      });

      return {
        ...user.toObject(),
        segmentExperience: segmentLeadCount,
      };
    }),
  );

  // Sort by segment experience (descending)
  usersWithSegmentExperience.sort(
    (a, b) => b.segmentExperience - a.segmentExperience,
  );

  // If no one has experience with this segment, fall back to workload-based
  if (usersWithSegmentExperience[0].segmentExperience === 0) {
    return await selectByWorkload(users);
  }

  return usersWithSegmentExperience[0];
};

// Random selection
const selectRandomly = users => {
  const randomIndex = Math.floor(Math.random() * users.length);
  return users[randomIndex];
};

// Redistribute leads from one user to others
const redistributeLeads = async (
  fromUserId,
  toUserIds,
  leadIds = null,
  performedBy,
) => {
  try {
    // Get leads to redistribute
    let query = {
      assignedTo: fromUserId,
      isActive: true,
    };

    if (leadIds && leadIds.length > 0) {
      query._id = { $in: leadIds };
    } else {
      // Only redistribute active leads if no specific leads provided
      query.status = { $in: ['new', 'in_progress', 'interested', 'follow_up'] };
    }

    const leadsToRedistribute = await Lead.find(query);

    if (leadsToRedistribute.length === 0) {
      return {
        success: true,
        message: 'No leads to redistribute',
        redistributed: [],
      };
    }

    // Get target users
    const targetUsers = await User.find({
      _id: { $in: toUserIds },
      isActive: true,
      role: 'sales_user',
    });

    if (targetUsers.length === 0) {
      throw new Error('No valid target users found');
    }

    const redistributed = [];

    // Distribute leads evenly among target users
    for (let i = 0; i < leadsToRedistribute.length; i++) {
      const lead = leadsToRedistribute[i];
      const targetUser = targetUsers[i % targetUsers.length];

      await lead.assignTo(targetUser._id, performedBy);

      redistributed.push({
        leadId: lead._id,
        leadName: lead.personalInfo.name,
        newAssignee: {
          id: targetUser._id,
          name: targetUser.name,
          email: targetUser.email,
        },
      });

      // Log redistribution
      await AuditLog.logAction({
        action: 'assign',
        entityType: 'Lead',
        entityId: lead._id,
        performedBy: performedBy,
        details: {
          description: `Lead redistributed from user to ${targetUser.name}`,
          metadata: {
            leadName: lead.personalInfo.name,
            previousAssignee: fromUserId,
            newAssignee: targetUser._id,
            isRedistribution: true,
          },
        },
        category: 'business',
      });
    }

    return {
      success: true,
      message: `Successfully redistributed ${redistributed.length} leads`,
      redistributed,
    };
  } catch (error) {
    console.error('Redistribute leads error:', error);
    return {
      success: false,
      error: error.message,
    };
  }
};

// Get distribution statistics
const getDistributionStats = async (branchId = null) => {
  try {
    let query = { isActive: true };
    if (branchId) {
      query.branch = branchId;
    }

    const [totalLeads, assignedLeads, unassignedLeads, userDistribution] =
      await Promise.all([
        Lead.countDocuments(query),
        Lead.countDocuments({ ...query, assignedTo: { $exists: true } }),
        Lead.countDocuments({ ...query, assignedTo: { $exists: false } }),
        Lead.aggregate([
          { $match: { ...query, assignedTo: { $exists: true } } },
          {
            $group: {
              _id: '$assignedTo',
              totalLeads: { $sum: 1 },
              activeLeads: {
                $sum: {
                  $cond: [
                    {
                      $in: [
                        '$status',
                        ['new', 'in_progress', 'interested', 'follow_up'],
                      ],
                    },
                    1,
                    0,
                  ],
                },
              },
              convertedLeads: {
                $sum: {
                  $cond: [{ $eq: ['$status', 'converted'] }, 1, 0],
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
            $project: {
              userId: '$_id',
              userName: '$user.name',
              userEmail: '$user.email',
              totalLeads: 1,
              activeLeads: 1,
              convertedLeads: 1,
              conversionRate: {
                $multiply: [
                  { $divide: ['$convertedLeads', '$totalLeads'] },
                  100,
                ],
              },
            },
          },
          { $sort: { totalLeads: -1 } },
        ]),
      ]);

    return {
      summary: {
        totalLeads,
        assignedLeads,
        unassignedLeads,
        assignmentRate:
          totalLeads > 0 ? ((assignedLeads / totalLeads) * 100).toFixed(2) : 0,
      },
      userDistribution,
    };
  } catch (error) {
    console.error('Get distribution stats error:', error);
    throw error;
  }
};

module.exports = {
  DISTRIBUTION_STRATEGIES,
  autoAssignLead,
  bulkAutoAssignLeads,
  redistributeLeads,
  getDistributionStats,
  getAvailableSalesUsers,
};
