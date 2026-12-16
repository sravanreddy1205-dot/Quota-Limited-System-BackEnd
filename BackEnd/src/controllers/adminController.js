
const mongoose = require('mongoose');
const User = require('../models/User');
const Quota = require('../models/Quota');
const RequestLog = require('../models/RequestLog');

exports.listUsers = async (req, res, next) => {
  try {
    const users = await User.aggregate([
      { $match: { role: 'USER' } },
      {
        $lookup: {
          from: Quota.collection.name,
          localField: '_id',
          foreignField: 'user',
          as: 'q',
        },
      },
      { $unwind: { path: '$q', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          name: 1,
          email: 1,
          createdAt: 1,
          limit: { $ifNull: ['$q.limit', 0] },
          used: { $ifNull: ['$q.used', 0] },
        },
      },
      { $sort: { createdAt: -1 } },
    ]);

    res.json({
      users: users.map((u) => ({
        ...u,
        remaining: Math.max(u.limit - u.used, 0),
      })),
    });
  } catch (err) {
    next(err);
  }
};

exports.setQuota = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const { limit, resetUsed = false } = req.body || {};

    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json({ message: 'Invalid user id' });
    }

    const n = Number(limit);
    if (!Number.isInteger(n) || n < 0) {
      return res.status(400).json({
        message: 'limit must be a non-negative integer',
      });
    }

    const target = await User.findById(userId);
    if (!target) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (target.role !== 'USER') {
      return res.status(400).json({
        message: 'Quota applies to USER accounts only',
      });
    }

    const update = { $set: { limit: n } };
    if (resetUsed) update.$set.used = 0;

    const quota = await Quota.findOneAndUpdate(
      { user: userId },
      update,
      { new: true, upsert: true }
    );

    res.json({
      message: 'Quota updated',
      quota: {
        user: userId,
        limit: quota.limit,
        used: quota.used,
        remaining: Math.max(quota.limit - quota.used, 0),
      },
    });
  } catch (err) {
    next(err);
  }
};

exports.reports = async (req, res, next) => {
  try {
    const [users, counts, recent] = await Promise.all([
      User.aggregate([
        { $match: { role: 'USER' } },
        {
          $lookup: {
            from: Quota.collection.name,
            localField: '_id',
            foreignField: 'user',
            as: 'q',
          },
        },
        { $unwind: { path: '$q', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            name: 1,
            email: 1,
            limit: { $ifNull: ['$q.limit', 0] },
            used: { $ifNull: ['$q.used', 0] },
          },
        },
      ]),
      RequestLog.aggregate([
        {
          $group: {
            _id: { user: '$user', status: '$status' },
            count: { $sum: 1 },
          },
        },
      ]),
      RequestLog.find()
        .sort({ createdAt: -1 })
        .limit(50)
        .populate('user', 'name email'),
    ]);

    const map = {};

    counts.forEach((c) => {
      const id = String(c._id.user);
      map[id] = map[id] || { ACCEPTED: 0, REJECTED: 0 };
      map[id][c._id.status] = c.count;
    });

    const perUser = users.map((u) => {
      const c = map[String(u._id)] || { ACCEPTED: 0, REJECTED: 0 };

      return {
        ...u,
        accepted: c.ACCEPTED,
        rejected: c.REJECTED,
        remaining: Math.max(u.limit - u.used, 0),
      };
    });

    const totals = perUser.reduce(
      (t, u) => ({
        users: t.users + 1,
        accepted: t.accepted + u.accepted,
        rejected: t.rejected + u.rejected,
      }),
      { users: 0, accepted: 0, rejected: 0 }
    );

    res.json({ totals, perUser, recent });
  } catch (err) {
    next(err);
  }
};

exports.cancelRequest = async (req, res, next) => {
  try {
    const { requestId } = req.params;

    if (!mongoose.isValidObjectId(requestId)) {
      return res.status(400).json({ message: 'Invalid request id' });
    }

    const request = await RequestLog.findOneAndUpdate(
      { _id: requestId, status: 'ACCEPTED' },
      { $set: { status: 'CANCELLED' } },
      { new: true }
    );

    if (!request) {
      return res.status(409).json({
        message: 'Only accepted requests can be cancelled',
      });
    }

    await Quota.updateOne(
      { user: request.user, used: { $gt: 0 } },
      { $inc: { used: -1 } }
    );

    res.json({ message: 'Request cancelled', request });
  } catch (err) {
    next(err);
  }
};

// NEW: Reject an accepted request from the Admin Dashboard.
exports.rejectRequest = async (req, res, next) => {
  try {
    const { requestId } = req.params;

    if (!mongoose.isValidObjectId(requestId)) {
      return res.status(400).json({ message: 'Invalid request id' });
    }

    // Only an ACCEPTED request can be rejected.
    // This condition prevents rejecting the same request twice.
    const request = await RequestLog.findOneAndUpdate(
      { _id: requestId, status: 'ACCEPTED' },
      { $set: { status: 'REJECTED' } },
      { new: true }
    );

    if (!request) {
      return res.status(409).json({
        message: 'Only accepted requests can be rejected',
      });
    }

    // Return one used quota unit for the rejected request.
    const quotaResult = await Quota.updateOne(
      { user: request.user, used: { $gt: 0 } },
      { $inc: { used: -1 } }
    );

    if (quotaResult.modifiedCount !== 1) {
      // Roll the status back if no quota unit could be returned.
      await RequestLog.updateOne(
        { _id: request._id, status: 'REJECTED' },
        { $set: { status: 'ACCEPTED' } }
      );

      return res.status(409).json({
        message: 'Could not return quota. Request status was not changed.',
      });
    }

    res.json({
      message: 'Request rejected and quota returned',
      request,
    });
  } catch (err) {
    next(err);
  }
};

