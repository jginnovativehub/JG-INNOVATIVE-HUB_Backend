import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { OAuth2Client } from 'google-auth-library';
import User from '../models/User.model.js';
import PendingUser from '../models/PendingUser.model.js';
import Admin from '../models/Admin.model.js';
import { sendWelcomeEmail, sendPasswordResetEmail, sendVerificationEmail, getFrontendBaseUrl } from '../utils/mailer.js';
import { normalizeIndianMobile, isValidIndianMobile10 } from '../utils/mobileOtp.util.js';

let googleClient = null;

const getGoogleClient = () => {
  if (!googleClient && process.env.GOOGLE_CLIENT_ID) {
    googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
  }
  return googleClient;
};

// Verify Google ID token properly
const verifyGoogleToken = async (tokenId) => {
  const client = getGoogleClient();
  if (!client) return null;
  try {
    const ticket = await client.verifyIdToken({
      idToken: tokenId,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    return ticket.getPayload();
  } catch (err) {
    return null;
  }
};

const generateToken = (userId) => {
  return jwt.sign({ id: userId }, process.env.JWT_SECRET, {
    expiresIn: '7d'
  });
};

const publicUserFields = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  mobile: user.mobile,
  mobileVerified: user.mobileVerified === true,
  profileImage: user.profileImage,
  addresses: user.addresses,
  role: user.role || 'student',
  tutorStatus: user.tutorStatus || 'pending',
  bio: user.bio || '',
  expertise: user.expertise || [],
  socials: user.socials || {},
  education: user.education || {},
  consent: user.consent || { accepted: true, policyVersion: 'DPDP-2023-v1.0' },
  nominee: user.nominee || {},
  createdAt: user.createdAt,
});

export const register = async (req, res, next) => {
  try {
    const { name, email, password, mobile, consentToTerms, marketingConsent } = req.body;
    const emailLower = typeof email === 'string' ? email.trim().toLowerCase() : '';

    // Validate input
    if (!name || !emailLower || !password) {
      return res.status(400).json({
        success: false,
        message: 'Name, email, and password are required'
      });
    }

    if (consentToTerms === false) {
      return res.status(400).json({
        success: false,
        code: 'CONSENT_REQUIRED',
        message: 'Please accept the Terms & Conditions and Privacy Policy to create an account.',
      });
    }

    // Check if user already exists
    const existingUser = await User.findOne({ email: emailLower });
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'Email already registered'
      });
    }

    let mobileToSave;
    if (mobile != null && String(mobile).trim() !== '') {
      const n = normalizeIndianMobile(mobile);
      if (!isValidIndianMobile10(n)) {
        return res.status(400).json({
          success: false,
          message: 'Enter a correct 10-digit Indian mobile. Wrong numbers can affect delivery and refunds.',
        });
      }
      const takenMobile = await User.findOne({ mobile: n });
      if (takenMobile) {
        return res.status(400).json({ success: false, message: 'Mobile number already registered' });
      }
      mobileToSave = n;
    }

    // Create new user (emailVerified: false until they click link in email)
    const verifyToken = crypto.randomBytes(32).toString('hex');
    const verifyTokenHash = crypto.createHash('sha256').update(verifyToken).digest('hex');
    
    await PendingUser.deleteMany({ email: emailLower }); // Clear old pending ones
    const pending = await PendingUser.create({
      name,
      email: emailLower,
      password,
      mobile: mobileToSave,
      tokenHash: verifyTokenHash,
      consent: {
        accepted: consentToTerms !== false,
        acceptedAt: new Date(),
        policyVersion: 'DPDP-2023-v1.0',
        marketingConsent: Boolean(marketingConsent),
      },
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });
    const user = { email: pending.email, name: pending.name };

    const baseUrl = getFrontendBaseUrl();
    const verifyUrl = `${baseUrl}/verify-email?token=${verifyToken}`;
    const emailSent = await sendVerificationEmail({ email: user.email, name: user.name, verifyUrl });

    if (!emailSent) {
      return res.status(503).json({
        success: false,
        message: 'We could not send the verification email. Please try again later.',
      });
    }

    res.status(201).json({
      success: true,
      message: 'Please verify your email. We sent a verification link to your inbox.',
      data: {}
    });
  } catch (err) {
    next(err);
  }
};

export const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const emailLower = typeof email === 'string' ? email.trim().toLowerCase() : '';

    // Validate input
    if (!emailLower || !password) {
      return res.status(400).json({
        success: false,
        message: 'Email and password are required'
      });
    }

    // Find user by email
    let user = await User.findOne({ email: emailLower });
    let token;
    let userResponse;

    if (!user) {
      // Check Admin collection
      const admin = await Admin.findOne({ email: emailLower });
      if (!admin) {
        const pending = await PendingUser.findOne({ email: emailLower });
        if (pending) {
          return res.status(403).json({
            success: false,
            code: 'EMAIL_NOT_VERIFIED',
            message: 'Please verify your email before signing in. Check your inbox or spam folder for the verification link.',
          });
        }
        return res.status(404).json({
          success: false,
          code: 'ACCOUNT_NOT_FOUND',
          message: 'No account found with this email. Please sign up first.',
        });
      }
      const isPasswordValid = await admin.comparePassword(password);
      if (!isPasswordValid) {
        return res.status(401).json({
          success: false,
          message: 'Invalid credentials'
        });
      }
      if (!admin.isActive) {
        return res.status(403).json({
          success: false,
          message: 'Admin account is deactivated'
        });
      }

      // Generate admin token (include id so userAuth/adminOrUserAuth can extract it)
      token = jwt.sign({ id: admin._id, email: admin.email, role: 'admin' }, process.env.JWT_SECRET, {
        expiresIn: '7d'
      });
      userResponse = {
        _id: admin._id,
        id: admin._id,
        name: admin.email.split('@')[0] + ' (Admin)',
        email: admin.email,
        role: 'admin',
        addresses: [],
        createdAt: admin.createdAt
      };
    } else {
      if (user.isBlocked || user.status === 'blocked') {
        return res.status(403).json({
          success: false,
          message: 'Account is blocked'
        });
      }

      // Google (or legacy) account with no password
      if (!user.password) {
        return res.status(401).json({
          success: false,
          message:
            user.authProvider === 'google'
              ? 'You signed in with Google, so this account has no password yet. Use “Forgot password” with this email to create one, then you can log in with email and password.'
              : 'No password is set for this account. Use “Forgot password” with this email to set a password.',
        });
      }

      const isPasswordValid = await user.comparePassword(password);
      if (!isPasswordValid) {
        return res.status(401).json({
          success: false,
          message: 'Invalid credentials'
        });
      }

      // Generate token
      token = generateToken(user._id);
      userResponse = publicUserFields(user);
    }

    res.json({
      success: true,
      message: 'Login successful',
      data: { token, user: userResponse }
    });
  } catch (err) {
    next(err);
  }
};

export const googleLogin = async (req, res, next) => {
  try {
    const { tokenId, mode, consentToTerms, marketingConsent } = req.body;
    const authMode = mode === 'signup' ? 'signup' : 'signin';

    if (!tokenId) {
      return res.status(400).json({
        success: false,
        message: 'Google token is required'
      });
    }

    // Decode and verify Google token
    const payload = await verifyGoogleToken(tokenId);
    if (!payload) {
      return res.status(401).json({
        success: false,
        message: 'Invalid Google token'
      });
    }

    const { sub: googleId, email, name, picture } = payload;

    if (!email) {
      return res.status(400).json({
        success: false,
        message: 'Email not found in Google token'
      });
    }

    const emailLower = email.trim().toLowerCase();

    // Find or create user
    let user = await User.findOne({ 
      $or: [{ googleId }, { email: emailLower }]
    });

    let isNewUser = false;
    if (user) {
      if (user.isBlocked || user.status === 'blocked') {
        return res.status(403).json({
          success: false,
          message: 'Account is blocked'
        });
      }
      // Update user if Google ID not set
      if (!user.googleId) {
        user.googleId = googleId;
        user.authProvider = 'google';
      }
      if (!user.emailVerified) {
        user.emailVerified = true;
      }
      if (!user.profileImage && picture) {
        user.profileImage = picture;
      }
      await user.save();
    } else {
      // Only registered users can sign in; first-time or deleted users must sign up first.
      if (authMode !== 'signup') {
        return res.status(404).json({
          success: false,
          code: 'ACCOUNT_NOT_FOUND',
          message: 'No account found with this email. Please sign up first.',
          data: {
            email: emailLower,
            name: name || '',
          },
        });
      }

      if (consentToTerms !== true) {
        return res.status(400).json({
          success: false,
          code: 'CONSENT_REQUIRED',
          message: 'Please accept the Terms & Conditions and Privacy Policy to create an account.',
        });
      }

      await PendingUser.deleteMany({ email: emailLower });

      // Create new user (Google email is already verified)
      user = await User.create({
        googleId,
        name: name || emailLower.split('@')[0],
        email: emailLower,
        profileImage: picture,
        authProvider: 'google',
        emailVerified: true,
        consent: {
          accepted: true,
          acceptedAt: new Date(),
          policyVersion: 'DPDP-2023-v1.0',
          marketingConsent: Boolean(marketingConsent),
        },
      });
      isNewUser = true;
    }

    // Generate token
    const token = generateToken(user._id);

    const userResponse = publicUserFields(user);

    res.json({
      success: true,
      message: 'Google login successful',
      data: { token, user: userResponse }
    });

    if (isNewUser) {
      void sendWelcomeEmail({ email: user.email, name: user.name });
    }
  } catch (err) {
    next(err);
  }
};

export const getMe = async (req, res, next) => {
  try {
    if (req.isAdmin && req.admin) {
      return res.json({
        success: true,
        data: {
          _id: req.admin.id,
          id: req.admin.id,
          email: req.admin.email,
          name: req.admin.name + ' (Admin)',
          role: 'admin',
          addresses: [],
          createdAt: new Date().toISOString()
        }
      });
    }

    const userId = req.userId; // Set by auth middleware
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    const userResponse = publicUserFields(user);

    res.json({
      success: true,
      data: userResponse
    });
  } catch (err) {
    next(err);
  }
};

export const forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ success: false, message: 'Email is required' });
    }
    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user) {
      return res.json({ success: true, message: 'If an account exists, a reset link has been sent.' });
    }
    if (user.isBlocked || user.status === 'blocked') {
      return res.json({ success: true, message: 'If an account exists, a reset link has been sent.' });
    }

    const token = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    user.resetPasswordToken = tokenHash;
    user.resetPasswordExpires = new Date(Date.now() + 60 * 60 * 1000);
    await user.save();

    const baseUrl = getFrontendBaseUrl();
    const resetUrl = `${baseUrl}/reset-password?token=${token}`;
    const sent = await sendPasswordResetEmail({ email: user.email, name: user.name, resetUrl });
    if (!sent) {
      // Do not leave a usable reset token behind when no reset link was sent.
      user.resetPasswordToken = undefined;
      user.resetPasswordExpires = undefined;
      await user.save();
      console.error('[forgotPassword] Reset email failed to send (check Brevo API key, IP security, and verified sender):', user.email);
      return res.status(503).json({
        success: false,
        message: 'We could not send the reset email. Please try again later.',
      });
    }

    return res.json({ success: true, message: 'If an account exists, a reset link has been sent.' });
  } catch (err) {
    next(err);
  }
};

export const resetPassword = async (req, res, next) => {
  try {
    const { token, password } = req.body;
    if (!token || !password) {
      return res.status(400).json({ success: false, message: 'Token and new password are required' });
    }
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const user = await User.findOne({
      resetPasswordToken: tokenHash,
      resetPasswordExpires: { $gt: new Date() },
    });
    if (!user) {
      return res.status(400).json({ success: false, message: 'Invalid or expired reset token' });
    }

    if (user.password && (await user.comparePassword(password))) {
      return res.status(400).json({
        success: false,
        message: 'New password must be different from your current password.',
      });
    }

    user.password = password;
    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = undefined;
    user.authProvider = 'email';
    await user.save();

    return res.json({ success: true, message: 'Password has been reset successfully' });
  } catch (err) {
    next(err);
  }
};

export const verifyEmail = async (req, res, next) => {
  try {
    const token = req.query.token || req.body?.token;
    if (!token) {
      return res.status(400).json({ success: false, message: 'Verification token is required' });
    }
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    
    let user = await User.findOne({
      emailVerifyToken: tokenHash,
      emailVerifyExpires: { $gt: new Date() },
    });

    if (user) {
      // Legacy flow: user already existed in User collection
      user.emailVerified = true;
      user.emailVerifyToken = undefined;
      user.emailVerifyExpires = undefined;
      await user.save();
    } else {
      // New flow: User is in PendingUser
      const pendingUser = await PendingUser.findOne({
        tokenHash,
        expiresAt: { $gt: new Date() },
      });
      
      if (!pendingUser) {
        return res.status(400).json({ success: false, message: 'Invalid or expired verification link' });
      }

      // Check if email already taken while pending
      const existingUser = await User.findOne({ email: pendingUser.email });
      if (existingUser) {
        await PendingUser.deleteOne({ _id: pendingUser._id });
        return res.status(400).json({ success: false, message: 'Email already registered' });
      }

      // Create the user
      user = await User.create({
        name: pendingUser.name,
        email: pendingUser.email,
        password: pendingUser.password, // Plaintext, User pre-save will hash it
        mobile: pendingUser.mobile,
        mobileVerified: false,
        authProvider: 'email',
        emailVerified: true,
        consent: pendingUser.consent || {
          accepted: true,
          acceptedAt: new Date(),
          policyVersion: 'DPDP-2023-v1.0',
          marketingConsent: false,
        },
      });

      await PendingUser.deleteOne({ _id: pendingUser._id });
    }

    void sendWelcomeEmail({ email: user.email, name: user.name });

    const jwtToken = generateToken(user._id);
    const userResponse = publicUserFields(user);

    return res.json({
      success: true,
      message: 'Email verified. You can now log in.',
      data: { token: jwtToken, user: userResponse },
    });
  } catch (err) {
    next(err);
  }
};

export const resendVerifyEmail = async (req, res, next) => {
  try {
    const { email } = req.body;
    const emailLower = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!emailLower) {
      return res.status(400).json({ success: false, message: 'Email is required' });
    }
    
    // Check if fully registered and verified
    const user = await User.findOne({ email: emailLower, authProvider: 'email' });
    if (user && user.emailVerified) {
      return res.json({ success: true, message: 'This email is already verified. You can log in.' });
    }

    // Since we don't save to User until verified, check PendingUser
    const pendingUser = await PendingUser.findOne({ email: emailLower });
    
    if (!pendingUser && !user) {
      return res.json({ success: true, message: 'If an account exists, a new verification email has been sent.' });
    }

    const verifyToken = crypto.randomBytes(32).toString('hex');
    const verifyTokenHash = crypto.createHash('sha256').update(verifyToken).digest('hex');
    
    if (pendingUser) {
      pendingUser.tokenHash = verifyTokenHash;
      pendingUser.expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
      await pendingUser.save();
      
      const baseUrl = getFrontendBaseUrl();
      const verifyUrl = `${baseUrl}/verify-email?token=${verifyToken}`;
      const sent = await sendVerificationEmail({ email: pendingUser.email, name: pendingUser.name, verifyUrl });
      if (!sent) {
        return res.status(503).json({
          success: false,
          message: 'We could not send the verification email. Please try again later.',
        });
      }
    } else if (user && !user.emailVerified) {
      // Legacy unverified users that were saved in User collection directly
      user.emailVerifyToken = verifyTokenHash;
      user.emailVerifyExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);
      await user.save();
      
      const baseUrl = getFrontendBaseUrl();
      const verifyUrl = `${baseUrl}/verify-email?token=${verifyToken}`;
      const sent = await sendVerificationEmail({ email: user.email, name: user.name, verifyUrl });
      if (!sent) {
        return res.status(503).json({
          success: false,
          message: 'We could not send the verification email. Please try again later.',
        });
      }
    }

    return res.json({ success: true, message: 'Verification email sent. Please check your inbox.' });
  } catch (err) {
    next(err);
  }
};

export const logout = (req, res) => {
  res.json({
    success: true,
    message: 'Logged out successfully'
  });
};
