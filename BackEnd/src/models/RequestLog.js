const mongoose = require('mongoose');

const requestSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 1000, default: '' },
    status: { type: String, enum: ['ACCEPTED', 'REJECTED', 'CANCELLED'], required: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('RequestLog', requestSchema);
