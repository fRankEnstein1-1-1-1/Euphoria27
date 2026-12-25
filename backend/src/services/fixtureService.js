import mongoose from 'mongoose';
import { Match } from '../models/Match.js';
import { Department } from '../models/Department.js';
import { buildBracket } from './bracketService.js';
import { roundRobin } from './leagueService.js';
import { parseCsv } from '../utils/csv.js';
import { AppError } from '../utils/AppError.js';
import { LEAGUE_STAGE, MATCH_FORMAT, MATCH_FORMAT_LIST } from '../config/constants.js';

const COLUMNS = [
    'category', 'sport', 'format', 'stage', 'matchNumber', 'date',
    'startTime', 'endTime', 'venue', 'teamA', 'teamAName', 'teamB', 'teamBName',
];

const ROUND_NAMES = { league: 'League', super4: 'Super 4', final: 'Final' };

function readRows(csv) {
    const [header, ...lines] = parseCsv(csv);
    const names = header.map((h) => h.toLowerCase());
    const missing = COLUMNS.filter((c) => !names.includes(c.toLowerCase()));

    if (missing.length) {
        throw new AppError(400, 'INVALID_SHEET', `Missing columns: ${missing.join(', ')}`);
    }

    return lines
        .map((cells, i) => {
            const row = { line: i + 2, empty: cells.every((c) => !c) };
            for (const column of COLUMNS) {
                row[column] = cells[names.indexOf(column.toLowerCase())] ?? '';
            }
            return row;
        })
        .filter((row) => !row.empty);
}

function toDate(date, time) {
    const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(date);
    const indian = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(date);
    const clock = /^([01]?\d|2[0-3]):([0-5]\d)(:00)?$/.exec(time);
    if ((!iso && !indian) || !clock) return null;

    const [y, m, d] = iso ? iso.slice(1) : indian.slice(1).reverse();
    const day = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    const check = new Date(`${day}T00:00:00Z`);
    if (Number.isNaN(check.getTime()) || !check.toISOString().startsWith(day)) return null;

    return new Date(`${day}T${clock[1].padStart(2, '0')}:${clock[2]}:00+05:30`);
}

function checkRow(row, departments, fail) {
    for (const column of ['category', 'sport', 'matchNumber', 'date', 'startTime']) {
        if (!row[column]) fail(row, `${column} is empty`);
    }

    row.format = row.format.toLowerCase();
    row.stage = row.stage.toLowerCase().replace(/\s/g, '');
    row.number = Number(row.matchNumber);
    row.startsAt = toDate(row.date, row.startTime);
    row.endsAt = row.endTime ? toDate(row.date, row.endTime) : undefined;

    if (!MATCH_FORMAT_LIST.includes(row.format)) fail(row, 'format must be knockout or league');
    if (!Number.isInteger(row.number) || row.number < 1) fail(row, 'matchNumber must be 1 or more');
    if (row.date && row.startTime && !row.startsAt) fail(row, 'Invalid date or start time');
    if (row.endsAt === null) fail(row, 'Invalid end time');
    if (row.endsAt && row.startsAt && row.endsAt <= row.startsAt) {
        fail(row, 'endTime must be after startTime');
    }

    for (const key of ['teamA', 'teamB']) {
        row[key] = row[key].toUpperCase();
        if (row[key] && !departments.has(row[key])) fail(row, `Unknown department code: ${row[key]}`);
    }
    if (row.teamA && row.teamA === row.teamB) fail(row, 'A department cannot play itself');
}

function toSide(row, key, departments) {
    const department = departments.get(row[key]);
    return {
        teamName: row[`${key}Name`] || department.name,
        departmentCode: department.code,
        departmentId: department._id,
    };
}

const baseMatch = (row) => ({
    category: row.category,
    sport: row.sport,
    venue: row.venue,
    matchNumber: row.number,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
});

function buildKnockout(rows, departments) {
    const count = (rows.length + 1) / 2;
    if (!Number.isInteger(Math.log2(count))) {
        throw new Error('Knockout needs 1, 3, 7 or 15 rows, including later rounds');
    }

    const firstRound = rows.slice(0, count);
    const later = rows.slice(count);

    if (firstRound.some((r) => !r.teamA || !r.teamB)) {
        throw new Error('Every first-round match needs both teams');
    }
    if (later.some((r) => r.teamA || r.teamB)) {
        throw new Error('Leave teams blank in later rounds');
    }

    const codes = firstRound.flatMap((r) => [r.teamA, r.teamB]);
    if (new Set(codes).size !== codes.length) {
        throw new Error('A department appears twice in the first round');
    }

    const slot = ({ venue, startsAt, endsAt }) => ({ venue, startsAt, endsAt });
    const side = (row, key) => ({
        code: row[key],
        name: toSide(row, key, departments).teamName,
    });

    return buildBracket(
        {
            category: rows[0].category,
            sport: rows[0].sport,
            firstRound: firstRound.map((r) => ({
                ...slot(r),
                matchNumber: r.number,
                teamA: side(r, 'teamA'),
                teamB: side(r, 'teamB'),
            })),
            laterRounds: later.map(slot),
        },
        new Map([...departments].map(([code, d]) => [code, d._id])),
    );
}

function buildLeagueFromRows(rows, departments) {
    const inStage = (stage) => rows.filter((r) => r.stage === stage);
    const league = inStage(LEAGUE_STAGE.LEAGUE);
    const superFour = inStage(LEAGUE_STAGE.SUPER_FOUR);
    const final = inStage(LEAGUE_STAGE.FINAL);

    if (league.length + superFour.length + final.length !== rows.length) {
        throw new Error('stage must be league, super4 or final');
    }
    if (league.some((r) => !r.teamA || !r.teamB)) {
        throw new Error('Every league match needs both teams');
    }

    const teams = new Set(league.flatMap((r) => [r.teamA, r.teamB]));
    const pairs = new Set(league.map((r) => [r.teamA, r.teamB].sort().join('-')));
    const expected = (teams.size * (teams.size - 1)) / 2;

    if (teams.size < 4 || pairs.size !== expected || league.length !== expected) {
        throw new Error('League needs 4+ teams, each pair playing exactly once');
    }
    if (superFour.length !== 6 || final.length !== 1) {
        throw new Error('League needs 6 super4 rows and 1 final row');
    }
    if ([...superFour, ...final].some((r) => r.teamA || r.teamB)) {
        throw new Error('Leave teams blank in super4 and final');
    }

    const ranked = (rank, from) => ({ sourceRank: rank, label: `${from} #${rank}` });
    const superPairs = roundRobin([1, 2, 3, 4]);

    const toMatch = (row, sideA, sideB) => ({
        ...baseMatch(row),
        format: MATCH_FORMAT.LEAGUE,
        stage: row.stage,
        round: ROUND_NAMES[row.stage],
        sideA,
        sideB,
    });

    return [
        ...league.map((r) =>
            toMatch(r, toSide(r, 'teamA', departments), toSide(r, 'teamB', departments)),
        ),
        ...superFour.map((r, i) =>
            toMatch(r, ranked(superPairs[i][0], 'League'), ranked(superPairs[i][1], 'League')),
        ),
        toMatch(final[0], ranked(1, 'Super 4'), ranked(2, 'Super 4')),
    ];
}

const key = (m) => `${m.category}|${m.sport}`.toLowerCase();

export async function previewFixtures(csv) {
    const rows = readRows(csv);
    const list = await Department.find();
    const departments = new Map(list.map((d) => [d.code, d]));
    const existing = new Set((await Match.find().select('category sport')).map(key));

    const errors = [];
    const fail = (row, message) => errors.push({ row: row.line, message });
    const groups = new Map();

    if (!rows.length) errors.push({ row: 1, message: 'The sheet has no matches' });

    for (const row of rows) {
        checkRow(row, departments, fail);
        const group = groups.get(key(row)) ?? [];
        groups.set(key(row), [...group, row]);
    }

    const matches = [];
    const summary = [];

    if (!errors.length) {
        for (const [groupKey, group] of groups) {
            group.sort((a, b) => a.number - b.number);
            const [first] = group;
            const { category, sport, format } = first;

            if (existing.has(groupKey)) {
                fail(first, `${category} ${sport} is already imported`);
                continue;
            }
            if (group.some((r) => r.category !== category || r.sport !== sport || r.format !== format)) {
                fail(first, `${sport}: spelling and format must be the same in every row`);
                continue;
            }
            if (group.some((r, i) => r.number !== i + 1)) {
                fail(first, `${sport}: match numbers must be 1 to ${group.length}, no repeats`);
                continue;
            }

            try {
                const build = format === MATCH_FORMAT.LEAGUE ? buildLeagueFromRows : buildKnockout;
                const built = build(group, departments).map((data) => new Match(data));
                await Promise.all(built.map((m) => m.validate()));
                matches.push(...built);
                summary.push({ category, sport, format, matches: built.length });
            } catch (err) {
                fail(first, `${sport}: ${err.message}`);
            }
        }
    }

    return { valid: errors.length === 0, errors, summary, matches };
}

export async function importFixtures(csv) {
    const { valid, errors, summary, matches } = await previewFixtures(csv);

    if (!valid) {
        throw new AppError(400, 'INVALID_SHEET', 'Fix the sheet and preview again', errors);
    }

    await mongoose.connection.transaction((session) => Match.insertMany(matches, { session }));

    return { imported: matches.length, summary };
}