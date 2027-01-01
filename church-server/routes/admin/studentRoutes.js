
// routes/admin/studentRoutes.js
const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const User = require('../../models/User');
const Student = require('../../models/Student');
const EducationCourse = require('../../models/education/Course');
const Course = require('../../models/Course');
const Teacher = require('../../models/Teacher');
const bcrypt = require('bcryptjs');
const { Parser } = require('json2csv');
const qrcode = require('qrcode');
const crypto = require('crypto');
const { protect, authorize } = require('../../middleware/auth'); // ✅ Added auth
const { formatEthiopianDate } = require('../../utils/ethiopianDate');

// ---------- Create Student ----------
router.post('/', protect, authorize('admin'), async (req, res) => {
  try {
    const {
      studentId, batch, registrationNumber, studentType,
      firstName, middleName, lastName, christianName, dob, grade, address, phone, studentPhone, contactPhone,
      email, password,
      age, subcity, woreda, kebele, shift,
      hasConfessionFather, confessionFatherName, confessionFatherPhone,
      photoUrl, emergencyContactPhoto,
      emergencyFirstName, emergencyMiddleName, emergencyLastName,
      relationship, emergencyPhone, emergencyEmail, emergencyAddress,
    } = req.body;

    if (!firstName || !lastName || !email || !password) {
      return res.status(400).json({ success: false, message: 'First name, last name, email, and password are required.' });
    }

    const existingUser = await User.findOne({ email: email.toLowerCase() });
    if (existingUser) {
      return res.status(400).json({ success: false, message: 'A user with this email already exists.' });
    }

    if (studentId && studentId.trim()) {
      const existingId = await Student.findOne({ studentId: studentId.trim() });
      if (existingId) {
        return res.status(400).json({ success: false, message: `ተማሪ መለያ (${studentId}) ቀድሞውኑ ተመዝግቧል።` });
      }
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const actualStudentPhone = (studentPhone || phone || contactPhone || '').toString().trim();
    const actualEmergencyPhone = (emergencyPhone || '').toString().trim();

    const fullName = [firstName, middleName, lastName].filter(Boolean).join(' ');
    const newUser = await User.create({
      fullName,
      email: email.toLowerCase(),
      password: hashedPassword,
      phone: actualStudentPhone,
      role: 'student',
      status: 'approved',
      christianName: (christianName || '').toString().trim(),
      profilePicture: (photoUrl || '').toString().trim(),
    });

    const isHasFather = Boolean(
      hasConfessionFather === true ||
      hasConfessionFather === 'true' ||
      hasConfessionFather === 'yes'
    );

    const studentData = {
      userId: newUser._id,
      studentId: studentId ? studentId.trim() : undefined,
      registrationNumber: registrationNumber ? registrationNumber.trim() : '',
      batch: batch ? batch.trim() : null,
      studentType: studentType || 'regular',
      firstName,
      middleName: middleName || '',
      lastName,
      christianName: (christianName || '').toString().trim(),
      dob: dob || '',
      age: age ? Number(age) : undefined,
      subcity: subcity || '',
      woreda: woreda || '',
      kebele: kebele || '',
      shift: shift || '',
      grade: grade || '',
      address: address || '',
      regYear: new Date().getFullYear().toString(),
      hasConfessionFather: isHasFather,
      confessionFatherName: isHasFather ? (confessionFatherName || '').toString().trim() : '',
      confessionFatherPhone: isHasFather ? (confessionFatherPhone || '').toString().trim() : '',
      photoUrl: (photoUrl || '').toString().trim(),
      emergencyContactPhoto: (emergencyContactPhoto || '').toString().trim(),
      emergencyFirstName: emergencyFirstName || '',
      emergencyMiddleName: emergencyMiddleName || '',
      emergencyLastName: emergencyLastName || '',
      relationship: relationship || 'Father',
      contactPhone: actualEmergencyPhone || actualStudentPhone,
      parentPhone: actualEmergencyPhone,
      emergencyPhone: actualEmergencyPhone,
      contactAddress: emergencyAddress || '',
      contactEmail: emergencyEmail || '',
      studentPhone: actualStudentPhone,
    };

    const newStudent = await Student.create(studentData);

    // Keep User.studentId in sync so admin-created students can also log in with their TKR/TKD ID
    if (newStudent.studentId) {
      await User.updateOne({ _id: newUser._id }, { $set: { studentId: newStudent.studentId } }).catch(() => {});
    }

    res.status(201).json({
      success: true,
      message: 'Student account created successfully.',
      student: {
        id: newStudent._id,
        studentId: newStudent.studentId,
        firstName: newStudent.firstName,
        lastName: newStudent.lastName,
        email: newUser.email,
        grade: newStudent.grade,
      },
    });
  } catch (error) {
    console.error('Create student error:', error);
    res.status(500).json({ success: false, message: 'Server error while creating student.' });
  }
});

// ---------- List students (with search, filter, pagination) ----------
router.get('/', protect, authorize('admin'), async (req, res) => {
  try {
    const { search, grade, studentType, shift, page = 1, limit = 20 } = req.query;
    const query = {};

    // Search by name (Student fields), ID/registration number (including last 4 digits), own studentPhone (7+ digits), or email (User fields)
    if (search && search.trim()) {
      const cleanSearch = search.trim();
      const s = cleanSearch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const digitsOnly = cleanSearch.replace(/\D/g, '');
      const isPureDigits = /^\d+$/.test(cleanSearch);
      // 1–5 digits => strictly Student ID / Registration Number trailing match (never match random phone numbers)
      const isIdDigitsQuery = isPureDigits && cleanSearch.length >= 1 && cleanSearch.length <= 5;
      // 7+ digits => student's OWN phone number only (never parent/emergency phones)
      const isPhoneQuery = !isIdDigitsQuery && /^[\d\s+\-()]+$/.test(cleanSearch) && digitsOnly.length >= 7;

      if (isIdDigitsQuery) {
        const trimmedLeadingZeros = cleanSearch.replace(/^0+/, '') || '0';
        const idSuffixRx = new RegExp(`(?:^|[-_\\s/])0*${trimmedLeadingZeros.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
        const idExactEndRx = new RegExp(`${s}$`, 'i');
        query.$or = [
          { studentId: { $regex: idExactEndRx } },
          { studentId: { $regex: idSuffixRx } },
        ];
      } else if (isPhoneQuery) {
        let phoneCore = digitsOnly;
        if (digitsOnly.startsWith('251') && digitsOnly.length > 3) phoneCore = digitsOnly.slice(3);
        else if (digitsOnly.startsWith('0') && digitsOnly.length > 1) phoneCore = digitsOnly.slice(1);
        const phoneCoreEsc = phoneCore.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const phoneEndRx = new RegExp(`${phoneCoreEsc}$`, 'i');
        const users = await User.find({ phone: phoneEndRx }).select('_id');
        const userIds = users.map(u => u._id);
        query.$or = [
          { studentPhone: { $regex: s, $options: 'i' } },
          { studentPhone: { $regex: phoneEndRx } },
          ...(userIds.length > 0 ? [{ userId: { $in: userIds } }] : []),
        ];
      } else {
        const users = await User.find({
          $or: [
            { fullName: { $regex: s, $options: 'i' } },
            { email: { $regex: s, $options: 'i' } },
          ],
        }).select('_id');
        const userIds = users.map(u => u._id);

        const orConditions = [
          { userId: { $in: userIds } },
          { firstName: { $regex: s, $options: 'i' } },
          { middleName: { $regex: s, $options: 'i' } },
          { lastName: { $regex: s, $options: 'i' } },
          { christianName: { $regex: s, $options: 'i' } },
          { studentId: { $regex: s, $options: 'i' } },
        ];

        // Support multi-word full name searches (e.g. "Abebe Kebede")
        const tokens = cleanSearch.split(/\s+/).filter(Boolean);
        if (tokens.length >= 2) {
          orConditions.push({
            $and: tokens.map((tok) => {
              const tEsc = tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
              return {
                $or: [
                  { firstName: { $regex: tEsc, $options: 'i' } },
                  { middleName: { $regex: tEsc, $options: 'i' } },
                  { lastName: { $regex: tEsc, $options: 'i' } },
                  { christianName: { $regex: tEsc, $options: 'i' } },
                  { studentId: { $regex: tEsc, $options: 'i' } },
                ],
              };
            }),
          });
        }

        query.$or = orConditions;
      }
    }

    if (grade) query.grade = grade;
    if (studentType) query.studentType = studentType;
    if (shift) query.shift = shift;

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const limitNum = parseInt(limit);

    // Parallel fetch: Total count for filtered query, Paginated students with .lean(), and Global stats via single $facet
    const [total, studentsRaw, statsAgg] = await Promise.all([
      Student.countDocuments(query),
      Student.find(query)
        .select('-photoUrl -emergencyContactPhoto')
        .populate('userId', 'email fullName status phone')
        .populate('teacher', 'fullName email phone')
        .populate('teachers', 'fullName email phone')
        .populate({
          path: 'courses',
          select: 'name grade code teacher shift dayOfWeek startTime endTime',
          populate: { path: 'teacher', select: 'fullName email phone' }
        })
        .sort({ registrationDate: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      Student.aggregate([
        {
          $facet: {
            total: [{ $count: 'count' }],
            regular: [{ $match: { studentType: 'regular' } }, { $count: 'count' }],
            distance: [{ $match: { studentType: 'distance' } }, { $count: 'count' }],
            withQR: [{ $match: { qrCode: { $exists: true, $ne: '' } } }, { $count: 'count' }],
          }
        }
      ])
    ]);

    const statsResult = statsAgg[0] || {};
    const totalCount = statsResult.total?.[0]?.count || 0;
    const regularCount = statsResult.regular?.[0]?.count || 0;
    const distanceCount = statsResult.distance?.[0]?.count || 0;
    const qrCount = statsResult.withQR?.[0]?.count || 0;

    // Attach virtual fullName and primary phone if missing
    const students = studentsRaw.map((s) => ({
      ...s,
      fullName: s.fullName || [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ') || 'ተማሪ',
      phone: s.studentPhone || s.phone || s.userId?.phone || s.contactPhone || '',
      studentPhone: s.studentPhone || s.phone || s.userId?.phone || '',
    }));

    res.json({
      success: true,
      students,
      total,
      page: parseInt(page),
      totalPages: Math.ceil(total / limitNum) || 1,
      stats: {
        total: totalCount,
        regular: regularCount,
        distance: distanceCount,
        withQR: qrCount,
      }
    });
  } catch (err) {
    console.error('List students error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ---------- Export Students as CSV or JSON ----------
router.get('/export', protect, authorize('admin', 'staff', 'superadmin', 'department_admin'), async (req, res) => {
  try {
    const { search, grade, studentType, shift, gender, status, hasConfessionFather, qr, selectedIds, format = 'csv' } = req.query;
    const conditions = [];

    // 1. If explicit selectedIds are passed, restrict to them
    if (selectedIds && typeof selectedIds === 'string' && selectedIds.trim()) {
      const ids = selectedIds.split(',').map((id) => id.trim()).filter(Boolean);
      const objIds = ids.filter((id) => mongoose.Types.ObjectId.isValid(id)).map((id) => new mongoose.Types.ObjectId(id));
      conditions.push({
        $or: [
          { _id: { $in: objIds } },
          { studentId: { $in: ids } },
          { registrationNumber: { $in: ids } },
        ]
      });
    } else {
      // 2. Search by name or email
      if (search && search.trim()) {
        const s = search.trim();
        const userQuery = {
          $or: [
            { fullName: { $regex: s, $options: 'i' } },
            { email: { $regex: s, $options: 'i' } }
          ]
        };
        const users = await User.find(userQuery).select('_id');
        const userIds = users.map((u) => u._id);

        conditions.push({
          $or: [
            { userId: { $in: userIds } },
            { firstName: { $regex: s, $options: 'i' } },
            { middleName: { $regex: s, $options: 'i' } },
            { lastName: { $regex: s, $options: 'i' } },
            { studentId: { $regex: s, $options: 'i' } },
            { studentPhone: { $regex: s, $options: 'i' } },
            { contactPhone: { $regex: s, $options: 'i' } },
          ]
        });
      }

      // Class / Grade filter (supports multiple or single, or 'Distance')
      if (grade && grade.trim() && grade !== 'all' && grade !== 'All Classes' && grade !== 'ሁሉም' && grade !== 'ሁሉም ክፍሎች') {
        const gradeList = grade.split(',').map((g) => g.trim());
        const gradeConditions = [];
        
        gradeList.forEach((g) => {
          const escaped = g.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
          gradeConditions.push({ grade: g });
          gradeConditions.push({ grade: new RegExp(`^${escaped}$`, 'i') });
          gradeConditions.push({ batch: g });
          gradeConditions.push({ batch: new RegExp(`^${escaped}$`, 'i') });
          
          // Also match numeric grade e.g. "Grade 10" matches "10" or "Grade 10"
          const numMatch = g.match(/\d+/);
          if (numMatch) {
            const num = numMatch[0];
            gradeConditions.push({ grade: num });
            gradeConditions.push({ grade: new RegExp(`^(Grade\\s*)?${num}$`, 'i') });
            gradeConditions.push({ batch: num });
            gradeConditions.push({ batch: new RegExp(`^(Batch\\s*)?${num}$`, 'i') });
          }
        });

        conditions.push({ $or: gradeConditions });
      }

      // Student Track / Type
      if (studentType && studentType.trim() && studentType !== 'all' && studentType !== 'ሁሉም' && studentType !== 'ሁሉም ዘርፎች') {
        conditions.push({ studentType: studentType.trim().toLowerCase() });
      }

      // Shift (Day/Weekend vs Night)
      if (shift && shift.trim() && shift !== 'all' && shift !== 'ሁሉም' && shift !== 'ሁሉም ፈረቃዎች') {
        const s = shift.trim().toLowerCase();
        if (s === 'night' || s.includes('ማታ')) {
          conditions.push({ shift: { $in: ['night', 'Night', 'የማታ', 'የማታ ፈረቃ'] } });
        } else if (s === 'weekend' || s === 'day' || s.includes('ቀን') || s.includes('ሳምንት')) {
          conditions.push({ shift: { $in: ['weekend', 'Weekend', 'day', 'Day', 'የቀን', 'የሳምንት መጨረሻ', 'የቀን / ሳምንት መጨረሻ'] } });
        } else {
          conditions.push({ shift: new RegExp(`^${shift.trim()}$`, 'i') });
        }
      }

      // Gender filter
      if (gender && gender.trim() && gender !== 'all' && gender !== 'ሁሉም') {
        conditions.push({ gender: gender.trim() });
      }

      // Confession Father filter
      if (hasConfessionFather !== undefined && hasConfessionFather !== '' && hasConfessionFather !== 'all' && hasConfessionFather !== 'ሁሉም') {
        conditions.push({ hasConfessionFather: String(hasConfessionFather) === 'true' });
      }

      // QR Filter
      if (qr && qr.trim() && qr !== 'all' && qr !== 'ሁሉም') {
        if (qr === 'with_qr') {
          conditions.push({ qrCode: { $exists: true, $ne: '' } });
        } else if (qr === 'without_qr') {
          conditions.push({ $or: [{ qrCode: { $exists: false } }, { qrCode: '' }, { qrCode: null }] });
        }
      }
    }

    const finalQuery = conditions.length > 0 ? { $and: conditions } : {};

    const students = await Student.find(finalQuery)
      .select('-photoUrl -emergencyContactPhoto')
      .populate('userId', 'email fullName status')
      .populate('teacher', 'fullName email phone')
      .populate('courses', 'name grade')
      .sort({ registrationDate: -1 })
      .lean();

    // Filter by status if specified
    let filteredStudents = students;
    if (status && status !== 'all' && status !== 'ሁሉም') {
      filteredStudents = students.filter((s) => {
        const isDeactivated = s.userId?.status === 'disabled' || s.status === 'disabled';
        if (status === 'disabled') return isDeactivated;
        if (status === 'approved') return !isDeactivated;
        return true;
      });
    }

    // If JSON format is requested (for rich client-side Excel builder), return directly
    if (format === 'json') {
      return res.json({
        success: true,
        count: filteredStudents.length,
        students: filteredStudents,
      });
    }

    const fields = [
      'የተማሪ መለያ',
      'የምዝገባ ቁጥር',
      'የተማሪ ዓይነት',
      'ባች / ምድብ',
      'ስም',
      'የአባት ስም',
      'የአያት ስም',
      'የክርስትና ስም',
      'ሙሉ ስም',
      'የንስሐ አባት',
      'የንስሐ አባት ስም',
      'የንስሐ አባት ስልክ',
      'ዕድሜ',
      'ጾታ',
      'ክፍለ ከተማ',
      'ወረዳ',
      'ቀበሌ',
      'ፈረቃ',
      'የትምህርት ደረጃ',
      'የሥራ ዘርፍ / ሙያ',
      'ክፍል',
      'የትውልድ ቀን',
      'አድራሻ',
      'የተማሪ ስልክ ቁጥር',
      'የመግቢያ ኢሜይል',
      'የተመደበ መምህር',
      'የመምህር ኢሜይል',
      'የተመዘገቡ ኮርሶች',
      'የአስቸኳይ ጊዜ ተጠሪ ስም',
      'የአስቸኳይ ጊዜ ተጠሪ የአባት ስም',
      'የአስቸኳይ ጊዜ ተጠሪ የአያት ስም',
      'ዝምድና',
      'የአስቸኳይ ጊዜ ስልክ',
      'የአስቸኳይ ጊዜ ኢሜይል',
      'የአስቸኳይ ጊዜ አድራሻ',
      'የተመዘገበበት ቀን',
    ];

    const getRelationshipAmharic = (rel) => {
      if (!rel) return '';
      const r = String(rel).trim();
      if (!r) return '';
      if (/[\u1200-\u137F]/.test(r)) return r;
      const lower = r.toLowerCase();
      const map = {
        'father': 'አባት',
        'mother': 'እናት',
        'brother': 'ወንድም',
        'sister': 'እህት',
        'guardian': 'ሞግዚት / አሳዳጊ',
        'spouse': 'የትዳር አጋር',
        'relative': 'ሌላ ዘመድ',
        'parent': 'ወላጅ',
        'uncle': 'አጎት',
        'aunt': 'አክስት',
        'grandfather': 'አያት',
        'grandmother': 'አያት',
        'grandparent': 'አያት',
        'family': 'ቤተሰብ',
        'cousin': 'የአጎት/የአክስት ልጅ',
        'child': 'ልጅ',
        'son': 'ወንድ ልጅ',
        'daughter': 'ሴት ልጅ',
        'husband': 'ባል',
        'wife': 'ሚስት',
        'other': 'ሌላ',
      };
      return map[lower] || r;
    };

    const getSubcityAmharic = (subcity) => {
      if (!subcity) return '';
      const s = String(subcity).trim();
      if (!s) return '';
      if (/[\u1200-\u137F]/.test(s)) return s;
      const map = {
        'bole': 'ቦሌ',
        'arada': 'አራዳ',
        'kirkos': 'ቂርቆስ',
        'cherkos': 'ቂርቆስ',
        'lideta': 'ልደታ',
        'yeka': 'የካ',
        'kolfe keranio': 'ኮልፌ ቀራኒዮ',
        'kolfe-keranio': 'ኮልፌ ቀራኒዮ',
        'kolfe': 'ኮልፌ ቀራኒዮ',
        'keranio': 'ኮልፌ ቀራኒዮ',
        'akaki kality': 'አቃቂ ቃሊቲ',
        'akaki-kality': 'አቃቂ ቃሊቲ',
        'akaki': 'አቃቂ ቃሊቲ',
        'kality': 'አቃቂ ቃሊቲ',
        'nifas silk lafto': 'ንፋስ ስልክ ላፍቶ',
        'nifas-silk-lafto': 'ንፋስ ስልክ ላፍቶ',
        'nifas silk': 'ንፋስ ስልክ ላፍቶ',
        'nifassilk': 'ንፋስ ስልክ ላፍቶ',
        'nefas silk': 'ንፋስ ስልክ ላፍቶ',
        'nefas silk lafto': 'ንፋስ ስልክ ላፍቶ',
        'lafto': 'ንፋስ ስልክ ላፍቶ',
        'gullele': 'ጉለሌ',
        'gulele': 'ጉለሌ',
        'addis ketema': 'አዲስ ከተማ',
        'addis-ketema': 'አዲስ ከተማ',
        'addisketema': 'አዲስ ከተማ',
        'lemi kura': 'ለሚ ኩራ',
        'lemi-kura': 'ለሚ ኩራ',
        'lemikura': 'ለሚ ኩራ',
        'outside addis ababa': 'ከአዲስ አበባ ውጪ',
        'outside addis': 'ከአዲስ አበባ ውጪ',
        'outside aa': 'ከአዲስ አበባ ውጪ',
        'outside': 'ከአዲስ አበባ ውጪ',
      };
      return map[s.toLowerCase()] || s;
    };

    const getEducationLevelAmharic = (edu) => {
      if (!edu) return '';
      switch (edu) {
        case 'Grade 7': return '7ኛ ክፍል';
        case 'Grade 8': return '8ኛ ክፍል';
        case 'Grade 9': return '9ኛ ክፍል';
        case 'Grade 10': return '10ኛ ክፍል';
        case 'Grade 11': return '11ኛ ክፍል';
        case 'Grade 12': return '12ኛ ክፍል (የሁለተኛ ደረጃ ማጠናቀቂያ)';
        case 'Certificate': return 'ሠርተፊኬት / የሙያ ማረጋገጫ';
        case 'Diploma': return 'ኮሌጅ ዲፕሎማ';
        case 'Degree': return 'የመጀመሪያ ዲግሪ';
        case 'Masters': return 'ሁለተኛ ዲግሪ / ማስተርስ';
        case 'PhD': return 'ዶክትሬት ዲግሪ (PhD)';
        case 'Traditional': return 'የአብነት / የቤተክርስቲያን ትምህርት';
        case 'Below Grade 7': return 'ከ 7ኛ ክፍል በታች / መሠረታዊ ትምህርት';
        case 'Other': return 'ሌላ';
        default: return edu;
      }
    };

    const getProfessionAmharic = (prof) => {
      if (!prof) return '';
      switch (prof) {
        case 'Student': return 'ተማሪ';
        case 'Government Employee': return 'የመንግሥት ሠራተኛ';
        case 'Private Employee': return 'የግል ድርጅት ሠራተኛ';
        case 'NGO Employee': return 'የመንግሥታዊ ያልሆነ ድርጅት (NGO) ሠራተኛ';
        case 'Business / Merchant': return 'የንግድ ሥራ / ነጋዴ';
        case 'Health Professional': return 'የጤና ባለሙያ';
        case 'Teacher / Lecturer': return 'መምህር / አስተማሪ / ሌክቸረር';
        case 'Engineering & Tech': return 'ኢንጂነሪንግ / አይቲ እና ቴክኖሎጂ';
        case 'Accounting & Finance': return 'የሂሳብ፣ ፋይናንስ እና ባንክ ባለሙያ';
        case 'Legal Professional': return 'የሕግ ባለሙያ';
        case 'Agriculture': return 'ግብርና / የእንስሳት እርባታ';
        case 'Construction & Technical': return 'ኮንስትራክሽን እና ቴክኒክ ሙያ';
        case 'Transport & Logistics': return 'የትራንስፖርት እና ሎጂስቲክስ';
        case 'Arts & Journalism': return 'ኪነ-ጥበብ፣ ሚዲያ እና ጋዜጠኝነት';
        case 'Tourism & Hotel': return 'ሆቴል እና ቱሪዝም';
        case 'Daily Laborer': return 'የቀን ሠራተኛ / ጉልበት ሥራ';
        case 'Homemaker': return 'የቤት እመቤት / የቤት አስተዳዳሪ';
        case 'Self Employed': return 'የግል ሥራ / ፍሪላንሰር';
        case 'Church Servant / Clergy': return 'የቤተክርስቲያን አገልጋይ';
        case 'Job Seeker': return 'ሥራ ፈላጊ / በሥራ ላይ ያልተሰማራ';
        case 'Retired': return 'የጡረታ ባለመብት';
        case 'Other': return 'ሌላ የሥራ ዘርፍ';
        default: return prof;
      }
    };

    const csvData = filteredStudents.map(s => ({
      'የተማሪ መለያ': s.studentId || 'N/A',
      'የምዝገባ ቁጥር': s.registrationNumber || '',
      'የተማሪ ዓይነት': s.studentType === 'distance' ? 'የርቀት' : 'መደበኛ',
      'ባች / ምድብ': s.batch || '',
      'ስም': s.firstName || '',
      'የአባት ስም': s.middleName || '',
      'የአያት ስም': s.lastName || '',
      'የክርስትና ስም': s.christianName || '',
      'ሙሉ ስም': [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ') || s.fullName || '',
      'የንስሐ አባት': s.hasConfessionFather ? 'አላቸው' : 'የላቸውም',
      'የንስሐ አባት ስም': s.confessionFatherName || '',
      'የንስሐ አባት ስልክ': s.confessionFatherPhone || '',
      'ዕድሜ': s.age || '',
      'ጾታ': s.gender === 'Female' ? 'ሴት' : (s.gender === 'Male' ? 'ወንድ' : (s.gender || '')),
      'ክፍለ ከተማ': getSubcityAmharic(s.subcity),
      'ወረዳ': s.woreda || '',
      'ቀበሌ': s.kebele || '',
      'ፈረቃ': s.shift === 'night' ? 'የማታ' : (s.shift === 'weekend' ? 'የቀን / ሳምንት መጨረሻ' : (s.shift || '')),
      'የትምህርት ደረጃ': getEducationLevelAmharic(s.educationLevel),
      'የሥራ ዘርፍ / ሙያ': getProfessionAmharic(s.profession),
      'ክፍል': s.grade || '',
      'የትውልድ ቀን': s.dob ? formatEthiopianDate(s.dob) : '',
      'አድራሻ': s.address || '',
      'የተማሪ ስልክ ቁጥር': s.studentPhone || '',
      'የመግቢያ ኢሜይል': s.userId?.email || s.email || '',
      'የተመደበ መምህር': s.teacher?.fullName || '',
      'የመምህር ኢሜይል': s.teacher?.email || '',
      'የተመዘገቡ ኮርሶች': s.courses?.map(c => c.name).join('; ') || '',
      'የአስቸኳይ ጊዜ ተጠሪ ስም': s.emergencyFirstName || s.parentName || '',
      'የአስቸኳይ ጊዜ ተጠሪ የአባት ስም': s.emergencyMiddleName || '',
      'የአስቸኳይ ጊዜ ተጠሪ የአያት ስም': s.emergencyLastName || '',
      'ዝምድና': getRelationshipAmharic(s.relationship),
      'የአስቸኳይ ጊዜ ስልክ': s.emergencyPhone || s.contactPhone || s.parentPhone || '',
      'የአስቸኳይ ጊዜ ኢሜይል': s.emergencyEmail || s.contactEmail || s.parentEmail || '',
      'የአስቸኳይ ጊዜ አድራሻ': s.emergencyAddress || s.contactAddress || '',
      'የተመዘገበበት ቀን': s.registrationDate ? formatEthiopianDate(s.registrationDate) : '',
    }));

    const parser = new Parser({ fields });
    const csv = parser.parse(csvData);

    // Prepend UTF-8 BOM (\uFEFF) so Microsoft Excel renders Amharic characters cleanly
    const utf8Csv = '\uFEFF' + csv;

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename=students_export.csv');
    res.status(200).send(utf8Csv);
  } catch (err) {
    console.error('Export error:', err);
    res.status(500).json({ message: err.message });
  }
});

// ---------- QR Code Generation ----------
router.post('/generate-qr', protect, authorize('admin'), async (req, res) => {
  try {
    const { studentId } = req.body;

    if (studentId) {
      const student = await Student.findById(studentId);
      if (!student) return res.status(404).json({ message: 'Student not found' });

      if (!student.qrCode) {
        student.qrCode = crypto.randomUUID();
        await student.save();
      }
      const qrDataUrl = await qrcode.toDataURL(student.qrCode);
      return res.json({ studentId: student._id, qrCode: student.qrCode, qrImage: qrDataUrl });
    }

    const studentsWithoutQR = await Student.find({ qrCode: { $exists: false } });
    for (const s of studentsWithoutQR) {
      s.qrCode = crypto.randomUUID();
      await s.save();
    }
    res.json({ message: `Generated QR codes for ${studentsWithoutQR.length} students.` });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ---------- Bulk Assign Courses to Multiple Students ----------
router.post('/bulk-assign-courses', protect, authorize('admin', 'superadmin'), async (req, res) => {
  try {
    const { studentIds, courseIds, mode = 'replace' } = req.body;
    if (!studentIds || !Array.isArray(studentIds) || studentIds.length === 0) {
      return res.status(400).json({ success: false, message: 'studentIds array is required and cannot be empty' });
    }
    if (!courseIds || !Array.isArray(courseIds)) {
      return res.status(400).json({ success: false, message: 'courseIds array is required' });
    }

    const uniqueCourseIds = [...new Set(courseIds.map(id => id ? String(id) : null).filter(Boolean))];
    const EducationCourse = require('../../models/education/Course');
    
    let uniqueTeacherIds = [];
    if (uniqueCourseIds.length > 0) {
      const validCourses = await EducationCourse.find({ _id: { $in: uniqueCourseIds } });
      if (validCourses.length !== uniqueCourseIds.length) {
        return res.status(400).json({ success: false, message: 'Some course IDs are invalid' });
      }
      const courseTeacherIds = validCourses
        .map(c => c.teacher ? String(c.teacher) : null)
        .filter(Boolean);
      uniqueTeacherIds = [...new Set(courseTeacherIds)];
    }

    if (mode === 'append') {
      await Student.updateMany(
        { _id: { $in: studentIds } },
        {
          $addToSet: {
            courses: { $each: uniqueCourseIds },
            teachers: { $each: uniqueTeacherIds }
          }
        }
      );
      if (uniqueTeacherIds.length > 0) {
        await Student.updateMany(
          { _id: { $in: studentIds }, teacher: { $exists: false } },
          { $set: { teacher: uniqueTeacherIds[0] } }
        );
        await Student.updateMany(
          { _id: { $in: studentIds }, teacher: null },
          { $set: { teacher: uniqueTeacherIds[0] } }
        );
      }
    } else {
      const updateData = {
        courses: uniqueCourseIds,
        teachers: uniqueTeacherIds,
      };
      if (uniqueTeacherIds.length > 0) {
        updateData.teacher = uniqueTeacherIds[0];
      } else if (uniqueCourseIds.length === 0) {
        updateData.teacher = null;
      }
      await Student.updateMany(
        { _id: { $in: studentIds } },
        { $set: updateData }
      );
    }

    res.json({
      success: true,
      message: `ኮርሶች ለ${studentIds.length} ተማሪዎች በተሳካ ሁኔታ ተመድበዋል (Courses assigned successfully to ${studentIds.length} student(s))`,
      count: studentIds.length
    });
  } catch (err) {
    console.error('Bulk assign courses error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ---------- Bulk Assign Teacher to Multiple Students ----------
router.post('/bulk-assign-teacher', protect, authorize('admin', 'superadmin'), async (req, res) => {
  try {
    const { studentIds, teacherId, mode = 'set' } = req.body;
    if (!studentIds || !Array.isArray(studentIds) || studentIds.length === 0) {
      return res.status(400).json({ success: false, message: 'studentIds array is required and cannot be empty' });
    }
    if (!teacherId) {
      return res.status(400).json({ success: false, message: 'teacherId is required' });
    }

    let targetUserId = null;
    // 1. Check if teacherId is a User ID
    try {
      const userDoc = await User.findById(teacherId);
      if (userDoc) {
        targetUserId = userDoc._id;
      }
    } catch (e) {}

    // 2. If not, resolve from Teacher document
    if (!targetUserId) {
      const Teacher = require('../../models/Teacher');
      let teacherDoc = null;
      try { teacherDoc = await Teacher.findById(teacherId); } catch (e) {}
      if (!teacherDoc) {
        try { teacherDoc = await Teacher.findOne({ teacherId }); } catch (e) {}
      }
      if (teacherDoc) {
        targetUserId = teacherDoc.userId || teacherDoc._id;
      }
    }

    if (!targetUserId) {
      return res.status(400).json({ success: false, message: 'Teacher not found' });
    }

    if (mode === 'append') {
      await Student.updateMany(
        { _id: { $in: studentIds } },
        {
          $set: { teacher: targetUserId },
          $addToSet: { teachers: targetUserId }
        }
      );
    } else {
      await Student.updateMany(
        { _id: { $in: studentIds } },
        {
          $set: {
            teacher: targetUserId,
            teachers: [targetUserId]
          }
        }
      );
    }

    res.json({
      success: true,
      message: `መምህር ለ${studentIds.length} ተማሪዎች በተሳካ ሁኔታ ተመድቧል (Teacher assigned successfully to ${studentIds.length} student(s))`,
      count: studentIds.length
    });
  } catch (err) {
    console.error('Bulk assign teacher error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ---------- Assign teacher to student ----------
router.put('/:id/assign-teacher', protect, authorize('admin', 'superadmin'), async (req, res) => {
  try {
    const { teacherId } = req.body;
    const studentId = req.params.id;

    if (!teacherId) {
      return res.status(400).json({ success: false, message: 'Teacher ID required' });
    }

    if (!mongoose.Types.ObjectId.isValid(studentId)) {
      return res.status(400).json({ success: false, message: 'Invalid student ID format' });
    }

    let targetUserId = null;

    // 1. Check if teacherId is a User ID
    try {
      const userDoc = await User.findById(teacherId);
      if (userDoc) {
        targetUserId = userDoc._id;
      }
    } catch (e) {}

    // 2. If not, resolve from Teacher document
    if (!targetUserId) {
      const Teacher = require('../../models/Teacher');
      let teacherDoc = null;
      try { teacherDoc = await Teacher.findById(teacherId); } catch (e) {}
      if (!teacherDoc) {
        try { teacherDoc = await Teacher.findOne({ teacherId }); } catch (e) {}
      }
      if (teacherDoc) {
        targetUserId = teacherDoc.userId || teacherDoc._id;
      }
    }

    if (!targetUserId) {
      return res.status(400).json({ success: false, message: 'መምህር አልተገኘም (Teacher not found)' });
    }

    const student = await Student.findByIdAndUpdate(
      studentId,
      { teacher: targetUserId },
      { new: true }
    ).populate('teacher', 'fullName email phone');

    if (!student) return res.status(404).json({ success: false, message: 'Student not found' });

    res.json({ success: true, student, message: 'መምህር በተሳካ ሁኔታ ተመድቧል' });
  } catch (err) {
    console.error('Assign teacher error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ---------- Assign courses (replace entire list) ----------
router.put('/:id/assign-courses', protect, authorize('admin'), async (req, res) => {
  try {
    const { courseIds } = req.body;
    if (!courseIds || !Array.isArray(courseIds)) {
      return res.status(400).json({ success: false, message: 'courseIds array required' });
    }

    // Deduplicate course IDs to guarantee no course is assigned twice
    const uniqueCourseIds = [...new Set(courseIds.map(id => id ? String(id) : null).filter(Boolean))];

    const EducationCourse = require('../../models/education/Course');
    const validCourses = await EducationCourse.find({ _id: { $in: uniqueCourseIds } });
    if (validCourses.length !== uniqueCourseIds.length) {
      return res.status(400).json({ success: false, message: 'Some course IDs are invalid' });
    }

    // Automatically derive student teachers list from course-level teachers
    const courseTeacherIds = validCourses
      .map(c => c.teacher ? String(c.teacher) : null)
      .filter(Boolean);
    const uniqueTeacherIds = [...new Set(courseTeacherIds)];

    const updateFields = {
      courses: uniqueCourseIds,
      teachers: uniqueTeacherIds,
    };
    if (uniqueTeacherIds.length > 0) {
      updateFields.teacher = uniqueTeacherIds[0];
    }

    const student = await Student.findByIdAndUpdate(
      req.params.id,
      updateFields,
      { new: true }
    )
    .populate('userId', 'email fullName')
    .populate('teacher', 'fullName email phone')
    .populate('teachers', 'fullName email phone')
    .populate({
      path: 'courses',
      select: 'name grade code teacher shift dayOfWeek startTime endTime',
      populate: { path: 'teacher', select: 'fullName email phone' }
    });

    if (!student) return res.status(404).json({ success: false, message: 'Student not found' });

    res.json({ success: true, message: 'Courses assigned successfully', student });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ---------- Add a single course (optional) ----------
router.put('/:id/add-course', protect, authorize('admin'), async (req, res) => {
  try {
    const { courseId } = req.body;
    if (!courseId) return res.status(400).json({ success: false, message: 'Course ID required' });

    const EducationCourse = require('../../models/education/Course');
    const course = await EducationCourse.findById(courseId);
    if (!course) return res.status(400).json({ success: false, message: 'Course not found' });

    const student = await Student.findById(req.params.id);
    if (!student) return res.status(404).json({ success: false, message: 'Student not found' });

    // Validate duplicate course assignment
    if (student.courses && student.courses.some(c => String(c?._id || c) === String(courseId))) {
      return res.status(400).json({
        success: false,
        message: `ይህ ኮርስ ("${course.name}") ቀድሞውኑ ለተማሪው ተመድቧል (This course is already assigned to the student).`
      });
    }

    student.courses.push(courseId);
    await student.save();

    const populated = await Student.findById(student._id).populate({
      path: 'courses',
      populate: { path: 'teacher', select: 'fullName email' }
    });

    res.json({ success: true, message: 'Course added successfully', student: populated });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ---------- Get Single Student by ID ----------
router.get('/:id', protect, authorize('admin'), async (req, res) => {
  try {
    const student = await Student.findById(req.params.id)
      .populate('userId', 'email fullName phone status')
      .populate('teacher', 'fullName email phone')
      .populate('courses', 'name grade description');

    if (!student) {
      return res.status(404).json({ success: false, message: 'Student not found' });
    }

    const studentObj = student.toObject({ virtuals: true });
    studentObj.phone = studentObj.studentPhone || studentObj.phone || studentObj.userId?.phone || '';
    studentObj.studentPhone = studentObj.studentPhone || studentObj.phone || studentObj.userId?.phone || '';

    res.json({ success: true, student: studentObj });
  } catch (err) {
    console.error('Get student error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ---------- Update Student ----------
router.put('/:id', protect, authorize('admin'), async (req, res) => {
  try {
    const {
      studentId, batch, registrationNumber,
      firstName, middleName, lastName, christianName, dob, grade, address, phone, studentPhone, contactPhone,
      educationLevel, profession, gender, studentType,
      age, subcity, woreda, kebele, shift,
      hasConfessionFather, confessionFatherName, confessionFatherPhone,
      photoUrl, emergencyContactPhoto,
      emergencyFirstName, emergencyMiddleName, emergencyLastName,
      relationship, emergencyPhone, emergencyEmail, emergencyAddress,
      contactEmail, contactAddress
    } = req.body;

    const student = await Student.findById(req.params.id);
    if (!student) {
      return res.status(404).json({ success: false, message: 'Student not found' });
    }

    if (studentId !== undefined && studentId.trim() && studentId.trim() !== student.studentId) {
      const trimmedId = studentId.trim();
      const existingConflict = await Student.findOne({ studentId: trimmedId, _id: { $ne: student._id } });
      if (existingConflict) {
        return res.status(400).json({ success: false, message: `ተማሪ መለያ (${trimmedId}) ቀድሞውኑ ለሌላ ተማሪ ተመዝግቧል።` });
      }
      student.studentId = trimmedId;
      if (student.userId) {
        await User.updateOne({ _id: student.userId }, { $set: { studentId: trimmedId } }).catch(() => {});
      }
    }

    if (batch !== undefined) student.batch = batch ? batch.trim() : null;
    if (registrationNumber !== undefined) student.registrationNumber = registrationNumber.trim();
    if (firstName !== undefined) student.firstName = firstName.trim();
    if (middleName !== undefined) student.middleName = middleName.trim();
    if (lastName !== undefined) student.lastName = lastName.trim();
    if (christianName !== undefined) student.christianName = christianName.trim();
    if (dob !== undefined) student.dob = dob;
    if (age !== undefined) student.age = age ? Number(age) : undefined;
    if (subcity !== undefined) student.subcity = subcity;
    if (woreda !== undefined) student.woreda = woreda;
    if (kebele !== undefined) student.kebele = kebele;
    if (shift !== undefined) {
      const oldShiftNorm = /night|ማታ/i.test(String(student.shift || '')) ? 'night' : (student.shift ? 'weekend' : '');
      const newShiftNorm = /night|ማታ/i.test(String(shift || '')) ? 'night' : (shift ? 'weekend' : '');
      if (oldShiftNorm && newShiftNorm && oldShiftNorm !== newShiftNorm) {
        student.previousShift = student.shift;
        student.shiftChangedAt = new Date();
      }
      student.shift = shift;
    }
    if (grade !== undefined) student.grade = grade.trim();
    if (address !== undefined) student.address = address;
    if (educationLevel !== undefined) student.educationLevel = educationLevel;
    if (profession !== undefined) student.profession = profession;
    if (gender !== undefined) student.gender = gender;
    if (studentType !== undefined) student.studentType = studentType;

    if (hasConfessionFather !== undefined) {
      student.hasConfessionFather = Boolean(
        hasConfessionFather === true ||
        hasConfessionFather === 'true' ||
        hasConfessionFather === 'yes'
      );
    }
    if (confessionFatherName !== undefined) student.confessionFatherName = confessionFatherName.trim();
    if (confessionFatherPhone !== undefined) student.confessionFatherPhone = confessionFatherPhone.trim();
    if (photoUrl !== undefined) student.photoUrl = photoUrl.trim();
    if (emergencyContactPhoto !== undefined) student.emergencyContactPhoto = emergencyContactPhoto.trim();

    const phoneValue = studentPhone || phone;
    if (phoneValue !== undefined) student.studentPhone = phoneValue;

    const ePhone = emergencyPhone || contactPhone || student.emergencyPhone || student.parentPhone;
    const eEmail = emergencyEmail || contactEmail || student.emergencyEmail || student.parentEmail;
    const eAddr = emergencyAddress || contactAddress || student.emergencyAddress || student.contactAddress;
    const eFirst = emergencyFirstName || student.emergencyFirstName || student.parentName;
    const eMiddle = emergencyMiddleName !== undefined ? emergencyMiddleName : student.emergencyMiddleName;
    const eLast = emergencyLastName !== undefined ? emergencyLastName : student.emergencyLastName;
    const eRel = relationship || student.relationship;

    if (emergencyFirstName !== undefined) student.emergencyFirstName = emergencyFirstName;
    if (emergencyMiddleName !== undefined) student.emergencyMiddleName = emergencyMiddleName;
    if (emergencyLastName !== undefined) student.emergencyLastName = emergencyLastName;
    if (relationship !== undefined) student.relationship = relationship;
    if (emergencyPhone !== undefined) student.emergencyPhone = emergencyPhone;
    if (emergencyEmail !== undefined) student.emergencyEmail = emergencyEmail;
    if (emergencyAddress !== undefined) student.emergencyAddress = emergencyAddress;

    student.parentName = eFirst;
    student.parentPhone = ePhone;
    student.parentEmail = eEmail;
    student.contactPhone = ePhone;
    student.contactEmail = eEmail;
    student.contactAddress = eAddr;

    await student.save();

    if (firstName || middleName || lastName || studentPhone || phone) {
      const updateUserData = {};
      if (firstName || middleName || lastName) {
        updateUserData.fullName = [student.firstName, student.middleName, student.lastName].filter(Boolean).join(' ');
      }
      if (studentPhone || phone) {
        updateUserData.phone = (studentPhone || phone).trim();
      }
      if (student.userId) {
        await User.findByIdAndUpdate(student.userId, updateUserData);
      }
    }

    const updatedPopulated = await Student.findById(student._id)
      .populate('userId', 'email fullName phone status')
      .populate('teacher', 'fullName email phone')
      .populate('courses', 'name grade description');

    const resultObj = updatedPopulated.toObject({ virtuals: true });
    resultObj.phone = resultObj.studentPhone || resultObj.phone || resultObj.userId?.phone || '';
    resultObj.studentPhone = resultObj.studentPhone || resultObj.phone || resultObj.userId?.phone || '';

    res.json({
      success: true,
      message: 'Student updated successfully',
      student: resultObj
    });
  } catch (err) {
    console.error('Update student error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ---------- Toggle Student Account Status (Disable / Enable) ----------
router.put('/:id/status', protect, authorize('admin'), async (req, res) => {
  try {
    const { status } = req.body; // 'disabled' or 'approved'/'active'
    const student = await Student.findById(req.params.id);
    if (!student) {
      return res.status(404).json({ success: false, message: 'Student not found' });
    }

    if (student.userId) {
      const user = await User.findById(student.userId);
      if (user) {
        user.status = status === 'disabled' ? 'disabled' : 'approved';
        await user.save({ validateBeforeSave: false });
      }
    }

    res.json({
      success: true,
      message: status === 'disabled' ? 'የተማሪው አካውንት ታግዷል/ተዘግቷል (Student account deactivated)' : 'የተማሪው አካውንት ነቅቷል (Student account activated)',
      status: status === 'disabled' ? 'disabled' : 'approved',
    });
  } catch (err) {
    console.error('Toggle student status error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ---------- Delete Student ----------
// ✅ Added missing route
router.delete('/:id', protect, authorize('admin'), async (req, res) => {
  try {
    const student = await Student.findById(req.params.id);
    if (!student) {
      return res.status(404).json({ success: false, message: 'Student not found' });
    }

    await User.findByIdAndDelete(student.userId);
    await Student.findByIdAndDelete(req.params.id);

    res.json({ success: true, message: 'Student deleted successfully' });
  } catch (err) {
    console.error('Delete student error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});


// Temporary debug route – remove after testing
router.get('/debug/raw', protect, authorize('admin'), async (req, res) => {
  try {
    const mongoose = require('mongoose');
    const db = mongoose.connection.db;
    
    // Count using native driver
    const count = await db.collection('students').countDocuments({});
    const sample = await db.collection('students').find({}).limit(2).toArray();
    
    res.json({ 
      collectionName: 'students', 
      count, 
      sample,
      dbName: db.databaseName 
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;