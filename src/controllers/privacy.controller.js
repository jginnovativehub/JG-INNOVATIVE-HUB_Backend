import crypto from 'crypto';
import User from '../models/User.model.js';
import PendingUser from '../models/PendingUser.model.js';
import Order from '../models/Order.model.js';
import Cart from '../models/Cart.model.js';
import Review from '../models/Review.model.js';
import Workshop from '../models/Workshop.model.js';
import Internship from '../models/Internship.model.js';
import ProjectBooking from '../models/ProjectBooking.model.js';
import ConsultationBooking from '../models/ConsultationBooking.model.js';
import PrivacyAuditLog from '../models/PrivacyAuditLog.model.js';
import PrivacyGrievance from '../models/PrivacyGrievance.model.js';
import { sendContactEmail } from '../utils/mailer.js';

/**
 * DPDP Act, 2023 - Section 11
 * Right to Access Information about Personal Data
 */
export const exportUserData = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const user = await User.findById(userId).select('-password -resetPasswordToken -resetPasswordExpires -emailVerifyToken -emailVerifyExpires');
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    // Retrieve associated data across services
    const [orders, reviews, workshops, internships, projectBookings, consultationBookings] = await Promise.all([
      Order.find({ customerId: user._id }).lean(),
      Review.find({ user: user._id }).lean(),
      Workshop.find({ 'enrolledUsers.userId': user._id }).select('title category level startDate endDate').lean(),
      Internship.find({ studentId: user._id }).lean(),
      ProjectBooking.find({ user: user._id }).lean(),
      ConsultationBooking.find({ email: user.email }).lean(),
    ]);

    const exportPayload = {
      complianceFramework: 'Digital Personal Data Protection Act, 2023 (DPDP Act, India)',
      exportedAt: new Date().toISOString(),
      dataPrincipal: {
        id: user._id,
        name: user.name,
        email: user.email,
        mobile: user.mobile,
        mobileVerified: user.mobileVerified,
        role: user.role,
        accountCreatedAt: user.createdAt,
        lastProfileUpdate: user.updatedAt,
      },
      profileAttributes: {
        bio: user.bio,
        expertise: user.expertise,
        education: user.education,
        socials: user.socials,
        savedAddresses: user.addresses,
      },
      consentRegistry: {
        statutoryConsent: user.consent || { accepted: true, policyVersion: 'DPDP-2023-v1.0' },
        nomineeDetails: user.nominee || { note: 'No nominee registered under Section 14' },
      },
      orderHistorySummary: orders.map((o) => ({
        orderId: o._id,
        orderNumber: o.orderNumber,
        status: o.status,
        orderDate: o.createdAt,
        totalAmount: o.totalAmount,
        paymentStatus: o.paymentStatus,
        shippingAddress: o.shippingAddress,
        itemsCount: o.items?.length || 0,
      })),
      academicAndConsultingEngagements: {
        enrolledWorkshops: workshops.map((w) => ({ title: w.title, category: w.category, startDate: w.startDate })),
        internshipApplications: internships.map((i) => ({ tier: i.tier, status: i.status, category: i.category, date: i.createdAt })),
        projectBookings: projectBookings.map((p) => ({ productName: p.productName, status: p.status, processStage: p.processStage })),
        consultationsCount: consultationBookings.length,
      },
      communityActivity: {
        reviewsCount: reviews.length,
      },
      thirdPartyDataProcessors: [
        {
          processorName: 'Razorpay Software Private Limited',
          purpose: 'Payment gateway integration, payment tokenization, and settlement processing',
          jurisdiction: 'India',
        },
        {
          processorName: 'Brevo (Sendinblue) / Native SMTP',
          purpose: 'Transactional email, account verification, and order notification delivery',
          jurisdiction: 'India & European Union',
        },
        {
          processorName: 'Cloudinary Inc.',
          purpose: 'Secure encrypted storage of profile pictures and uploaded project assets',
          jurisdiction: 'Global / Multi-region CDN',
        },
        {
          processorName: 'Logistics & Courier Delivery Partners (Shiprocket / Delhivery)',
          purpose: 'Physical shipment, tracking, and doorstep fulfillment of e-shop hardware orders',
          jurisdiction: 'India',
        },
      ],
      grievanceRedressal: {
        officer: 'Data Protection & Grievance Officer, JG Innovative Hub Pvt. Ltd.',
        email: 'grievance@innovative-hub.com',
        phone: '+91 7008999645',
        slaAcknowledgment: 'Within 48 hours',
        slaResolution: 'Within 30 calendar days',
        statutoryAppealsAuthority: 'Data Protection Board of India (DPBI)',
      },
    };

    // Log the audit event
    await PrivacyAuditLog.create({
      userId: user._id,
      email: user.email,
      action: 'DATA_EXPORT_REQUESTED',
      details: { exportTimestamp: new Date(), ip: req.ip },
      ipAddress: req.ip || req.connection?.remoteAddress,
      userAgent: req.headers['user-agent'],
    });

    res.json({
      success: true,
      message: 'Personal data archive compiled successfully.',
      data: exportPayload,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * DPDP Act, 2023 - Section 12(3)
 * Right to Erasure / Account Deletion ("Right to be Forgotten")
 */
export const deleteUserAccount = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const { password, reason } = req.body || {};

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    // If user registered with email and has a password, verify password
    if (user.authProvider === 'email' && user.password) {
      if (!password) {
        return res.status(400).json({
          success: false,
          message: 'Password confirmation is required to permanently delete your account.',
        });
      }
      const isMatch = await user.comparePassword(password);
      if (!isMatch) {
        return res.status(401).json({
          success: false,
          message: 'Incorrect password. Account deletion aborted.',
        });
      }
    }

    // Check for active undelivered orders
    const activeOrders = await Order.find({
      customerId: user._id,
      status: { $in: ['Pending', 'Processing', 'Dispatched'] },
    });

    if (activeOrders.length > 0) {
      return res.status(400).json({
        success: false,
        message:
          'Cannot delete account while you have active, in-transit orders. Please wait until deliveries are completed or cancelled before requesting erasure.',
      });
    }

    // Audit log before purging personal identity
    await PrivacyAuditLog.create({
      userId: user._id,
      email: user.email,
      action: 'DATA_ERASURE_REQUESTED',
      details: {
        reason: reason || 'User requested account erasure under DPDP Act Section 12(3)',
        requestedAt: new Date(),
      },
      ipAddress: req.ip || req.connection?.remoteAddress,
      userAgent: req.headers['user-agent'],
    });

    // Anonymize completed/cancelled orders for GST and statutory tax retention
    // (Complies with DPDP Act Section 8(7) exception for records required by Indian financial law)
    await Order.updateMany(
      { customerId: user._id },
      {
        $set: {
          customerName: '[Deleted User - DPDP Act]',
          customerEmail: 'deleted-user@innovative-hub.invalid',
          customerPhone: '0000000000',
          'shippingAddress.fullName': '[Deleted User]',
          'shippingAddress.phone': '0000000000',
          'shippingAddress.street': '[Redacted per DPDP Erasure]',
          'shippingAddress.addressLine1': '[Redacted per DPDP Erasure]',
        },
      }
    );

    // Delete or anonymize non-statutory records
    await Cart.deleteMany({ user: user._id });
    await Internship.updateMany(
      { studentId: user._id },
      { $set: { name: '[Deleted Applicant]', email: 'deleted@invalid', mobile: '0000000000', resumeUrl: '' } }
    );
    await ProjectBooking.updateMany(
      { user: user._id },
      { $set: { name: '[Deleted User]', email: 'deleted@invalid', phone: '0000000000', attachments: [] } }
    );

    // Delete the user record and any pending verification entries
    if (user.email) {
      await PendingUser.deleteMany({ email: user.email.toLowerCase() });
    }
    await user.deleteOne();

    res.json({
      success: true,
      message: 'Your account and personal data have been permanently deleted in accordance with the DPDP Act, 2023.',
    });
  } catch (error) {
    next(error);
  }
};

/**
 * DPDP Act, 2023 - Section 14
 * Right to Nominate
 */
export const updateNominee = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const { name, relationship, contact, email } = req.body || {};

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    user.nominee = {
      name: String(name || '').trim(),
      relationship: String(relationship || '').trim(),
      contact: String(contact || '').trim(),
      email: String(email || '').trim().toLowerCase(),
    };

    await user.save();

    await PrivacyAuditLog.create({
      userId: user._id,
      email: user.email,
      action: 'NOMINEE_UPDATED',
      details: { nomineeName: user.nominee.name, relationship: user.nominee.relationship },
      ipAddress: req.ip || req.connection?.remoteAddress,
      userAgent: req.headers['user-agent'],
    });

    res.json({
      success: true,
      message: 'Nominee updated successfully under DPDP Act Section 14.',
      data: user.nominee,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * DPDP Act, 2023 - Section 6(4)
 * Consent Withdrawal & Preferences Management
 */
export const updateConsentPreferences = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const { marketingConsent, withdrawNonEssential } = req.body || {};

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    if (marketingConsent !== undefined) {
      user.consent.marketingConsent = Boolean(marketingConsent);
    }

    if (withdrawNonEssential) {
      user.consent.marketingConsent = false;
      user.consent.withdrawnAt = new Date();
    }

    await user.save();

    await PrivacyAuditLog.create({
      userId: user._id,
      email: user.email,
      action: withdrawNonEssential ? 'CONSENT_WITHDRAWN' : 'CONSENT_GIVEN',
      details: { consentState: user.consent },
      ipAddress: req.ip || req.connection?.remoteAddress,
      userAgent: req.headers['user-agent'],
    });

    res.json({
      success: true,
      message: 'Privacy and consent preferences updated.',
      data: user.consent,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * DPDP Act, 2023 - Section 13 & Section 8(9), 8(10)
 * Right of Grievance Redressal
 */
export const submitGrievance = async (req, res, next) => {
  try {
    const { name, email, phone, category, subject, description } = req.body || {};

    if (!name || !email || !subject || !description) {
      return res.status(400).json({
        success: false,
        message: 'Name, email, subject, and description are required.',
      });
    }

    const ticketId = `DPDP-GR-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    const grievance = await PrivacyGrievance.create({
      ticketId,
      userId: req.user?._id || null,
      name: String(name).trim(),
      email: String(email).trim().toLowerCase(),
      phone: phone ? String(phone).trim() : '',
      category: category || 'other',
      subject: String(subject).trim(),
      description: String(description).trim(),
      status: 'submitted',
    });

    await PrivacyAuditLog.create({
      userId: req.user?._id || null,
      email: grievance.email,
      action: 'GRIEVANCE_FILED',
      details: { ticketId, category: grievance.category, subject: grievance.subject },
      ipAddress: req.ip || req.connection?.remoteAddress,
      userAgent: req.headers['user-agent'],
    });

    // Inform Grievance Officer
    try {
      const officerEmail = process.env.GRIEVANCE_OFFICER_EMAIL || process.env.CONTACT_RECEIVER_EMAIL || 'admin@inovative-hub.com';
      await sendContactEmail({
        toEmail: officerEmail,
        fromName: grievance.name,
        fromEmail: grievance.email,
        subject: `[DPDP Grievance ${ticketId}] ${grievance.subject}`,
        message: `New DPDP Act Grievance Registered:\nTicket: ${ticketId}\nCategory: ${grievance.category}\nName: ${grievance.name}\nEmail: ${grievance.email}\nPhone: ${grievance.phone || 'N/A'}\n\nDescription:\n${grievance.description}\n\nMandated Response SLA: Acknowledgment within 48h, resolution within 30 days.`,
      });
    } catch (mailErr) {
      console.warn('Grievance officer notification email failed to send:', mailErr.message);
    }

    res.status(201).json({
      success: true,
      message: 'Your privacy grievance has been officially registered.',
      data: {
        ticketId,
        acknowledgmentSla: 'Within 48 hours',
        resolutionSla: 'Within 30 calendar days',
        grievanceEmail: 'grievance@innovative-hub.com',
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * DPDP Act, 2023 - Track grievance status
 */
export const getGrievanceStatus = async (req, res, next) => {
  try {
    const { ticketId } = req.params;
    const grievance = await PrivacyGrievance.findOne({ ticketId: ticketId.toUpperCase() }).select('-__v');
    if (!grievance) {
      return res.status(404).json({ success: false, message: 'Grievance ticket not found' });
    }
    res.json({ success: true, data: grievance });
  } catch (error) {
    next(error);
  }
};

/**
 * Admin: Get all privacy grievances
 */
export const getAdminGrievances = async (req, res, next) => {
  try {
    const grievances = await PrivacyGrievance.find().sort({ createdAt: -1 });
    res.json({ success: true, count: grievances.length, data: grievances });
  } catch (error) {
    next(error);
  }
};

/**
 * Admin: Update grievance status and resolution
 */
export const updateAdminGrievance = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status, resolutionNotes } = req.body;

    const grievance = await PrivacyGrievance.findById(id);
    if (!grievance) {
      return res.status(404).json({ success: false, message: 'Grievance not found' });
    }

    if (status) grievance.status = status;
    if (resolutionNotes) grievance.resolutionNotes = resolutionNotes;
    if (status === 'resolved') {
      grievance.resolvedAt = new Date();
      grievance.resolvedBy = req.admin?.email || 'Admin';
    }

    await grievance.save();

    await PrivacyAuditLog.create({
      action: 'GRIEVANCE_STATUS_UPDATED',
      details: { ticketId: grievance.ticketId, newStatus: grievance.status, resolutionNotes },
      ipAddress: req.ip || req.connection?.remoteAddress,
      userAgent: req.headers['user-agent'],
    });

    res.json({ success: true, message: 'Grievance updated.', data: grievance });
  } catch (error) {
    next(error);
  }
};

/**
 * Admin: Get Privacy Audit Logs for regulatory reporting (DPBI)
 */
export const getAdminAuditLogs = async (req, res, next) => {
  try {
    const { limit = 50, page = 1, action } = req.query;
    const query = {};
    if (action) query.action = action;

    const logs = await PrivacyAuditLog.find(query)
      .sort({ createdAt: -1 })
      .skip((Number(page) - 1) * Number(limit))
      .limit(Number(limit));

    const total = await PrivacyAuditLog.countDocuments(query);

    res.json({
      success: true,
      total,
      page: Number(page),
      pages: Math.ceil(total / Number(limit)),
      data: logs,
    });
  } catch (error) {
    next(error);
  }
};
