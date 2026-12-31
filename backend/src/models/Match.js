import mongoose from 'mongoose';
import {
    MATCH_FORMAT,
    MATCH_FORMAT_LIST,
    LEAGUE_STAGE_LIST,
    MATCH_STATUS,
    MATCH_STATUS_LIST,
    SIDE_LIST,
    SCORING_STATUS,
    SCORING_STATUS_LIST,
    RESULT_METHOD_LIST,
} from '../config/constants.js';
import { cleanJson } from './plugins/cleanJson.js';

const { Schema } = mongoose;

const dayFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
});

const sideSchema = new Schema(
    {
        teamName: { type: String, trim: true, maxlength: 100 },
        departmentCode: {
            type: String,
            trim: true,
            uppercase: true,
            maxlength: 12,
        },
        departmentId: { type: Schema.Types.ObjectId, ref: 'Department' },
        label: { type: String, trim: true, maxlength: 100 },
        score: { type: Number, default: 0, min: 0 },
        sourceRank: { type: Number, min: 1 },
    },
    { _id: false, id: false },
);

const identitySchema = new Schema(
    {
        name: { type: String, required: true},
        role: { type: String, required: true},
    },
    { _id: false, id: false}
)

const historySchema = new Schema(
    {
        by: {
            type: Schema.Types.ObjectId,
            ref: 'User',
            required() {
                return !this.bySnapshot;
            },
        },
        bySnapshot: { type: identitySchema },
        at: { type: Date, default: Date.now },
        scoreA: { type: Number, required: true },
        scoreB: { type: Number, required: true },
    },
    { _id: false, id: false },
);

const matchSchema = new Schema(
    {
        category: { type: String, trim: true, maxlength: 50 },
        sport: { type: String, required: true, trim: true, maxlength: 50 },
        format: {
            type: String,
            enum: MATCH_FORMAT_LIST,
            default: MATCH_FORMAT.KNOCKOUT,
        },
        stage: { type: String, enum: LEAGUE_STAGE_LIST },
        round: { type: String, trim: true, maxlength: 50 },
        matchNumber: { type: Number, min: 1 },
        venue: { type: String, trim: true, maxlength: 100 },

        startsAt: { type: Date, required: true },
        endsAt: { type: Date },
        day: { type: String },

        status: {
            type: String,
            enum: MATCH_STATUS_LIST,
            default: MATCH_STATUS.SCHEDULED,
        },
        scorerId: { type: Schema.Types.ObjectId, ref: 'User' },
        scorerSnapshot: { type: identitySchema },

        sideA: { type: sideSchema, default: () => ({}) },
        sideB: { type: sideSchema, default: () => ({}) },

        winnerSide: { type: String, enum: SIDE_LIST },
        winnerDecidedBy: { type: String, enum: RESULT_METHOD_LIST },
        scoringStatus: {
            type: String,
            enum: SCORING_STATUS_LIST,
            default: SCORING_STATUS.PENDING,
        },

        nextMatchId: { type: Schema.Types.ObjectId, ref: 'Match' },
        nextSlot: { type: String, enum: SIDE_LIST },

        history: { type: [historySchema], default: [] },
    },
    { timestamps: true, optimisticConcurrency: true },
);

matchSchema.pre('validate', function () {
    if (this.startsAt) {
        this.day = dayFormatter.format(this.startsAt);
    }

    if (this.endsAt && this.startsAt && this.endsAt <= this.startsAt) {
        this.invalidate('endsAt', 'End time must be after the start time');
    }

    const bothSidesFilled = Boolean(
        this.sideA?.departmentCode && this.sideB?.departmentCode,
    );

    if (this.status === MATCH_STATUS.COMPLETED && !this.winnerSide) {
        this.invalidate('winnerSide', 'A completed match needs a winner');
    }

    if ((this.winnerSide || this.status !== MATCH_STATUS.SCHEDULED) && !bothSidesFilled) {
        this.invalidate(
            'sideA.departmentCode',
            'Both sides must be known before a match goes live or has a winner',
        );
    }

    const isLeague = this.format === MATCH_FORMAT.LEAGUE;

    if (isLeague !== Boolean(this.stage)) {
        this.invalidate('stage', 'League matches need a stage, knockout matches have none');
    }

    if (isLeague && this.nextMatchId) {
        this.invalidate('nextMatchId', 'League matches do not link to a next match');
    }

    if (Boolean(this.nextMatchId) !== Boolean(this.nextSlot)) {
        this.invalidate(
            'nextSlot',
            'nextMatchId and nextSlot must be set together',
        );
    }
});

matchSchema.index({ day: 1, category: 1, startsAt: 1 });
matchSchema.index({ sport: 1, category: 1, matchNumber: 1 });
matchSchema.index({ sport: 1, category: 1, format: 1, stage: 1 });
matchSchema.index({ status: 1, startsAt: 1 });
matchSchema.index({ scorerId: 1 });

matchSchema.plugin(cleanJson);

const serialiseMatch = matchSchema.get('toJSON').transform
matchSchema.set('toJSON',{
    ...matchSchema.get('toJSON'),
    transform(doc, data, options) {
        serialiseMatch(doc, data, options)
        delete data.scorerSnapshot;

        for (const entry of data.history ?? []){
            delete entry.bySnapshot
        }

        return data
    }
})

export const Match = mongoose.model('Match', matchSchema);
