const Quota = require('../models/Quota');
const RequestLog = require('../models/RequestLog');

/**
 * CRITICAL BUSINESS RULE: quota is validated BEFORE the request is processed,
 * and the check + increment is ONE atomic database operation. The filter only
 * matches while used < limit, so concurrent calls can never exceed the limit.
 * No in-memory counters are used anywhere.
 */
exports.submitRequest = async (req, res, next) => {
  try {
    const { title, description = '' } = req.body || {};
    if (!title || !String(title).trim()) return res.status(400).json({ message: 'title is required' });

    // 1) Reserve one unit of quota atomically
    const quota = await Quota.findOneAndUpdate(
      { user: req.user._id, $expr: { $lt: ['$used', '$limit'] } },
      { $inc: { used: 1 } },
      { new: true }
    );

    // 2) Exhausted -> reject (and keep an audit record for admin reports)
    if (!quota) {
      await RequestLog.create({ user: req.user._id, title: String(title).trim(), description, status: 'REJECTED' });
      return res.status(429).json({ message: 'Quota exhausted. Request rejected.', remaining: 0 });
    }

    // 3) Process request; if persistence fails, give the unit back
    try {
      const request = await RequestLog.create({
        user: req.user._id,
        title: String(title).trim(),
        description,
        status: 'ACCEPTED',
      });
      return res.status(201).json({
        message: 'Request accepted',
        request,
        quota: { limit: quota.limit, used: quota.used, remaining: quota.limit - quota.used },
      });
    } catch (err) {
      await Quota.updateOne({ user: req.user._id }, { $inc: { used: -1 } });
      throw err;
    }
  } catch (err) {
    next(err);
  }
};

exports.myRequests = async (req, res, next) => {
  try {
    const items = await RequestLog.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(100);
    res.json({ requests: items });
  } catch (err) {
    next(err);
  }
};
