import mongoose from 'mongoose';
import { cleanJson } from './plugins/cleanJson.js';

export const NOTIFICATION_TYPES = ['result', 'final', 'announcement'];

const notificationSchema = new mongoose.Schema(
    {
        type: { type: String, enum: NOTIFICATION_TYPES, required: true },
        title: { type: String, required: true, trim: true, maxlength: 150 },
        message: { type: String, required: true, trim: true, maxlength: 500 },
        link: { type: String, trim: true, maxlength: 200 },
    },
    { timestamps: true },
);

notificationSchema.index({ createdAt: -1 });

notificationSchema.plugin(cleanJson);

export const Notification = mongoose.model('Notification', notificationSchema);