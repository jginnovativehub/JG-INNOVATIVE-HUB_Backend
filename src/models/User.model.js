import mongoose from 'mongoose';
import bcryptjs from 'bcryptjs';

const userSchema = new mongoose.Schema(
	{
		wishlist: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }],
		name: { type: String, required: true },
		email: { type: String, required: true, unique: true, lowercase: true },
		password: { type: String },
		mobile: { type: String },
		mobileVerified: { type: Boolean, default: false },
		phone: { type: String },
		profileImage: { type: String },
		googleId: { type: String, unique: true, sparse: true },
		authProvider: { type: String, enum: ['email', 'google'], default: 'email' },
		emailVerified: { type: Boolean, default: false },
		emailVerifyToken: { type: String },
		emailVerifyExpires: { type: Date },
		resetPasswordToken: { type: String },
		resetPasswordExpires: { type: Date },
		status: { type: String, enum: ['active', 'blocked'], default: 'active' },
		isBlocked: { type: Boolean, default: false },
		totalOrders: { type: Number, default: 0 },
		totalAmountSpent: { type: Number, default: 0 },
		role: { type: String, enum: ['student', 'tutor', 'admin'], default: 'student' },
		tutorStatus: { type: String, enum: ['pending', 'approved', 'rejected'] },
		bio: { type: String, default: '' },
		expertise: [{ type: String }],
		socials: {
			linkedin: { type: String, trim: true },
			googleScholar: { type: String, trim: true },
			orcid: { type: String, trim: true },
			medium: { type: String, trim: true }
		},
		education: {
			college: { type: String, trim: true },
			graduationYear: { type: Number },
			course: { type: String, trim: true }
		},
		addresses: [
			{
				fullName: { type: String },
				phone: { type: String },
				mobile: { type: String },
				street: { type: String },
				addressLine1: { type: String },
				addressLine2: { type: String },
				city: { type: String },
				state: { type: String },
				postalCode: { type: String },
				pincode: { type: String },
				country: { type: String, default: 'India' },
				isDefault: { type: Boolean, default: false },
			}
		],
		// DPDP Act, 2023 Compliance Fields
		consent: {
			accepted: { type: Boolean, default: true },
			acceptedAt: { type: Date, default: Date.now },
			policyVersion: { type: String, default: 'DPDP-2023-v1.0' },
			marketingConsent: { type: Boolean, default: false },
			withdrawnAt: { type: Date },
		},
		nominee: {
			name: { type: String, trim: true, default: '' },
			relationship: { type: String, trim: true, default: '' },
			contact: { type: String, trim: true, default: '' },
			email: { type: String, trim: true, lowercase: true, default: '' },
		},
	},
	{ timestamps: true }
);

// Never expose password or internal tokens in JSON/Object conversions (DPDP Section 8(5) Security Safeguard)
userSchema.set('toJSON', {
	transform: function (doc, ret) {
		delete ret.password;
		delete ret.resetPasswordToken;
		delete ret.resetPasswordExpires;
		delete ret.emailVerifyToken;
		delete ret.emailVerifyExpires;
		return ret;
	},
});

userSchema.set('toObject', {
	transform: function (doc, ret) {
		delete ret.password;
		delete ret.resetPasswordToken;
		delete ret.resetPasswordExpires;
		delete ret.emailVerifyToken;
		delete ret.emailVerifyExpires;
		return ret;
	},
});

// Hash password before save
userSchema.pre('save', async function(next) {
	if (!this.isModified('password')) {
		return next();
	}
	try {
		const salt = await bcryptjs.genSalt(10);
		this.password = await bcryptjs.hash(this.password, salt);
		next();
	} catch (err) {
		next(err);
	}
});

// Compare password method
userSchema.methods.comparePassword = async function(enteredPassword) {
	if (!this.password) return false;
	return await bcryptjs.compare(enteredPassword, this.password);
};

const User = mongoose.model('User', userSchema);

export default User;
