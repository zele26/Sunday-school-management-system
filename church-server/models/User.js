const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
    },
    email: {
      type: String,
      unique: true,
      sparse: true,
      lowercase: true,
      trim: true,
    },
    phone: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: 6,
      select: false,
    },
    role: {
      type: String,
      enum: ['student', 'teacher', 'admin', 'superadmin', 'department_admin', 'staff'],
      default: 'student',
    },
    roles: {
      type: [String],
      default: undefined,
    },
    permissions: {
      type: [String],
      default: [],
    },
    departmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      default: null,
    },
    assignedDepartments: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Department',
      },
    ],
    status: {
      type: String,
      enum: ['pending', 'approved', 'Approved', 'rejected', 'created', 'active', 'Active', 'inactive', 'disabled', 'suspended'],
      default: 'pending',
    },
    mustChangePassword: {
      type: Boolean,
      default: false,
    },
    profileComplete: {
      type: Boolean,
      default: true,
    },
    profilePicture: { type: String, trim: true },
    username: { type: String, trim: true },
    phoneNumber: { type: String, trim: true },
    studentId: { type: String, trim: true },
    personId: { type: mongoose.Schema.Types.ObjectId, ref: 'Person', default: null },
    studentProfileId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', default: null },
    teacherProfileId: { type: mongoose.Schema.Types.ObjectId, ref: 'TeacherProfile', default: null },
    telegramChatId: { type: String, trim: true, default: '' },
    telegramUsername: { type: String, trim: true, default: '' },
    gender: {
      type: String,
      enum: ['Male', 'Female', ''],
      default: '',
    },
    // Address fields (common to all roles)
    city: { type: String, trim: true },
    wereda: { type: String, trim: true },
    kebele: { type: String, trim: true },
    address: { type: String, trim: true },
    // Emergency contact (common to all roles)
    emergencyPersonName: { type: String, trim: true },
    emergencyPhone: { type: String, trim: true },
    // Password reset
    resetPasswordToken: { type: String },
    resetPasswordExpires: { type: Date },
  },
  { timestamps: true }
);

module.exports = mongoose.models.User || mongoose.model('User', userSchema);