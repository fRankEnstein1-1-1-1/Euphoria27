import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import mongoose from 'mongoose';
import { connectDb } from '../src/config/db.js';
import { Department } from '../src/models/Department.js';
import { Match } from '../src/models/Match.js';
import { importBracket } from '../src/services/bracketService.js';

const file = new URL('../data/cricket.json', import.meta.url);
const data = JSON.parse(await readFile(file, 'utf8'));

await connectDb();

try {
    if (process.argv.includes('--reset')) {
        if (process.env.NODE_ENV === 'production') throw new Error('Reset is blocked in production');
        await Match.deleteMany({ sport: data.sport, category: data.category });
    }

    for (const team of data.firstRound.flatMap((m) => [m.teamA, m.teamB])) {
        await Department.updateOne(
            { code: team.code },
            { $setOnInsert: { name: `${team.code} Department` } },
            { upsert: true },
        );
    }

    const matches = await importBracket(data);
    for (const m of matches) {
        const a = m.sideA.departmentCode ?? m.sideA.label;
        const b = m.sideB.departmentCode ?? m.sideB.label;
        console.log(`${m.matchNumber}. ${m.round}: ${a} vs ${b} (${m.day})  ${m.id}`);
    }
} catch (err) {
    console.error(err.message);
    process.exitCode = 1;
} finally {
    await mongoose.disconnect();
}