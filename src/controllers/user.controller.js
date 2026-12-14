import User from '../models/User.model.js';
import PendingUser from '../models/PendingUser.model.js';

export const getAllUsers = async (req, res, next) => {
  try {
    const users = await User.find()
      .select('-password -resetPasswordToken -resetPasswordExpires -emailVerifyToken -emailVerifyExpires')
      .sort({ createdAt: -1 });
    res.json({ success: true, count: users.length, data: users });
  } catch (err) {
    next(err);
  }
};

export const getUserById = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id)
      .select('-password -resetPasswordToken -resetPasswordExpires -emailVerifyToken -emailVerifyExpires');
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    res.json({ success: true, data: user });
  } catch (err) {
    next(err);
  }
};

export const createUser = async (req, res, next) => {
  try {
    const user = await User.create(req.body);
    res.status(201).json({ success: true, data: user });
  } catch (err) {
    next(err);
  }
};

export const updateUser = async (req, res, next) => {
  try {
    const user = await User.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    res.json({ success: true, data: user });
  } catch (err) {
    next(err);
  }
};

export const deleteUser = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    if (user.email) {
      await PendingUser.deleteMany({ email: user.email.toLowerCase() });
    }
    await user.deleteOne();
    res.json({ success: true, message: 'User deleted' });
  } catch (err) {
    next(err);
  }
};

export const toggleUserStatus = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    const nextStatus = user.status === 'active' ? 'blocked' : 'active';
    user.status = nextStatus;
    user.isBlocked = nextStatus === 'blocked';
    await user.save();
    res.json({ success: true, data: user });
  } catch (err) {
    next(err);
  }
};
