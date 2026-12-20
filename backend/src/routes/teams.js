import { Router } from 'express';
import { z } from 'zod';
import { Team } from '../models/Team.js';
import { Event } from '../models/Event.js';
import { Department } from '../models/Department.js';
import { AppError } from '../utils/AppError.js';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { ROLES, EVENT_STATUS } from '../config/constants.js';
import { registerTeam, removeTeam } from '../services/teamService.js';

const router = Router({ mergeParams: true });

const memberSchema = z.object({ name: z.string().trim().min(1).max(100) });

const registerSchema = z.object({
    name: z.string().trim().min(2).max(100),
    members: z.array(memberSchema).max(30).default([]),
    departmentId: z
        .string()
        .regex(/^[a-f\d]{24}$/i, 'Invalid department id')
        .optional(),
});

const updateSchema = z
    .object({
        name: z.string().trim().min(2).max(100).optional(),
        members: z.array(memberSchema).max(30).optional(),
    })
    .refine((v) => v.name !== undefined || v.members !== undefined, {
        message: 'Provide name or members',
    });

async function loadManageableTeam(req) {
    const team = await Team.findOne({
        _id: req.params.teamId,
        eventId: req.params.eventId,
    });
    if (!team) {
        throw new AppError(404, 'TEAM_NOT_FOUND', 'Team not found');
    }

    if (req.user.role === ROLES.CAPTAIN) {
        if (!team.departmentId.equals(req.user.departmentId)) {
            throw new AppError(
                403,
                'FORBIDDEN',
                "You can only manage your own department's team",
            );
        }
        const event = await Event.findById(team.eventId);
        if (!event || event.status !== EVENT_STATUS.OPEN) {
            throw new AppError(
                409,
                'REGISTRATION_CLOSED',
                'Registration is not open for this event',
            );
        }
    }

    return team;
}

router.get('/', async (req, res) => {
    const event = await Event.findById(req.params.eventId);
    if (!event) {
        throw new AppError(404, 'EVENT_NOT_FOUND', 'Event not found');
    }
    const teams = await Team.find({ eventId: event._id })
        .populate('departmentId', 'name code')
        .sort({ createdAt: 1 });
    res.json(teams);
});

router.get('/:teamId', async (req, res) => {
    const team = await Team.findOne({
        _id: req.params.teamId,
        eventId: req.params.eventId,
    }).populate('departmentId', 'name code');
    if (!team) {
        throw new AppError(404, 'TEAM_NOT_FOUND', 'Team not found');
    }
    res.json(team);
});

router.post(
    '/',
    requireLogin,
    requireRole(ROLES.CAPTAIN, ROLES.ADMIN),
    async (req, res) => {
        const data = registerSchema.parse(req.body);

        let departmentId;
        if (req.user.role === ROLES.CAPTAIN) {
            departmentId = req.user.departmentId;
        } else {
            if (!data.departmentId) {
                throw new AppError(
                    400,
                    'DEPARTMENT_REQUIRED',
                    'Admins must say which department the team belongs to',
                );
            }
            const department = await Department.findById(data.departmentId);
            if (!department) {
                throw new AppError(404, 'DEPARTMENT_NOT_FOUND', 'Department not found');
            }
            departmentId = department._id;
        }

        const team = await registerTeam({
            eventId: req.params.eventId,
            departmentId,
            name: data.name,
            members: data.members,
            userId: req.user._id,
        });

        const populated = await Team.findById(team._id).populate(
            'departmentId',
            'name code',
        );
        res.status(201).json(populated);
    },
);

router.patch(
    '/:teamId',
    requireLogin,
    requireRole(ROLES.CAPTAIN, ROLES.ADMIN),
    async (req, res) => {
        const data = updateSchema.parse(req.body);
        const team = await loadManageableTeam(req);

        if (data.name !== undefined) team.name = data.name;
        if (data.members !== undefined) team.members = data.members;
        await team.save();

        const populated = await Team.findById(team._id).populate(
            'departmentId',
            'name code',
        );
        res.json(populated);
    },
);

router.delete(
    '/:teamId',
    requireLogin,
    requireRole(ROLES.CAPTAIN, ROLES.ADMIN),
    async (req, res) => {
        const team = await loadManageableTeam(req);
        await removeTeam(team);
        res.status(204).end();
    },
);

export default router;