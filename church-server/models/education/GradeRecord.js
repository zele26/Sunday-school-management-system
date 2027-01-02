const mongoose = require('mongoose');

const computeLetterGrade = (score) => {
  const s = Number(score) || 0;
  if (s >= 90) return 'A+';
  if (s >= 85) return 'A';
  if (s >= 80) return 'A-';
  if (s >= 75) return 'B+';
  if (s >= 70) return 'B';
  if (s >= 65) return 'B-';
  if (s >= 60) return 'C+';
  if (s >= 50) return 'C';
  if (s >= 40) return 'D';
  return 'F';
};

const gradeRecordSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
  studentProfileId: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentProfile', default: null },
  course: { type: mongoose.Schema.Types.ObjectId, ref: 'EducationCourse', required: true },
  teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: false, default: null },
  gradeLevel: { type: String, trim: true, default: '' },
  assignmentScore: { type: Number, default: 0, min: 0, max: 100 },
  quizScore: { type: Number, default: 0, min: 0, max: 100 },
  midExamScore: { type: Number, default: 0, min: 0, max: 100 },
  finalExamScore: { type: Number, default: 0, min: 0, max: 100 },
  participationScore: { type: Number, default: 0, min: 0, max: 100 },
  attendanceScore: { type: Number, default: 0, min: 0, max: 100 },
  totalScore: { type: Number, default: 0, min: 0, max: 100 },
  average: { type: Number, default: 0, min: 0, max: 100 },
  letterGrade: { type: String, trim: true, default: '' },
  passFail: { type: String, enum: ['Pass', 'Fail', 'Pending'], default: 'Pending' },
  academicYear: { type: String, trim: true, default: '2017 ዓ.ም' },
  semester: { type: String, enum: ['First', 'Second', 'Annual'], default: 'First' },
  source: {
    type: String,
    enum: ['manual', 'online_exam', 'excel_import', 'hybrid'],
    default: 'manual',
  },
  remarks: { type: String, trim: true, default: '' },
  published: { type: Boolean, default: true },
}, {
  timestamps: true,
  toJSON: {
    virtuals: true,
    transform: (doc, ret) => {
      delete ret.__v;
      return ret;
    },
  },
  toObject: { virtuals: true },
});

// Auto-calculate total, letter grade, and pass/fail status before saving
gradeRecordSchema.pre('save', function () {
  const sum =
    (Number(this.assignmentScore) || 0) +
    (Number(this.quizScore) || 0) +
    (Number(this.midExamScore) || 0) +
    (Number(this.finalExamScore) || 0) +
    (Number(this.attendanceScore) || 0) +
    (Number(this.participationScore) || 0);

  if (
    this.isNew ||
    this.isModified('assignmentScore') ||
    this.isModified('quizScore') ||
    this.isModified('midExamScore') ||
    this.isModified('finalExamScore') ||
    this.isModified('attendanceScore') ||
    this.isModified('participationScore')
  ) {
    this.totalScore = Math.min(100, Math.max(0, Number(sum.toFixed(2))));
    this.average = this.totalScore;
    this.letterGrade = computeLetterGrade(this.totalScore);
    this.passFail = this.totalScore >= 50 ? 'Pass' : 'Fail';
  }
});

gradeRecordSchema.statics.computeLetterGrade = computeLetterGrade;

gradeRecordSchema.index({ student: 1, course: 1, academicYear: 1, semester: 1 }, { unique: true });
gradeRecordSchema.index({ course: 1, academicYear: 1, semester: 1 });
gradeRecordSchema.index({ gradeLevel: 1, academicYear: 1, semester: 1 });
gradeRecordSchema.index({ teacher: 1, course: 1 });
gradeRecordSchema.index({ student: 1, academicYear: 1 });

module.exports = mongoose.models.GradeRecord || mongoose.model('GradeRecord', gradeRecordSchema);
