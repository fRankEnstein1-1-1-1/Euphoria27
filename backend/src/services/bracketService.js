import mongoose from 'mongoose';
import { Match } from '../models/Match.js';
import { Department } from '../models/Department.js';
import { AppError } from '../utils/AppError.js';

const ROUND_NAMES = { 1: 'Final', 2: 'Semi-final', 4: 'Quarter-final' };

export function buildBracket({ category, sport, firstRound, laterRounds }, departmentIds) {
    const count = firstRound.length;

    if (count < 1 || (count & (count - 1)) !== 0) {
        throw new AppError(400, 'INVALID_BRACKET', 'First round needs 1, 2, 4, 8... matches');
    }
    if (laterRounds.length !== count - 1) {
        throw new AppError(400, 'INVALID_BRACKET', `Expected ${count - 1} later-round time slots`);
    }

    const toSide = ({ name, code }) => {
        const departmentId = departmentIds.get(code);
        if (!departmentId) {
            throw new AppError(400, 'UNKNOWN_DEPARTMENT', `Unknown department code: ${code}`);
        }
        return { teamName: name, departmentCode: code, departmentId };
    };

    const create = (fields, size) => ({
        _id: new mongoose.Types.ObjectId(),
        category,
        sport,
        round: ROUND_NAMES[size] ?? `Round of ${size * 2}`,
        ...fields,
    });

    const matches = [...firstRound]
        .sort((a, b) => a.matchNumber - b.matchNumber)
        .map(({ teamA, teamB, ...row }, i) => {
            if (teamA.code === teamB.code) {
                throw new AppError(400, 'SAME_DEPARTMENT', `${teamA.code} cannot play itself`);
            }
            return create(
                { ...row, matchNumber: i + 1, sideA: toSide(teamA), sideB: toSide(teamB) },
                count,
            );
        });

    let previous = matches.slice();
    let slot = 0;

    while (previous.length > 1) {
        const size = previous.length / 2;
        const current = [];

        for (let i = 0; i < size; i += 1) {
            const [a, b] = [previous[i * 2], previous[i * 2 + 1]];
            const match = create(
                {
                    ...laterRounds[slot],
                    matchNumber: matches.length + 1,
                    sideA: { label: `Winner of Match ${a.matchNumber}` },
                    sideB: { label: `Winner of Match ${b.matchNumber}` },
                },
                size,
            );
            Object.assign(a, { nextMatchId: match._id, nextSlot: 'A' });
            Object.assign(b, { nextMatchId: match._id, nextSlot: 'B' });
            matches.push(match);
            current.push(match);
            slot += 1;
        }
        previous = current;
    }

    return matches;
}

export async function importBracket(data) {
    const { sport, category } = data;

    if (await Match.exists({ sport, category })) {
        throw new AppError(409, 'BRACKET_EXISTS', `${category} ${sport} matches already exist`);
    }

    const departments = await Department.find();
    const departmentIds = new Map(departments.map((d) => [d.code, d._id]));
    const matches = buildBracket(data, departmentIds);

    return mongoose.connection.transaction((session) =>
        Match.insertMany(matches, { session }),
    );
}