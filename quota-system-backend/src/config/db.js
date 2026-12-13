const mongoose = require('mongoose');

module.exports = async function connectDB() {
  const required = ['MONGO_URI', 'JWT_SECRET', 'ADMIN_SECRET'];
  const missing = required.filter((k) => !process.env[k]);
  if (missing.length) throw new Error(`Missing env vars: ${missing.join(', ')}`);

  await mongoose.connect(process.env.MONGO_URI);
  console.log('MongoDB connected');
};
