import mongoose from 'mongoose';
import {
    EVENT_STATUS,
    EVENT_STATUS_LIST,
    SCORE_MODES,
    SCORE_MODE_LIST,
} from '../config/constants.js';
import { cleanJson } from './plugins/cleanJson.js';

const { Schema } = mongoose;

const eventSchema = new Schema(
    {
        name: {
            type: String,
            required: true,
            unique: true,
            trim: true,
            maxlength: 100,
        },
        sport: { type: String, required: true, trim: true, maxlength: 50 },
        description: { type: String, trim: true, maxlength: 1000 },
        scoreMode: {
            type: String,
            enum: SCORE_MODE_LIST,
            default: SCORE_MODES.POINTS,
        },
        allowDraw: { type: Boolean, default: false },
        maxTeams: { type: Number, required: true, min: 2, max: 64 },
        teamCount: { type: Number, default: 0, min: 0 },
        status: {
            type: String,
            enum: EVENT_STATUS_LIST,
            default: EVENT_STATUS.DRAFT,
            index: true,
        },
        pointsForWin: { type: Number, default: 0, min: 0 },
        pointsForRunnerUp: { type: Number, default: 0, min: 0 },
        createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    },
    { timestamps: true },
);

eventSchema.plugin(cleanJson);

export const Event = mongoose.model('Event', eventSchema);