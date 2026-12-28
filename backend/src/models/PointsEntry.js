import mongoose from 'mongoose';
import { cleanJson } from './plugins/cleanJson.js';

const pointsEntrySchema = new mongoose.Schema(
    {
        matchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Match', required: true },
        departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true },
        points: { type: Number, required: true },
        reason: { type: String, required: true, default: 'win' },
        revision: { type: Number, required: true, default: 1 },
    },
    { timestamps: true },
);

pointsEntrySchema.index({ matchId: 1, reason: 1, revision: 1 }, { unique: true });
pointsEntrySchema.index({ departmentId: 1 });

pointsEntrySchema.plugin(cleanJson);

export const PointsEntry = mongoose.model('PointsEntry', pointsEntrySchema);