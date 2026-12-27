const mongoose = require('mongoose');

const resourceSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  description: { type: String, trim: true, default: '' },
  course: { type: mongoose.Schema.Types.ObjectId, ref: 'EducationCourse', default: null },
  audience: {
    type: String,
    enum: ['All', 'Course', 'Grade', 'Student'],
    default: 'Grade',
  },
  targetGrade: { type: String, trim: true, default: '' },
  targetGrades: [{ type: String, trim: true }],
  targetShift: {
    type: String,
    enum: ['all', 'weekend', 'night', 'distance'],
    default: 'all',
  },
  targetStudents: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Student' }],
  grade: { type: String, trim: true },
  resourceType: {
    type: String,
    enum: ['PDF', 'Video', 'YouTube', 'Audio', 'Link', 'Book', 'Image', 'Document', 'Other'],
    required: true,
  },
  fileUrl: { type: String, trim: true, default: '' },
  fileName: { type: String, trim: true, default: '' },
  externalLink: { type: String, trim: true, default: '' },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },

  // Approval workflow
  status: {
    type: String,
    enum: ['Pending', 'Approved', 'Rejected'],
    default: 'Pending',
  },
  approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  approvedAt: { type: Date },
  rejectionReason: { type: String },

  notifiedTelegram: { type: Boolean, default: false },
  visibility: { type: String, enum: ['Published', 'Draft'], default: 'Published' },
  uploadDate: { type: Date, default: Date.now },
}, { timestamps: true });

// Indexes for resource library and grade/course materials
resourceSchema.index({ course: 1, status: 1, visibility: 1 });
resourceSchema.index({ audience: 1, targetGrade: 1, status: 1, visibility: 1 });
resourceSchema.index({ audience: 1, targetGrades: 1, status: 1, visibility: 1 });
resourceSchema.index({ uploadedBy: 1 });

module.exports = mongoose.models.Resource || mongoose.model('Resource', resourceSchema);
