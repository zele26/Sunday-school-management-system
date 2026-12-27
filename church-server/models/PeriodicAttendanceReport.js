const mongoose = require('mongoose');

const periodicAttendanceReportSchema = new mongoose.Schema(
  {
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: true,
      index: true,
    },
    studentCustomId: { type: String, trim: true, default: '' },
    studentName: { type: String, trim: true, default: '' },
    grade: { type: String, trim: true, default: '' },
    shift: { type: String, trim: true, default: 'weekend' },
    studentType: { type: String, trim: true, default: 'regular' },

    periodType: {
      type: String,
      enum: ['monthly', 'quarterly'],
      required: true,
    },
    periodLabel: {
      type: String,
      trim: true,
      required: true,
    },
    startDate: {
      type: String, // YYYY-MM-DD (EAT)
      required: true,
    },
    endDate: {
      type: String, // YYYY-MM-DD (EAT)
      required: true,
    },

    stats: {
      totalSessions: { type: Number, default: 0 },
      present: { type: Number, default: 0 },
      late: { type: Number, default: 0 },
      excused: { type: Number, default: 0 },
      absent: { type: Number, default: 0 },
      attended: { type: Number, default: 0 },
      rate: { type: Number, default: 0 },
      hasShiftTransferHistory: { type: Boolean, default: false },
    },

    customNote: { type: String, trim: true, default: '' },

    telegramStatus: {
      type: String,
      enum: ['sent', 'not_linked', 'failed', 'skipped'],
      default: 'skipped',
    },
    telegramSentAt: { type: Date, default: null },
    readAt: { type: Date, default: null },

    batchId: { type: String, trim: true, index: true },
    sentBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    sentByName: { type: String, trim: true, default: '' },
  },
  { timestamps: true }
);

// Prevent duplicate snapshots for the same student + period range (re-sending updates cleanly)
periodicAttendanceReportSchema.index(
  { student: 1, periodType: 1, startDate: 1, endDate: 1 },
  { unique: true }
);
periodicAttendanceReportSchema.index({ student: 1, createdAt: -1 });

module.exports =
  mongoose.models.PeriodicAttendanceReport ||
  mongoose.model('PeriodicAttendanceReport', periodicAttendanceReportSchema);
