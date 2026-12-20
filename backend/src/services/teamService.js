import mongoose from 'mongoose';
import { Event } from '../models/Event.js';
import { Team } from '../models/Team.js';
import { AppError } from '../utils/AppError.js';
import { EVENT_STATUS } from '../config/constants.js';

export async function registerTeam({
    eventId,
    departmentId,
    name,
    members,
    userId,
}) {
    return mongoose.connection.transaction(async (session) => {
        const already = await Team.exists({ eventId, departmentId }).session(
            session,
        );
        if (already) {
            throw new AppError(
                409,
                'ALREADY_REGISTERED',
                'This department already has a team in this event',
            );
        }

        const event = await Event.findOneAndUpdate(
            {
                _id: eventId,
                status: EVENT_STATUS.OPEN,
                $expr: { $lt: ['$teamCount', '$maxTeams'] },
            },
            { $inc: { teamCount: 1 } },
            { session, new: true },
        );

        if (!event) {
            const current = await Event.findById(eventId).session(session);
            if (!current) {
                throw new AppError(404, 'EVENT_NOT_FOUND', 'Event not found');
            }
            if (current.status !== EVENT_STATUS.OPEN) {
                throw new AppError(
                    409,
                    'REGISTRATION_CLOSED',
                    'Registration is not open for this event',
                );
            }
            throw new AppError(
                409,
                'EVENT_FULL',
                'This event already has the maximum number of teams',
            );
        }

        const [team] = await Team.create(
            [{ eventId, departmentId, name, members, registeredBy: userId }],
            { session },
        );
        return team;
    });
}

export async function removeTeam(team) {
    await mongoose.connection.transaction(async (session) => {
        const deleted = await Team.findOneAndDelete({ _id: team._id }, { session });
        if (!deleted) {
            throw new AppError(404, 'TEAM_NOT_FOUND', 'Team not found');
        }
        await Event.updateOne(
            { _id: deleted.eventId, teamCount: { $gt: 0 } },
            { $inc: { teamCount: -1 } },
            { session },
        );
    });
}