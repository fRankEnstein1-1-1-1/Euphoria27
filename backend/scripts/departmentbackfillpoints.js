import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDb } from '../src/config/db.js';
import { Department } from '../src/models/Department.js';

await connectDb();

const result = await Department.updateMany(
    { totalPoints: { $exists: false } },
    { $set: { totalPoints: 0 } },
);

console.log(`Updated ${result.modifiedCount} departments`);
await mongoose.disconnect();