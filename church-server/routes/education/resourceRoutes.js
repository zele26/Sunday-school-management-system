// church-server/routes/education/resourceRoutes.js
const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../../middleware/auth');
const resourceController = require('../../controllers/education/resourceController');

// All routes require authentication
router.use(protect);

// ---------- Teacher & Admin Routes ----------
router.get('/my', authorize('teacher', 'admin', 'superadmin', 'department_admin'), resourceController.getMyResources);
router.post('/bulk', authorize('teacher', 'admin', 'superadmin', 'department_admin'), resourceController.bulkCreateResources);
router.post('/', authorize('teacher', 'admin', 'superadmin', 'department_admin'), resourceController.createResource);
router.put('/:id', authorize('teacher', 'admin', 'superadmin', 'department_admin'), resourceController.updateResource);
router.delete('/:id', authorize('teacher', 'admin', 'superadmin', 'department_admin'), resourceController.deleteResource);
router.post('/:id/notify-telegram', authorize('admin', 'superadmin', 'department_admin'), resourceController.notifyResourceTelegram);

// ---------- Admin Routes ----------
router.get('/admin/all', authorize('admin', 'superadmin', 'department_admin'), resourceController.getAllResourcesForAdmin);
router.put('/admin/approve/:id', authorize('admin', 'superadmin', 'department_admin'), resourceController.approveResource);

// ---------- Student Routes ----------
router.get('/student/my', authorize('student', 'admin', 'superadmin'), resourceController.getStudentResources);

module.exports = router;
