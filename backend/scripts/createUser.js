import 'dotenv/config';
import { parseArgs } from 'node:util';
import mongoose from 'mongoose';
import { z } from 'zod';
import { connectDb } from '../src/config/db.js';
import { Department } from '../src/models/Department.js';
import { User } from '../src/models/User.js';
import { PRIVILEGED_ROLES, ROLES } from '../src/config/constants.js';

const { values } = parseArgs({
    options: {
        email: { type: 'string' },
        name: { type: 'string' },
        role: { type: 'string' },
        department: { type: 'string' },
        password: { type: 'string' },
    },
});

const parsed = z
    .object({
        email: z
            .string()
            .email()
            .transform((v) => v.toLowerCase()),
        name: z.string().min(1).max(100),
        role: z.enum(PRIVILEGED_ROLES),
        department: z.string().optional(),
        password: z.string().min(10, 'password must be at least 10 characters'),
    })
    .refine((v) => v.role !== ROLES.CAPTAIN || v.department, {
        message: 'a captain needs --department <CODE>',
        path: ['department'],
    })
    .safeParse(values);

if (!parsed.success) {
    for (const issue of parsed.error.issues) {
        console.error(`- ${issue.path.join('.')}: ${issue.message}`);
    }
    process.exit(1);
}

const { email, name, role, department, password } = parsed.data;

await connectDb();

try {
    let departmentId;

    if (department) {
        const found = await Department.findOne({ code: department.toUpperCase() });
        if (!found) throw new Error(`Department "${department}" not found`);
        departmentId = found._id;
    }

    const passwordHash = await User.hashPassword(password);

    const user = await User.findOneAndUpdate(
        { email },
        {
            $set: {
                email,
                name,
                role,
                passwordHash,
                isActive: true,
                ...(departmentId && { departmentId }),
            },
        },
        { upsert: true, new: true, setDefaultsOnInsert: true },
    );

    console.log(`Saved ${role} account for ${user.email}`);
} catch (err) {
    console.error(err.message);
    process.exitCode = 1;
} finally {
    await mongoose.disconnect();
}