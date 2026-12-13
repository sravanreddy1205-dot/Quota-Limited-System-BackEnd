const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Quota = require('../models/Quota');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const signToken = (user) =>
  jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '1d',
  });

const publicUser = (u) => ({ id: u._id, name: u.name, email: u.email, role: u.role });

exports.register = async (req, res, next) => {
  try {
    const { name, email, password, role = 'USER', adminSecret } = req.body || {};

    if (!name || !email || !password) return res.status(400).json({ message: 'name, email and password are required' });
    if (!EMAIL_RE.test(email)) return res.status(400).json({ message: 'Invalid email' });
    if (String(password).length < 6) return res.status(400).json({ message: 'Password must be at least 6 characters' });
    if (!['USER', 'ADMIN'].includes(role)) return res.status(400).json({ message: 'Invalid role' });

    // ADMIN accounts can only be created with the server-side secret
    if (role === 'ADMIN' && adminSecret !== process.env.ADMIN_SECRET) {
      return res.status(403).json({ message: 'Invalid admin secret' });
    }

    if (await User.findOne({ email: String(email).toLowerCase() })) {
      return res.status(409).json({ message: 'Email already registered' });
    }

    const hashed = await bcrypt.hash(String(password), 10);
    const user = await User.create({ name, email, password: hashed, role });

    if (role === 'USER') {
      await Quota.create({ user: user._id, limit: Number(process.env.DEFAULT_QUOTA) || 5, used: 0 });
    }

    res.status(201).json({ token: signToken(user), user: publicUser(user) });
  } catch (err) {
    next(err);
  }
};

exports.login = async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) return res.status(400).json({ message: 'email and password are required' });

    const user = await User.findOne({ email: String(email).toLowerCase() }).select('+password');
    if (!user || !(await bcrypt.compare(String(password), user.password))) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }
    res.json({ token: signToken(user), user: publicUser(user) });
  } catch (err) {
    next(err);
  }
};

exports.me = (req, res) => res.json({ user: publicUser(req.user) });
