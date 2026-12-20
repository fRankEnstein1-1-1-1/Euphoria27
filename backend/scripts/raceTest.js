import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDb } from '../src/config/db.js';
import { Department } from '../src/models/Department.js';
import { Event } from '../src/models/Event.js';
import { Team } from '../src/models/Team.js';
import { registerTeam } from '../src/services/teamService.js';

await connectDb();

const stamp = Date.now();
let departments = [];
let event;

try {
    departments = await Department.insertMany(
        Array.from({ length: 6 }, (_, i) => ({
            name: `Race Dept ${stamp} ${i}`,
            code: `R${i}${String(stamp).slice(-5)}`,
        })),
    );

    event = await Event.create({
        name: `Race Event ${stamp}`,
        sport: 'Race',
        maxTeams: 2,
        status: 'open',
    });

    const results = await Promise.allSettled(
        departments.map((d, i) =>
            registerTeam({
                eventId: event._id,
                departmentId: d._id,
                name: `Team ${i}`,
                members: [],
                userId: new mongoose.Types.ObjectId(),
            }),
        ),
    );

    const succeeded = results.filter((r) => r.status === 'fulfilled').length;
    const failures = results
        .filter((r) => r.status === 'rejected')
        .map((r) => r.reason.code || r.reason.message);
    const finalEvent = await Event.findById(event._id);
    const teamsInDb = await Team.countDocuments({ eventId: event._id });

    console.log({
        succeeded,
        failures,
        teamCount: finalEvent.teamCount,
        teamsInDb,
    });
    console.log(
        succeeded === 2 && teamsInDb === 2 && finalEvent.teamCount === 2
            ? 'PASS'
            : 'FAIL',
    );
} finally {
    if (event) {
        await Team.deleteMany({ eventId: event._id });
        await Event.deleteOne({ _id: event._id });
    }
    await Department.deleteMany({ _id: { $in: departments.map((d) => d._id) } });
    await mongoose.disconnect();
}