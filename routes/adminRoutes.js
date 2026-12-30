const express = require('express');
const router = express.Router();
const AdminController = require('../controllers/adminController');
const { requireAdmin, requireRole } = require('../middleware/authMiddleware');
const { loginLimiter } = require('../middleware/rateLimiter');

// Admin Auth Routes
router.post('/login', loginLimiter, AdminController.login);
router.post('/logout', AdminController.logout);
router.post('/forgot-password', loginLimiter, AdminController.forgotPassword);
router.post('/reset-password', loginLimiter, AdminController.resetPassword);
router.get('/session', AdminController.getSessionStatus);

// Read-only Stats & Directory (All authenticated roles: super_admin, coordinator)
router.get('/stats', requireAdmin, AdminController.getStats);
router.get('/donors', requireAdmin, AdminController.getDonors);
router.get('/donors/:id', requireAdmin, AdminController.getDonorById);
router.get('/logs', requireAdmin, AdminController.getActivityLogs);

// Coordinator & Super Admin Mutations
router.post('/donors', requireAdmin, requireRole('super_admin', 'coordinator'), AdminController.createDonor);
router.put('/donors/:id', requireAdmin, requireRole('super_admin', 'coordinator'), AdminController.updateDonor);
router.patch('/donors/:id/status', requireAdmin, requireRole('super_admin', 'coordinator'), AdminController.updateDonorStatus);
router.post('/donors/bulk', requireAdmin, requireRole('super_admin', 'coordinator'), AdminController.bulkAction);
router.post('/donors/:id/history', requireAdmin, requireRole('super_admin', 'coordinator'), AdminController.addDonationHistory);
router.get('/export', requireAdmin, requireRole('super_admin', 'coordinator'), AdminController.exportDonors);

// Super Admin Only (Soft delete & team role management)
router.delete('/donors/:id', requireAdmin, requireRole('super_admin'), AdminController.deleteDonor);
router.get('/users', requireAdmin, requireRole('super_admin'), AdminController.listUsers);
router.post('/users', requireAdmin, requireRole('super_admin'), AdminController.createUser);
router.put('/users/:id', requireAdmin, requireRole('super_admin'), AdminController.updateUser);
router.patch('/users/:id/role', requireAdmin, requireRole('super_admin'), AdminController.updateUserRole);
router.delete('/users/:id', requireAdmin, requireRole('super_admin'), AdminController.deleteUser);

module.exports = router;
