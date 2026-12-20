import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDb } from '../src/config/db.js';
import { Event } from '../src/models/Event.js';
import { EVENT_STATUS_LIST } from '../src/config/constants.js';

const [name, maxTeams = '4', status = 'open'] = process.argv.slice(2);

if (!name || !EVENT_STATUS_LIST.includes(status)) {
    console.error(
        `Usage: node scripts/createTestEvent.js "Event name" [maxTeams] [${EVENT_STATUS_LIST.join('|')}]`,
    );
    process.exit(1);
}

await connectDb();

try {
    const event = await Event.create({
        name,
        sport: name,
        maxTeams: Number(maxTeams),
        status,
    });
    console.log(`Created event "${event.name}" with id ${event.id}`);
} catch (err) {
    console.error(err.message);
    process.exitCode = 1;
} finally {
    await mongoose.disconnect();
}