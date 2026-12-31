import 'dotenv/config';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { COOKIE_NAME } from '../src/utils/session.js';
import { User } from '../src/models/User.js';
import { WIN_POINTS as W } from '../src/config/points.js';
import { Match } from '../src/models/Match.js';

const DB_NAME = 'euphoria_e2e';
let base;
let passed = 0;
const failures = [];

function check(name, condition, extra) {
    if (condition) passed += 1;
    else failures.push(name);
    console.log(`${condition ? 'PASS' : 'FAIL'}  ${name}`);
    if (!condition && extra !== undefined) console.log('      got:', JSON.stringify(extra).slice(0, 400));
}

async function call(method, path, { as, body, headers = {} } = {}) {
    const res = await fetch(base + path, {
        method,
        headers: {
            ...(body && { 'Content-Type': 'application/json' }),
            ...(as && { Cookie: as.cookie }),
            ...headers,
        },
        body: body && JSON.stringify(body),
    });
    const text = await res.text();
    await new Promise((resolve) => setTimeout(resolve, 30));
    return { status: res.status, data: text ? JSON.parse(text) : null, etag: res.headers.get('etag') };
}

async function makeUser(role) {
    const user = await User.create({ email: `${role}-${new mongoose.Types.ObjectId()}@test.local`, name: role, role });
    const token = jwt.sign({ sub: user.id, pw: true }, process.env.JWT_SECRET, { expiresIn: '1h' });
    return { id: user.id, cookie: `${COOKIE_NAME}=${token}` };
}

const CODES = ['CIVIL', 'CSE', 'ECE', 'EEE', 'IT'];
const HEADER = 'category,sport,format,stage,matchNumber,date,startTime,endTime,venue,teamA,teamAName,teamB,teamBName';

function buildCsv() {
    const rows = [HEADER];
    let number = 0;
    const league = (stage, a = '', b = '') => {
        number += 1;
        rows.push(`Sports,Cricket,league,${stage},${number},2027-01-10,09:00,11:00,Ground,${a},,${b},`);
    };
    for (let i = 0; i < CODES.length; i += 1) {
        for (let j = i + 1; j < CODES.length; j += 1) league('league', CODES[i], CODES[j]);
    }
    for (let i = 0; i < 6; i += 1) league('super4');
    league('final');
    [['CSE', 'IT'], ['ECE', 'EEE'], ['', '']].forEach(([a, b], i) => {
        rows.push(`Arts,Quiz,knockout,,${i + 1},2027-01-12,1${i}:00,1${i}:30,Hall,${a},,${b},`);
    });
    return rows.join('\n');
}

const leagueWinners = { 'CSE-EEE': 'CSE', 'ECE-EEE': 'ECE', 'ECE-IT': 'ECE', 'CSE-ECE': 'CSE', 'CSE-IT': 'IT', 'EEE-IT': 'EEE' };
const sidesOf = (m) => [m.sideA.departmentCode, m.sideB.departmentCode];

function scoreFor(m) {
    const [a, b] = sidesOf(m);
    const key = [a, b].sort().join('-');
    const winner = (m.stage === 'league' && leagueWinners[key]) || [a, b].sort()[0];
    return winner === a ? { scoreA: 10, scoreB: 5 } : { scoreA: 5, scoreB: 10 };
}

async function run() {
    const admin = await makeUser('admin');
    const scorer = await makeUser('scorer');
    const viewer = await makeUser('viewer');

    const list = async (query) => (await call('GET', `/matches?${query}`)).data;
    const finish = (m, body = scoreFor(m), as = admin) => call('POST', `/matches/${m.id}/finish`, { as, body });

    console.log('\n--- Departments and access ---');
    for (const code of CODES) {
        await call('POST', '/departments', { as: admin, body: { code, name: `${code} Dept` } });
    }
    check('5 departments created', (await call('GET', '/departments')).data.length === 5);

    const csv = buildCsv();
    check('signed out cannot preview', (await call('POST', '/fixtures/preview', { body: { csv } })).status === 401);
    check('viewer cannot import', (await call('POST', '/fixtures/import', { as: viewer, body: { csv } })).status === 403);
    check('scorer cannot announce', (await call('POST', '/notifications', { as: scorer, body: { title: 'x', message: 'x' } })).status === 403);

    console.log('\n--- Import ---');
    const bad = await call('POST', '/fixtures/preview', { as: admin, body: { csv: csv.replace('CSE,,IT', 'XYZ,,IT') } });
    check('preview flags unknown department', bad.data?.valid === false, bad.data);
    const preview = await call('POST', '/fixtures/preview', { as: admin, body: { csv } });
    check('good sheet previews as valid', preview.data?.valid === true, preview.data?.errors ?? preview.data);
    check('preview saves nothing', (await list('')).length === 0);
    const imported = await call('POST', '/fixtures/import', { as: admin, body: { csv } });
    check('20 matches imported', imported.data?.imported === 20, imported.data);
    check('second import is rejected', (await call('POST', '/fixtures/import', { as: admin, body: { csv } })).status === 400);

    console.log('\n--- Knockout and scorer ---');
    const [q1, q2, qFinal] = await list('sport=Quiz');
    check('empty side cannot be scored', (await finish(qFinal, { scoreA: 1, scoreB: 0 })).data.error?.code === 'SIDES_NOT_READY');
    check('unassigned scorer is refused', (await finish(q1, undefined, scorer)).status === 403);
    check('viewer cannot finish', (await finish(q1, undefined, viewer)).status === 403);
    await call('PATCH', `/matches/${q1.id}`, { as: admin, body: { scorerId: scorer.id } });
    const live = await call('PATCH', `/matches/${q1.id}/score`, { as: scorer, body: { scoreA: 3, scoreB: 2 } });
    check('assigned scorer sets live score', live.data?.status === 'live', live.data);
    check('tie needs a winner', (await finish(q2, { scoreA: 4, scoreB: 4 })).data.error?.code === 'WINNER_REQUIRED');

    const both = await Promise.all([finish(q1, scoreFor(q1), scorer), finish(q2)]);
    check('both semi-finals finish together', both.every((r) => r.status === 200), both.map((r) => r.data));
    let final = (await call('GET', `/matches/${qFinal.id}`)).data;
    check('winners move into the final', sidesOf(final).join() === 'CSE,ECE', final);
    check('second finish is rejected', (await finish(q1)).status === 409);
    check('finished match cannot be edited', (await call('PATCH', `/matches/${q1.id}`, { as: admin, body: { venue: 'X' } })).status === 409);

    const twice = await Promise.all([1, 2].map(() => finish(final, { scoreA: 2, scoreB: 2, winnerSide: 'B' })));
    check('double click finishes only once', twice.map((r) => r.status).sort().join() === '200,409', twice.map((r) => r.data));

    console.log('\n--- League ---');
    const playStage = async (stage) => {
        const matches = await list(`sport=Cricket&stage=${stage}&status=scheduled`);
        for (const m of matches.slice(0, -2)) await finish(m);
        const last = await Promise.all(matches.slice(-2).map((m) => finish(m)));
        check(`${stage}: last two finish together`, last.every((r) => r.status === 200), last.map((r) => r.data));
    };

    await playStage('league');
    let superFour = await list('sport=Cricket&stage=super4');
    check('tie at 4th place fills nothing', superFour.every((m) => sidesOf(m).every((c) => !c)), superFour.map(sidesOf));

    const tieBreak = await call('POST', '/matches', {
        as: admin,
        body: {
            category: 'Sports', sport: 'Cricket', format: 'league', stage: 'league',
            startsAt: '2027-01-10T15:00:00+05:30',
            sideA: { departmentCode: 'EEE' }, sideB: { departmentCode: 'IT' },
        },
    });
    check('admin creates tie-breaker', tieBreak.status === 201, tieBreak.data);
    await finish(tieBreak.data);
    superFour = await list('sport=Cricket&stage=super4');
    const qualified = [...new Set(superFour.flatMap(sidesOf))].sort().join();
    check('correct top 4 reach Super 4', qualified === 'CIVIL,CSE,ECE,EEE', qualified);

    await playStage('super4');
    const [leagueFinal] = await list('sport=Cricket&stage=final');
    check('top 2 reach the final', sidesOf(leagueFinal).sort().join() === 'CIVIL,CSE', sidesOf(leagueFinal));
    await finish(leagueFinal);

    console.log('\n--- Leaderboard and cache ---');
    const expected = {
        CIVIL: 4 * W.league + 3 * W.super4 + W.final,
        CSE: 2 * W.league + 2 * W.super4 + W.knockout,
        ECE: 2 * W.league + W.super4 + 2 * W.knockout,
        EEE: 2 * W.league,
        IT: W.league,
    };
    const totals = (rows) => CODES.map((c) => rows.find((r) => r.code === c)?.totalPoints).join();
    const want = CODES.map((c) => expected[c]).join();
    const board = (await call('GET', '/leaderboard')).data;
    check('points are correct', totals(board) === want, { got: totals(board), want });
    const recalculated = await call('POST', '/leaderboard/recalculate', { as: admin });
    check('recalculate gives the same totals', totals(recalculated.data) === want, recalculated.data);

    const first = await call('GET', '/snapshot');
    const same = await call('GET', '/snapshot', { headers: { 'If-None-Match': first.etag, 'Cache-Control': 'max-age=0' } });
    check('unchanged snapshot returns 304', same.status === 304, same.status);

    console.log('\n--- Notifications ---');
    const inbox = (await call('GET', '/notifications')).data;
    check('one notification per finished match', inbox.length === 21, inbox.length);
    check('finals are marked', inbox.filter((n) => n.type === 'final').length === 2);
    await call('POST', '/notifications/seen', { as: viewer });
    const note = await call('POST', '/notifications', { as: admin, body: { title: 'Hi', message: 'Test' } });
    check('admin announces', note.status === 201, note.data);
    check('unread count is 1', (await call('GET', '/notifications/unread', { as: viewer })).data.count === 1);
    const changed = await call('GET', '/snapshot', { headers: { 'If-None-Match': first.etag, 'Cache-Control': 'max-age=0' } });
    check('snapshot refreshes after a change', changed.status === 200 && changed.data.notifications[0].title === 'Hi', changed.status);
    check('admin deletes it', (await call('DELETE', `/notifications/${note.data.id}`, { as: admin })).status === 204);

    console.log('\n--- Admin accounts ---');
    const password = 'temp-password-123';
    const details = { name: 'Temp Scorer', email: 'temp.scorer@test.local', password };

    check('viewer cannot list users', (await call('GET', '/admin/users', { as: viewer })).status === 403);
    check('scorer cannot list users', (await call('GET', '/admin/users', { as: scorer })).status === 403);

    const created = await call('POST', '/admin/users/scorers', { as: admin, body: details });
    check('admin creates a scorer', created.status === 201, created.data);
    check('password hash is not returned', !created.data.passwordHash);
    check('duplicate email is rejected', (await call('POST', '/admin/users/scorers', { as: admin, body: details })).status === 409);

    const tempId = created.data.id;
    const temp = {
        cookie: `${COOKIE_NAME}=${jwt.sign({ sub: tempId, pw: true }, process.env.JWT_SECRET, { expiresIn: '1h' })}`,
    };

    const extra = await call('POST', '/matches', {
        as: admin,
        body: {
            category: 'Arts',
            sport: 'Chess',
            startsAt: '2027-01-13T10:00:00+05:30',
            scorerId: tempId,
            sideA: { departmentCode: 'CSE' },
            sideB: { departmentCode: 'IT' },
        },
    });

    check('match assigned to new scorer', extra.status === 201, extra.data);

    const score = (as) => call('PATCH', `/matches/${extra.data.id}/score`, {
        as,
        body: { scoreA: 1, scoreB: 0 },
    });

    const remove = (id) => call('DELETE', `/admin/users/${id}`, { as: admin });

    check('new scorer can score', (await score(temp)).status === 200);
    check('assigned scorer cannot be deleted', (await remove(tempId)).data?.error?.code === 'SCORER_ASSIGNED');

    const setRole = (body) => call('PATCH', `/admin/users/${tempId}/role`, { as: admin, body });

    check('scorer is demoted to viewer', (await setRole({ role: 'viewer' })).status === 200);
    check('demoted scorer cannot score', (await score(temp)).status === 403);
    check('viewer is promoted to scorer', (await setRole({ role: 'scorer', password })).status === 200);

    const newPassword = 'another-password-456';
    const reset = await call('PATCH', `/admin/users/${tempId}/password`, {
        as: admin,
        body: { password: newPassword },
    });

    const stored = await User.findById(tempId).select('+passwordHash');
    check('password reset works', reset.status === 200 && (await stored.verifyPassword(newPassword)));

    await call('PATCH', `/matches/${extra.data.id}`, { as: admin, body: { scorerId: scorer.id } });
    check('scorer deleted after reassigning', (await remove(tempId)).status === 204);
    check('deleted account is signed out', (await score(temp)).status === 401);

    const kept = await Match.findById(extra.data.id);
    check('score history keeps the name', kept.history[0].bySnapshot?.name === 'Temp Scorer', kept.history);

    await call('POST', `/matches/${extra.data.id}/finish`, { as: scorer, body: { scoreA: 1, scoreB: 0 } });
    check('scorer of finished matches can be deleted', (await remove(scorer.id)).status === 204);
    check('old snapshots stay private', (await list('')).every((m) => !m.scorerSnapshot));
    check('admin cannot delete own account', (await remove(admin.id)).data?.error?.code === 'CANNOT_DELETE_SELF');
}

let server;

try {
    await mongoose.connect(process.env.MONGO || process.env.MONGODB_URI, { dbName: DB_NAME });
    if (mongoose.connection.name !== DB_NAME) throw new Error('Wrong database, stopping');
    await mongoose.connection.dropDatabase();
    for (const model of Object.values(mongoose.models)) await model.syncIndexes();

    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}/api/v1`;

    await run();
} catch (err) {
    failures.push('script stopped early');
    console.error('\nStopped:', err);
} finally {
    console.log(`\n${passed} passed, ${failures.length} failed`);
    for (const name of failures) console.log(' -', name);
    process.exitCode = failures.length ? 1 : 0;
    server?.close();
    await mongoose.disconnect();
}