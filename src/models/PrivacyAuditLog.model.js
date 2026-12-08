import mongoose from 'mongoose';

/**
 * PrivacyAuditLog Model
 * Mandated under DPDP Act 2023 Section 6 & 8 to demonstrate verifiable consent,
 * log Data Principal requests (Access, Correction, Erasure, Nomination, Grievance),
 * and provide immutable compliance audit trails for the Data Protection Board of India (DPBI).
 */
const privacyAuditLogSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      index: true,
      required: false,
    },
    email: {
      type: String,
      required: false,
      lowercase: true,
      trim: true,
    },
    action: {
      type: String,
      required: true,
      enum: [
        'CONSENT_GIVEN',
        'CONSENT_WITHDRAWN',
        'DATA_ACCESS_REQUESTED',
        'DATA_EXPORT_REQUESTED',
        'DATA_CORRECTION_REQUESTED',
        'DATA_ERASURE_REQUESTED',
        'NOMINEE_UPDATED',
        'GRIEVANCE_FILED',
        'GRIEVANCE_STATUS_UPDATED',
        'SECURITY_BREACH_LOGGED',
      ],
      index: true,
    },
    details: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    ipAddress: {
      type: String,
      trim: true,
    },
    userAgent: {
      type: String,
      trim: true,
    },
  },
  {
    timestamps: true,
  }
);

// Index for audit reporting & compliance verification
privacyAuditLogSchema.index({ action: 1, createdAt: -1 });

const PrivacyAuditLog = mongoose.model('PrivacyAuditLog', privacyAuditLogSchema);

export default PrivacyAuditLog;
