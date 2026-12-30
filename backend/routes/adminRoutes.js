const express = require('express');
const router = express.Router();
const {
  getPlatformTreasury,
  updatePlatformSettings,
  getCopyrightReports,
  resolveCopyrightReport,
  getAllUsers,
  getStats,
  deleteUser,
  getAllBooks,
  deleteAdminBook,
  updateUserRole,
  getAllPayments,
  getCopyrightReviewQueue,
  updateCopyrightStatus,
  getWithdrawals,
  processWithdrawal,
  getAuditLogs,
  exportAuditLogsCsv,
} = require('../controllers/adminController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.use(protect, authorize('ADMIN'));

// Core management
router.get('/users', getAllUsers);
router.put('/users/:id/role', updateUserRole);
router.delete('/users/:id', deleteUser);
router.get('/stats', getStats);
router.get('/books', getAllBooks);
router.delete('/books/:id', deleteAdminBook);
router.get('/payments', getAllPayments);

// Centralized sectioned audit logs
router.get('/audit-logs', getAuditLogs);
router.get('/audit-logs/export', exportAuditLogsCsv);

// Author withdrawal payouts
router.get('/withdrawals', getWithdrawals);
router.put('/withdrawals/:id', processWithdrawal);

// Treasury & Platform Settings (organizational bank accounts + 7% commission)
router.get('/treasury', getPlatformTreasury);
router.put('/treasury', updatePlatformSettings);

// Reader copyright reports (from mobile app readers)
router.get('/copyright-reports', getCopyrightReports);
router.put('/copyright-reports/:id', resolveCopyrightReport);

// Pending books & automated content moderation queue
router.get('/copyright-queue', getCopyrightReviewQueue);
router.get('/pending-books', getCopyrightReviewQueue);
router.put('/books/:id/copyright', updateCopyrightStatus);

module.exports = router;
