import { Router } from 'express';
import { z } from 'zod';
import { Department } from '../models/Department.js';
import { AppError } from '../utils/AppError.js';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { ROLES } from '../config/constants.js';

const router = Router();

const createSchema = z.object({
    name: z.string().trim().min(2).max(100),
    code: z
        .string()
        .trim()
        .min(2)
        .max(12)
        .transform((v) => v.toUpperCase()),
});

router.get('/', async (req, res) => {
    const departments = await Department.find().sort({ name: 1 });
    res.json(departments);
});

router.get('/:id', async (req, res) => {
    const department = await Department.findById(req.params.id);
    if (!department) {
        throw new AppError(404, 'DEPARTMENT_NOT_FOUND', 'Department not found');
    }
    res.json(department);
});

router.post('/', requireLogin, requireRole(ROLES.ADMIN), async (req, res) => {
    const data = createSchema.parse(req.body);
    const department = await Department.create(data);
    res.status(201).json(department);
});

export default router;