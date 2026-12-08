import express from 'express';
import {
  exportUserData,
  deleteUserAccount,
  updateNominee,
  updateConsentPreferences,
  submitGrievance,
  getGrievanceStatus,
  getAdminGrievances,
  updateAdminGrievance,
  getAdminAuditLogs,
} from '../controllers/privacy.controller.js';
import userAuth from '../middleware/userAuth.middleware.js';
import optionalUserAuth from '../middleware/optionalUserAuth.middleware.js';
import adminAuth from '../middleware/adminAuth.middleware.js';

const router = express.Router();

// Data Principal Rights (DPDP Act, 2023)
router.get('/export-data', userAuth, exportUserData); // Section 11 - Right to access information
router.post('/delete-account', userAuth, deleteUserAccount); // Section 12(3) - Right to erasure
router.put('/nominee', userAuth, updateNominee); // Section 14 - Right to nominate
router.put('/consent', userAuth, updateConsentPreferences); // Section 6(4) - Consent management

// Grievance Redressal (DPDP Act, 2023 - Section 13)
router.post('/grievance', optionalUserAuth, submitGrievance);
router.get('/grievance/:ticketId', getGrievanceStatus);

// Admin Compliance & Oversight
router.get('/admin/grievances', adminAuth, getAdminGrievances);
router.patch('/admin/grievances/:id', adminAuth, updateAdminGrievance);
router.get('/admin/audit-logs', adminAuth, getAdminAuditLogs);

export default router;
