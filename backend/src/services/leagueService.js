import mongoose from 'mongoose';
import { Match } from '../models/Match.js';
import { Department } from '../models/Department.js';
import { AppError } from '../utils/AppError.js';
import { LEAGUE_STAGE, MATCH_FORMAT, MATCH_STATUS } from '../config/constants.js';

const NEXT_STAGE = {
    [LEAGUE_STAGE.LEAGUE]: { stage: LEAGUE_STAGE.SUPER_FOUR, qualifiers: 4 },
    [LEAGUE_STAGE.SUPER_FOUR]: { stage: LEAGUE_STAGE.FINAL, qualifiers: 2 },
};

const ROUND_NAMES = {
    [LEAGUE_STAGE.LEAGUE]: 'League',
    [LEAGUE_STAGE.SUPER_FOUR]: 'Super 4',
    [LEAGUE_STAGE.FINAL]: 'Final',
};

export function roundRobin(entries) {
    const rotation = [...entries];
    if (rotation.length % 2) rotation.push(null);
    const pairs = [];

    for (let round = 0; round < rotation.length - 1; round += 1) {
        for (let i = 0; i < rotation.length / 2; i += 1) {
            const pair = [rotation[i], rotation[rotation.length - 1 - i]];
            if (pair[0] !== null && pair[1] !== null) pairs.push(pair);
        }
        rotation.splice(1, 0, rotation.pop());
    }
    return pairs;
}

export function buildLeague(data, departmentIds) {
    const { category, sport, teams, startDate, times, matchMinutes, venue } = data;

    if (teams.length < 4 || new Set(teams.map((t) => t.code)).size !== teams.length) {
        throw new AppError(400, 'INVALID_LEAGUE', 'A league needs at least 4 different departments');
    }

    const sides = teams.map(({ name, code }) => {
        const departmentId = departmentIds.get(code);
        if (!departmentId) {
            throw new AppError(400, 'UNKNOWN_DEPARTMENT', `Unknown department code: ${code}`);
        }
        return { teamName: name, departmentCode: code, departmentId };
    });

    const rankSide = (rank, from) => ({ sourceRank: rank, label: `${from} #${rank}` });

    const fixtures = [
        ...roundRobin(sides).map((pair) => [LEAGUE_STAGE.LEAGUE, pair]),
        ...roundRobin([1, 2, 3, 4]).map((pair) => [
            LEAGUE_STAGE.SUPER_FOUR,
            pair.map((rank) => rankSide(rank, 'League')),
        ]),
        [LEAGUE_STAGE.FINAL, [1, 2].map((rank) => rankSide(rank, 'Super 4'))],
    ];

    return fixtures.map(([stage, [sideA, sideB]], i) => {
        const day = Math.floor(i / times.length);
        const first = new Date(`${startDate}T${times[i % times.length]}:00+05:30`);
        const startsAt = new Date(first.getTime() + day * 24 * 60 * 60 * 1000);

        return {
            category,
            sport,
            venue,
            format: MATCH_FORMAT.LEAGUE,
            stage,
            round: ROUND_NAMES[stage],
            matchNumber: i + 1,
            startsAt,
            endsAt: new Date(startsAt.getTime() + matchMinutes * 60 * 1000),
            sideA,
            sideB,
        };
    });
}

export async function importLeague(data) {
    const { sport, category } = data;

    if (await Match.exists({ sport, category })) {
        throw new AppError(409, 'MATCHES_EXIST', `${category} ${sport} matches already exist`);
    }

    const departments = await Department.find();
    const departmentIds = new Map(departments.map((d) => [d.code, d._id]));
    const matches = buildLeague(data, departmentIds);

    return mongoose.connection.transaction((session) =>
        Match.insertMany(matches, { session }),
    );
}

export function computeStandings(matches) {
    const table = new Map();

    for (const match of matches) {
        for (const [key, side, other] of [
            ['A', match.sideA, match.sideB],
            ['B', match.sideB, match.sideA],
        ]) {
            if (!side.departmentCode) continue;

            const row = table.get(side.departmentCode) ?? {
                departmentCode: side.departmentCode,
                departmentId: side.departmentId,
                teamName: side.teamName,
                played: 0,
                wins: 0,
                losses: 0,
                scored: 0,
                difference: 0,
            };
            table.set(side.departmentCode, row);

            if (match.status !== MATCH_STATUS.COMPLETED) continue;

            row.played += 1;
            row[match.winnerSide === key ? 'wins' : 'losses'] += 1;
            row.scored += side.score;
            row.difference += side.score - other.score;
        }
    }

    return [...table.values()].sort(
        (a, b) =>
            b.wins - a.wins ||
            b.difference - a.difference ||
            b.scored - a.scored ||
            a.departmentCode.localeCompare(b.departmentCode),
    );
}

export async function getStandings({ sport, category, stage }) {
    const matches = await Match.find({ sport, category, stage, format: MATCH_FORMAT.LEAGUE });
    return computeStandings(matches);
}

const isLevel = (a, b) =>
    a.wins === b.wins && a.difference === b.difference && a.scored === b.scored;

export async function advanceLeague(match, session) {
    const next = NEXT_STAGE[match.stage];
    if (!next) return [];

    const { sport, category, format } = match;
    const nextFilter = { sport, category, format, stage: next.stage };

    await Match.updateMany(nextFilter, { $set: { updatedAt: new Date() } }, { session });

    const current = await Match.find({ sport, category, format, stage: match.stage }).session(session);
    if (current.some((m) => m.status !== MATCH_STATUS.COMPLETED)) return [];

    const table = computeStandings(current);
    let qualified = table.slice(0, next.qualifiers);

    const firstOut = table[next.qualifiers];
    if (firstOut) {
        qualified = qualified.filter((row) => !isLevel(row, firstOut));
    }

    const upcoming = await Match.find(nextFilter).session(session);

    for (const fixture of upcoming) {
        for (const side of [fixture.sideA, fixture.sideB]) {
            const row = qualified[side.sourceRank - 1];
            if (!row) continue;
            side.teamName = row.teamName;
            side.departmentCode = row.departmentCode;
            side.departmentId = row.departmentId;
        }
        await fixture.save({ session });
    }

    return qualified.map((row) => row.departmentCode);
}