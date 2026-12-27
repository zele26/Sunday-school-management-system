const mongoose = require('mongoose');

const quizSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  description: { type: String, trim: true, default: '' },
  course: { type: mongoose.Schema.Types.ObjectId, ref: 'EducationCourse', required: false, default: null },
  audience: {
    type: String,
    enum: ['All', 'Grade', 'Course'],
    default: 'Grade',
  },
  targetGrades: {
    type: [String],
    default: [],
  },
  targetShift: {
    type: String,
    enum: ['All', 'Night', 'Weekend'],
    default: 'All',
  },
  quizType: {
    type: String,
    enum: ['Weekly Quiz', 'Mid-Term Exam', 'Final Exam', 'Practical', 'Oral'],
    default: 'Weekly Quiz',
  },
  duration: { type: Number, default: 0 }, // minutes; 0 = untimed
  startDate: { type: Date },
  endDate: { type: Date },
  maxScore: { type: Number, default: 100 },
  passingMark: { type: Number, default: 50 }, // percentage (0-100)
  maxAttempts: { type: Number, default: 1 },
  randomQuestions: { type: Boolean, default: false },
  shuffleOptions: { type: Boolean, default: true },
  requireHonorPledge: { type: Boolean, default: true },
  strictMode: { type: Boolean, default: false },
  maxTabSwitches: { type: Number, default: 3, min: 1, max: 20 },
  showAnswersAfterSubmit: { type: Boolean, default: true },
  published: { type: Boolean, default: true },
  notifiedTelegram: { type: Boolean, default: false },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

// Indexes for grade-based & course quizzes
quizSchema.index({ course: 1, published: 1 });
quizSchema.index({ audience: 1, published: 1 });
quizSchema.index({ targetGrades: 1, published: 1 });
quizSchema.index({ createdBy: 1 });

module.exports = mongoose.models.Quiz || mongoose.model('Quiz', quizSchema);
