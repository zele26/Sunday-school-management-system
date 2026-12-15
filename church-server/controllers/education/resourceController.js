// church-server/controllers/education/resourceController.js
const Resource = require('../../models/education/Resource');
const Course = require('../../models/education/Course');
const Student = require('../../models/Student');
const Teacher = require('../../models/Teacher');

// ---------- Teacher: Create Resource ----------
exports.createResource = async (req, res) => {
  try {
    const {
      title,
      description,
      course,
      resourceType,
      fileUrl,
      externalLink,
      audience = 'Course',
      targetGrade,
      targetStudents = [],
    } = req.body;

    // Validate required fields
    if (!title || !resourceType) {
      return res.status(400).json({ message: 'Title and resource type are required' });
    }

    const isAdminOrSuperAdmin =
      req.user.role === 'admin' || req.user.role === 'superadmin';

    if (!isAdminOrSuperAdmin && !course) {
      return res.status(400).json({ message: 'Course is required for teacher resources' });
    }
    if (audience === 'Course' && !course) {
      return res.status(400).json({ message: 'Course is required for course resources' });
    }
    if (audience === 'Grade' && !targetGrade) {
      return res.status(400).json({ message: 'Target grade is required' });
    }
    if (audience === 'Student' && (!Array.isArray(targetStudents) || targetStudents.length === 0)) {
      return res.status(400).json({ message: 'At least one target student is required' });
    }

    // Check if the course exists and belongs to this teacher (or admin)
    if (req.user.role === 'teacher') {
      const teacherDoc = await Teacher.findOne({ userId: req.user._id }).select('_id');
      const teacherIds = [req.user._id];
      if (teacherDoc) teacherIds.push(teacherDoc._id);

      const found = await Course.findOne({
        _id: course,
        $or: [
          { teacher: { $in: teacherIds } },
          { instructors: { $in: teacherIds } },
        ],
      });
      if (!found) {
        return res.status(403).json({ message: 'You can only add resources to your courses' });
      }
    }

    const canAutoApprove = req.user.role === 'admin' || req.user.role === 'superadmin';
    const resource = await Resource.create({
      title,
      description,
      course,
      resourceType,
      audience,
      targetGrade: audience === 'Grade' ? targetGrade : '',
      targetStudents: audience === 'Student' ? targetStudents : [],
      fileUrl: fileUrl || '',
      externalLink: externalLink || '',
      uploadedBy: req.user._id,
      status: canAutoApprove ? 'Approved' : 'Pending',
      approvedBy: canAutoApprove ? req.user._id : undefined,
      approvedAt: canAutoApprove ? new Date() : undefined,
    });

    // Populate for response
    await resource.populate('course', 'name grade');
    await resource.populate('uploadedBy', 'fullName email');
    await resource.populate('targetStudents', 'firstName middleName lastName studentId grade');

    res.status(201).json({
      success: true,
      message: canAutoApprove ? 'Resource created successfully' : 'Resource submitted for admin approval',
      resource,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ---------- Teacher: Get My Resources ----------
exports.getMyResources = async (req, res) => {
  try {
    const resources = await Resource.find({ uploadedBy: req.user._id })
      .populate('course', 'name')
      .populate('uploadedBy', 'fullName email')
      .populate('approvedBy', 'fullName email')
      .populate('targetStudents', 'firstName middleName lastName studentId grade')
      .sort({ uploadDate: -1 });

    res.json(resources);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ---------- Teacher / Admin: Update Resource ----------
exports.updateResource = async (req, res) => {
  try {
    const resource = await Resource.findById(req.params.id);
    if (!resource) return res.status(404).json({ message: 'Resource not found' });

    if (req.user.role !== 'admin' && resource.uploadedBy.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not authorized to update this resource' });
    }

    const updated = await Resource.findByIdAndUpdate(
      req.params.id,
      { ...req.body, status: req.user.role === 'admin' ? req.body.status || resource.status : 'Pending' },
      { new: true }
    ).populate('course', 'name');

    res.json(updated);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ---------- Teacher / Admin: Delete Resource ----------
exports.deleteResource = async (req, res) => {
  try {
    const resource = await Resource.findById(req.params.id);
    if (!resource) return res.status(404).json({ message: 'Resource not found' });

    if (req.user.role !== 'admin' && resource.uploadedBy.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not authorized to delete this resource' });
    }

    await Resource.findByIdAndDelete(req.params.id);
    res.json({ success: true, message: 'Resource deleted successfully' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ---------- Admin: Get All Resources ----------
exports.getAllResourcesForAdmin = async (req, res) => {
  try {
    const filter = {};
    if (req.query.status && ['Pending', 'Approved', 'Rejected'].includes(req.query.status)) {
      filter.status = req.query.status;
    }

    const resources = await Resource.find(filter)
      .populate('course', 'name')
      .populate('uploadedBy', 'fullName email')
      .populate('approvedBy', 'fullName email')
      .populate('targetStudents', 'firstName middleName lastName studentId grade')
      .sort({ uploadDate: -1 });

    res.json(resources);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ---------- Admin: Approve / Reject Resource ----------
exports.approveResource = async (req, res) => {
  try {
    const { status, action, rejectionReason } = req.body;
    const resolvedStatus = status || (action === 'approve' ? 'Approved' : action === 'reject' ? 'Rejected' : undefined);
    if (!['Approved', 'Rejected'].includes(resolvedStatus)) {
      return res.status(400).json({ message: 'Status must be Approved or Rejected' });
    }

    const updateData = {
      status: resolvedStatus,
      approvedBy: req.user._id,
      approvedAt: new Date(),
    };
    if (resolvedStatus === 'Rejected') {
      updateData.rejectionReason = rejectionReason || 'No reason provided';
    }

    const resource = await Resource.findByIdAndUpdate(req.params.id, updateData, { new: true })
      .populate('course', 'name')
      .populate('uploadedBy', 'fullName email')
      .populate('approvedBy', 'fullName email');

    if (!resource) return res.status(404).json({ message: 'Resource not found' });

    res.json({ success: true, message: `Resource ${resolvedStatus.toLowerCase()} successfully`, resource });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ---------- Student: Get Resources for enrolled courses ----------
exports.getStudentResources = async (req, res) => {
  try {
    const student = await Student.findOne({ userId: req.user._id });
    if (!student) return res.status(404).json({ message: 'Student profile not found' });

    const resources = await Resource.find({
      status: 'Approved',
      visibility: 'Published',
      $or: [
        { audience: 'All' },
        { audience: 'Course', course: { $in: student.courses } },
        { audience: 'Grade', targetGrade: student.grade },
        { audience: 'Student', targetStudents: student._id },
        { audience: { $exists: false }, course: { $in: student.courses } },
        { audience: null, course: { $in: student.courses } },
      ],
    })
      .populate('course', 'name')
      .populate('uploadedBy', 'fullName')
      .sort({ uploadDate: -1 });

    res.json(resources);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
