import mongoose from 'mongoose';
import { cleanJson } from './plugins/cleanJson.js';

const departmentSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            unique: true,
            trim: true,
            maxlength: 100,
        },
        code: {
            type: String,
            required: true,
            unique: true,
            uppercase: true,
            trim: true,
            maxlength: 12,
        },
        totalPoints: { type: Number, default: 0 },
    },
    { timestamps: true },
);

departmentSchema.index({ totalPoints: -1 });

departmentSchema.plugin(cleanJson);

export const Department = mongoose.model('Department', departmentSchema);