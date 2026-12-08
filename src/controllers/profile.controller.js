import User from '../models/User.model.js';
import bcryptjs from 'bcryptjs';
import { normalizeIndianMobile, isValidIndianMobile10 } from '../utils/mobileOtp.util.js';
import { uploadToCloudinary } from '../middleware/upload.middleware.js';

// Get user profile
export const getProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select('-password -resetPasswordToken -resetPasswordExpires -emailVerifyToken -emailVerifyExpires');
    res.json({ success: true, data: user });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error fetching profile' });
  }
};

// Update user profile
export const updateProfile = async (req, res) => {
  try {
    const { name, mobile, bio, expertise, socials, education, profileImage } = req.body || {};
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    if (name != null && String(name).trim() !== '') {
      user.name = String(name).trim();
    }

    if (mobile !== undefined && mobile !== null) {
      const trimmed = String(mobile || '').trim();
      if (trimmed) {
        const n = normalizeIndianMobile(trimmed);
        if (!isValidIndianMobile10(n)) {
          return res.status(400).json({
            success: false,
            message: 'Enter a correct 10-digit Indian mobile. Wrong numbers can affect delivery and refunds.',
          });
        }
        const dup = await User.findOne({ mobile: n, _id: { $ne: user._id } });
        if (dup) {
          return res.status(409).json({ success: false, message: 'This mobile number is already in use.' });
        }
        user.mobile = n;
        user.mobileVerified = false;
      }
    }

    if (bio !== undefined) user.bio = bio;
    if (profileImage !== undefined) user.profileImage = profileImage;

    if (expertise !== undefined) {
      if (Array.isArray(expertise)) {
        user.expertise = expertise;
      } else if (typeof expertise === 'string') {
        user.expertise = expertise.split(',').map(s => s.trim()).filter(Boolean);
      }
    }

    if (socials !== undefined) {
      user.socials = {
        ...user.socials,
        ...socials
      };
    }

    if (education !== undefined) {
      user.education = {
        ...user.education,
        ...education
      };
    }

    await user.save();

    const userResponse = {
      id: user._id,
      _id: user._id,
      name: user.name,
      email: user.email,
      mobile: user.mobile,
      mobileVerified: user.mobileVerified === true,
      profileImage: user.profileImage,
      addresses: user.addresses,
      role: user.role,
      bio: user.bio,
      expertise: user.expertise,
      socials: user.socials,
      education: user.education
    };
    res.json({ success: true, data: userResponse });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error updating profile' });
  }
};

// Change password
export const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ success: false, message: 'Current and new password are required' });
    }
    if (String(newPassword).length < 8) {
      return res.status(400).json({ success: false, message: 'New password must be at least 8 characters' });
    }
    const user = await User.findById(req.user._id);
    if (!user?.password) {
      return res.status(400).json({
        success: false,
        message: 'No password is set for this account. Sign in with Google or use Forgot password to set one.',
      });
    }
    const isMatch = await bcryptjs.compare(currentPassword, user.password);
    if (!isMatch) return res.status(400).json({ success: false, message: 'Current password incorrect' });
    user.password = newPassword;
    await user.save();
    res.json({ success: true, message: 'Password updated' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error changing password' });
  }
};

// Add address
export const addAddress = async (req, res) => {
  try {
    const address = req.body;
    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    user.addresses.push(address);
    await user.save();
    res.json({ success: true, data: user });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error adding address' });
  }
};

// Update address (use .id() which accepts string or ObjectId)
export const updateAddress = async (req, res) => {
  try {
    const { addressId } = req.params;
    const updates = req.body;
    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    const addr = user.addresses.id(addressId);
    if (!addr) return res.status(404).json({ success: false, message: 'Address not found' });
    Object.assign(addr, updates);
    await user.save();
    res.json({ success: true, data: user });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error updating address' });
  }
};

// Delete address (remove from DB; compare _id as string so filter matches)
export const deleteAddress = async (req, res) => {
  try {
    const { addressId } = req.params;
    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    user.addresses = user.addresses.filter((addr) => String(addr._id) !== String(addressId));
    await user.save();
    res.json({ success: true, data: user });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error deleting address' });
  }
};

// Set default address (compare _id as string so correct address is set)
export const setDefaultAddress = async (req, res) => {
  try {
    const { addressId } = req.params;
    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    user.addresses.forEach((addr) => {
      addr.isDefault = String(addr._id) === String(addressId);
    });
    await user.save();
    res.json({ success: true, data: user });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error setting default address' });
  }
};

// Get public profile
export const getPublicProfile = async (req, res) => {
  try {
    const { userId } = req.params;
    const user = await User.findById(userId).select('name role profileImage bio expertise socials education createdAt');
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    res.json({ success: true, data: user });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error fetching public profile' });
  }
};

// Upload avatar to Cloudinary
export const uploadAvatar = async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No file provided' });
    }
    const result = await uploadToCloudinary(req.file.buffer, 'innovative-hub/avatars');
    res.json({ success: true, data: { url: result.secure_url, publicId: result.public_id } });
  } catch (error) {
    next(error);
  }
};