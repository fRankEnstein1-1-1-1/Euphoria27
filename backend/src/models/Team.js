import mongoose from 'mongoose';
import { cleanJson } from './plugins/cleanJson.js';

const { Schema } = mongoose;

const memberSchema = new Schema(
    { name: { type: String, required: true, trim: true, maxlength: 100 } },
    { _id: false },
);

const teamSchema = new Schema(
    {
        eventId: { type: Schema.Types.ObjectId, ref: 'Event', required: true },
        departmentId: {
            type: Schema.Types.ObjectId,
            ref: 'Department',
            required: true,
        },
        name: { type: String, required: true, trim: true, maxlength: 100 },
        members: { type: [memberSchema], default: [] },
        registeredBy: { type: Schema.Types.ObjectId, ref: 'User' },
    },
    { timestamps: true },
);

teamSchema.index({ eventId: 1, departmentId: 1 }, { unique: true });

teamSchema.plugin(cleanJson);

export const Team = mongoose.model('Team', teamSchema);