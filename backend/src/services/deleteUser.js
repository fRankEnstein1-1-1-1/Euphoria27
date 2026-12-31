import mongoose from 'mongoose';
import { User } from '../models/User.js';
import { Event } from '../models/Event.js';
import { Team } from '../models/Team.js';
import { Match } from '../models/Match.js';
import { MATCH_STATUS } from '../config/constants.js';
import { AppError } from '../utils/AppError.js';

export async function deleteUser(id) {
    if (!mongoose.isObjectIdOrHexString(id)) {
        throw new AppError(
            400,
            'INVALID_ID',
            'Invalid user id'
        );
    }

    await mongoose.connection.transaction(async (session) => {
        const user = await User.findOneAndUpdate(
            { _id: id },
            { $inc: { __v: 1 } },
            {
                session,
                timestamps: false,
                returnDocument: 'after',
            }
        ).select('name role');

        if (!user) {
            throw new AppError(
                404,
                'NOT_FOUND',
                'User not found'
            );
        }

        const uid = user._id;

        if (
            await Event.exists({
                createdBy: uid
            }).session(session) ||
            await Team.exists({
                registeredBy: uid
            }).session(session)
        ) {
            throw new AppError(
                409,
                'ACCOUNT_LINKED',
                'Account is linked to an event or team'
            );
        }

        if (
            await Match.exists({
                scorerId: uid,
                status: { $ne: MATCH_STATUS.COMPLETED },
            }).session(session)
        ) {
            throw new AppError(
                409,
                'SCORER_ASSIGNED',
                'Reassign unfinished matches first'
            );
        }

        const identity = {
            name: user.name,
            role: user.role,
        };

        const matches = await Match.find({
            $or: [
                { scorerId: uid },
                { 'history.by': uid },
            ],
        }).session(session);

        for (const match of matches) {
            if (uid.equals(match.scorerId)) {
                match.scorerSnapshot = identity;
                match.scorerId = undefined;
            }

            for (const entry of match.history) {
                if (uid.equals(entry.by)) {
                    entry.bySnapshot = identity;
                    entry.by = undefined;
                }
            }

            await match.save({
                session,
                timestamps: false,
            });
        }

        const result = await User.deleteOne(
            { _id: uid },
            { session }
        );

        if (result.deletedCount !== 1) {
            throw new AppError(
                409,
                'ACCOUNT_CHANGED',
                'Account changed. Refresh and retry.'
            );
        }
    });
}