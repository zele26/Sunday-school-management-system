const mongoose = require('mongoose');

// Lightweight server-side exam session to enforce tamper-proof timers across reloads
const examSessionSchema = new mongoose.Schema({
  quiz: { type: mongoose.Schema.Types.ObjectId, ref: 'Quiz', required: true },
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
  attemptNumber: { type: Number, required: true, default: 1, min: 1 },
  startedAt: { type: Date, required: true, default: Date.now },
  expiresAt: { type: Date, default: null },
  completed: { type: Boolean, default: false },
  completedAt: { type: Date, default: null },
}, { timestamps: true });

examSessionSchema.index({ quiz: 1, student: 1, attemptNumber: 1 }, { unique: true });
// Auto-cleanup old sessions after 7 days
examSessionSchema.index({ createdAt: 1 }, { expireAfterSeconds: 7 * 24 * 60 * 60 });

module.exports = mongoose.models.ExamSession || mongoose.model('ExamSession', examSessionSchema);
