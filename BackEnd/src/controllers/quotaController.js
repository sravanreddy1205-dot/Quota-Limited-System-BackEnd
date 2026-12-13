const Quota = require('../models/Quota');

exports.myQuota = async (req, res, next) => {
  try {
    const q = (await Quota.findOne({ user: req.user._id })) || { limit: 0, used: 0 };
    res.json({ limit: q.limit, used: q.used, remaining: Math.max(q.limit - q.used, 0) });
  } catch (err) {
    next(err);
  }
};
