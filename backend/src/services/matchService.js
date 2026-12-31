import mongoose from 'mongoose';
import { Match } from '../models/Match.js';
import { Department } from '../models/Department.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import {
    MATCH_FORMAT,
    MATCH_STATUS,
    RESULT_METHOD,
    ROLES,
    SCORING_STATUS,
    SIDES,
} from '../config/constants.js';
import { advanceLeague } from './leagueService.js';
import { notifyResult } from './notificationService.js';
import { awardWin } from './pointsService.js';

export async function findMatch(id, session = null) {
    const match = await Match.findById(id).session(session);
    if (!match) throw new AppError(404, 'MATCH_NOT_FOUND', 'Match not found');
    return match;
}

async function lockParticipant(id, session, role){
    const result = await User.updateOne(
        {
            _id: id,
            isActive: true,
            role: role ?? {
                $in: [ROLES.SCORER, ROLES.ADMIN]
            },
        },
        {
            $inc: {__v: 1},
        },
        {
            session,
            timestamps: false,
        }
    );

    if (!result.matchedCount){
        throw new AppError(
            409,
            'ACCOUNT_CHANGED',
            'Account changed. Refresh and try'
        )
    }
}

function assertCanScore(match, user) {
    if (user.role !== ROLES.ADMIN && String(match.scorerId) !== user.id) {
        throw new AppError(403, 'FORBIDDEN', 'This match is not assigned to you');
    }
    if (match.status === MATCH_STATUS.COMPLETED) {
        throw new AppError(409, 'MATCH_COMPLETED', 'This match is already finished');
    }
    if (!match.sideA.departmentCode || !match.sideB.departmentCode) {
        throw new AppError(409, 'SIDES_NOT_READY', 'Both teams are not decided yet');
    }
}

function applyScore(match, user, scoreA, scoreB) {
    match.sideA.score = scoreA;
    match.sideB.score = scoreB;
    match.history.push({ by: user._id, scoreA, scoreB });
}

export async function updateScore(id, user, { scoreA, scoreB }) {
    return mongoose.connection.transaction(async (session) => {
        const match = await findMatch(id, session);
        assertCanScore(match, user);
        await lockParticipant(user._id, session, user.role);
        applyScore(match, user, scoreA, scoreB);
        match.status = MATCH_STATUS.LIVE;
        await match.save({ session });
        return match;
    });
}

function decideWinner(scoreA, scoreB, chosen) {
    if (scoreA === scoreB) {
        if (!chosen) {
            throw new AppError(400, 'WINNER_REQUIRED', 'Scores are tied, pick the winner');
        }
        return { winnerSide: chosen, winnerDecidedBy: RESULT_METHOD.MANUAL };
    }

    const higher = scoreA > scoreB ? SIDES.A : SIDES.B;
    if (chosen && chosen !== higher) {
        throw new AppError(400, 'WINNER_MISMATCH', 'Winner does not match the scores');
    }
    return { winnerSide: higher, winnerDecidedBy: RESULT_METHOD.SCORE };
}

export async function finishMatch(id, user, { scoreA, scoreB, winnerSide }) {
    return mongoose.connection.transaction(async (session) => {
        const match = await findMatch(id, session);
        assertCanScore(match, user);

        await lockParticipant(user._id, session, user.role);

        const result = decideWinner(scoreA, scoreB, winnerSide);
        applyScore(match, user, scoreA, scoreB);
        match.set({
            ...result,
            status: MATCH_STATUS.COMPLETED,
            scoringStatus: SCORING_STATUS.SCORED,
        });
        await match.save({ session });
        await awardWin(match, session);
        await notifyResult(match, session);

        let nextMatch = null;

        if (match.nextMatchId) {
            nextMatch = await findMatch(match.nextMatchId, session);
            if (nextMatch.status !== MATCH_STATUS.SCHEDULED) {
                throw new AppError(409, 'NEXT_MATCH_STARTED', 'The next match has already started');
            }

            const winner = result.winnerSide === SIDES.A ? match.sideA : match.sideB;
            const side = nextMatch[`side${match.nextSlot}`];
            side.teamName = winner.teamName;
            side.departmentCode = winner.departmentCode;
            side.departmentId = winner.departmentId;
            await nextMatch.save({ session });
        }

        const qualified =
            match.format === MATCH_FORMAT.LEAGUE ? await advanceLeague(match, session) : [];

        return { match, nextMatch, qualified };
    });
}

async function buildSide({ departmentCode, teamName, label }) {
    if (!departmentCode) return { label };

    const department = await Department.findOne({ code: departmentCode.toUpperCase() });
    if (!department) {
        throw new AppError(400, 'UNKNOWN_DEPARTMENT', `Unknown department code: ${departmentCode}`);
    }
    return {
        teamName: teamName || department.name,
        departmentCode: department.code,
        departmentId: department._id,
        label,
    };
}

async function assertValidLink(match) {
    if (!match.nextMatchId) return;

    const target = await findMatch(match.nextMatchId);
    if (target.status !== MATCH_STATUS.SCHEDULED) {
        throw new AppError(409, 'NEXT_MATCH_STARTED', 'The next match has already started');
    }

    const taken = await Match.exists({
        _id: { $ne: match._id },
        nextMatchId: match.nextMatchId,
        nextSlot: match.nextSlot,
    });
    if (taken) {
        throw new AppError(409, 'SLOT_TAKEN', 'Another match already feeds this slot');
    }

    let current = target;
    while (current) {
        if (current.id === match.id) {
            throw new AppError(400, 'INVALID_LINK', 'This link would create a loop');
        }
        current = current.nextMatchId ? await Match.findById(current.nextMatchId) : null;
    }
}

export async function saveMatch(match, { sideA, sideB, scorerId, nextMatchId, nextSlot, ...fields }) {
    if (match.status === MATCH_STATUS.COMPLETED) {
        throw new AppError(409, 'MATCH_COMPLETED', 'Finished matches cannot be edited yet');
    }
    if ((sideA || sideB) && match.status !== MATCH_STATUS.SCHEDULED) {
        throw new AppError(409, 'MATCH_STARTED', 'Teams cannot change after the match starts');
    }

    match.set(fields);
    if (sideA) match.sideA = await buildSide(sideA);
    if (sideB) match.sideB = await buildSide(sideB);

    const { departmentCode } = match.sideA ?? {};
    if (departmentCode && departmentCode === match.sideB?.departmentCode) {
        throw new AppError(400, 'SAME_DEPARTMENT', 'A department cannot play itself');
    }

    if (scorerId !== undefined) {
        if (scorerId) {
            const scorer = await User.findOne({
                _id: scorerId,
                isActive: true,
                role: { $in: [ROLES.SCORER, ROLES.ADMIN] },
            });
            if (!scorer) throw new AppError(400, 'INVALID_SCORER', 'Not an active scorer');
        }
        match.scorerId = scorerId ?? undefined;
    }

    if (nextMatchId !== undefined || nextSlot !== undefined) {
        if (nextMatchId !== undefined) match.nextMatchId = nextMatchId ?? undefined;
        if (nextSlot !== undefined) match.nextSlot = nextSlot ?? undefined;
        await assertValidLink(match);
    }

    if (scorerId) {
        await mongoose.connection.transaction(async (session) =>{
            await lockParticipant(scorerId, session)
            await match.save({ session })
        })
    } else {
        await match.save()
    }

    return match;
}
