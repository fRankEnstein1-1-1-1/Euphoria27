import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { ROLES, ROLE_LIST, PRIVILEGED_ROLES } from '../config/constants.js';
import { cleanJson } from './plugins/cleanJson.js';

const { Schema } = mongoose;

const userSchema = new Schema(
    {
        googleId: { type: String, unique: true, sparse: true },
        email: {
            type: String,
            required: true,
            unique: true,
            lowercase: true,
            trim: true,
        },
        name: { type: String, required: true, trim: true, maxlength: 100 },
        picture: { type: String },
        role: { type: String, enum: ROLE_LIST, default: ROLES.VIEWER, index: true },
        departmentId: { type: Schema.Types.ObjectId, ref: 'Department' },
        passwordHash: { type: String, select: false },
        isActive: { type: Boolean, default: true },
        lastSeenNotificationAt: { type: Date, default: Date.now },
    },
    { timestamps: true },
);

userSchema.pre('validate', function () {
    if (this.role === ROLES.CAPTAIN && !this.departmentId) {
        this.invalidate('departmentId', 'A captain must belong to a department');
    }
});

userSchema.methods.requiresPassword = function () {
    return PRIVILEGED_ROLES.includes(this.role);
};

userSchema.methods.verifyPassword = function (plain) {
    if (!this.passwordHash) return Promise.resolve(false);
    return bcrypt.compare(plain, this.passwordHash);
};

userSchema.statics.hashPassword = function (plain) {
    return bcrypt.hash(plain, 12);
};

userSchema.plugin(cleanJson);

export const User = mongoose.model('User', userSchema);