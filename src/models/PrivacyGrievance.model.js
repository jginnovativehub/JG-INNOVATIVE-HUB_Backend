import mongoose from 'mongoose';

/**
 * PrivacyGrievance Model
 * Digital Personal Data Protection Act, 2023 (Section 13 - Right of Grievance Redressal
 * and Section 8(10) - Obligation of Data Fiduciary to have effective grievance redressal mechanism).
 */
const privacyGrievanceSchema = new mongoose.Schema(
  {
    ticketId: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: false,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    phone: {
      type: String,
      trim: true,
    },
    category: {
      type: String,
      required: true,
      enum: [
        'access_request',
        'correction_updating',
        'erasure_deletion',
        'consent_withdrawal',
        'unauthorized_processing',
        'data_breach_inquiry',
        'marketing_opt_out',
        'nomination_inquiry',
        'other',
      ],
      default: 'other',
    },
    subject: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ['submitted', 'in_review', 'resolved', 'escalated'],
      default: 'submitted',
      index: true,
    },
    resolutionNotes: {
      type: String,
      trim: true,
    },
    resolvedBy: {
      type: String,
      trim: true,
    },
    resolvedAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  }
);

const PrivacyGrievance = mongoose.model('PrivacyGrievance', privacyGrievanceSchema);

export default PrivacyGrievance;
