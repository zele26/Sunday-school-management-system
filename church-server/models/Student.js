const mongoose = require('mongoose');
require('./User');
require('./education/Course');

const studentSchema = new mongoose.Schema({
  studentId: { 
    type: String, 
    unique: true, 
    sparse: true, 
    default: null 
  },
  registrationNumber: { type: String, default: '' },
  firstName: { type: String, required: true },
  middleName: { type: String, default: '' },
  lastName: { type: String, required: true },
  educationLevel: { type: String, default: '' },
  profession: { type: String, default: '' },
  gender: { type: String, enum: ['Male', 'Female'], default: 'Male' },
  dob: { type: String, default: '' },
  age: { type: Number, default: null },
  subcity: { type: String, default: '' },      // ክፍለ ከተማ
  woreda: { type: String, default: '' },       // ወረዳ
  kebele: { type: String, default: '' },       // ቀበሌ / የቤት ቁጥር
  shift: { type: String, default: '' },        // የቀን (weekend) ወይም የማታ (night)
  previousShift: { type: String, default: '' }, // tracks prior shift when student transfers Night <-> Weekend
  shiftChangedAt: { type: Date, default: null },
  address: { type: String, default: '' },
  grade: { type: String, required: true },
  batch: { type: String, default: null },          // for distance students
  regYear: { type: String },
  studentPhone: { type: String, default: '' },     // main phone (login)
  email: { type: String, lowercase: true, default: '' },
  parentName: { type: String, default: '' },
  parentPhone: { type: String, default: '' },
  parentEmail: { type: String, default: '' },
  // New emergency contact fields
  emergencyFirstName: { type: String, default: '' },
  emergencyMiddleName: { type: String, default: '' },
  emergencyLastName: { type: String, default: '' },
  relationship: {
    type: String,
    enum: ['Father', 'Mother', 'Brother', 'Sister', 'Guardian', 'Spouse', 'Relative', 'Other', ''],
    default: 'Father',
  },
  emergencyPhone: { type: String, default: '' },
  emergencyEmail: { type: String, default: '' },
  emergencyAddress: { type: String, default: '' },
  contactPhone: { type: String, default: '' },
  contactAddress: { type: String, default: '' },
  contactEmail: { type: String, default: '' },
  registrationDate: { type: Date, default: Date.now },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', unique: true },
  teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  teachers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  courses: [{ type: mongoose.Schema.Types.ObjectId, ref: 'EducationCourse' }],
  // Orthodox / Spiritual & Photo fields
  christianName: { type: String, default: '' },            // የክርስትና ስም
  hasConfessionFather: { type: Boolean, default: false },   // የንስሐ አባት አለ / የለም
  confessionFatherName: { type: String, default: '' },      // የንስሐ አባት ስም
  confessionFatherPhone: { type: String, default: '' },     // የንስሐ አባት ስልክ
  photoUrl: { type: String, default: '' },                  // የተማሪ ፎቶ
  emergencyContactPhoto: { type: String, default: '' },     // የአደጋ ጊዜ ተጠሪ ፎቶ
  qrCode: { type: String, unique: true, sparse: true },
  studentType: { type: String, enum: ['regular', 'distance'], default: 'regular' },
  // Telegram Bot integration
  telegramChatId: { type: String },
  telegramUsername: { type: String, trim: true },
}, {
  collection: 'students',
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

// ✅ Unified atomic official Student ID generator (TKR-{EthiopianYear}-0001 / TKD-{EthiopianYear}-0001)
studentSchema.pre('save', async function() {
  if (!this.studentId) {
    const { generateOfficialStudentId } = require('../utils/studentIdGenerator');
    this.studentId = await generateOfficialStudentId(this.studentType || 'regular');
  }
});

// Virtual for Ethiopian three-part full name
studentSchema.virtual('fullName').get(function () {
  return [this.firstName, this.middleName, this.lastName].filter(Boolean).join(' ');
});

// Indexes for high-performance student lookups & filters
studentSchema.index({ grade: 1, studentType: 1, shift: 1 });
studentSchema.index({ studentType: 1 });
studentSchema.index({ courses: 1 }, { sparse: true });
studentSchema.index({ registrationDate: -1 });
studentSchema.index({ batch: 1 }, { sparse: true });
studentSchema.index({ studentPhone: 1 }, { sparse: true });
studentSchema.index({ teacher: 1 }, { sparse: true });
studentSchema.index({ telegramChatId: 1 }, { sparse: true });

module.exports = mongoose.models.Student || mongoose.model('Student', studentSchema);