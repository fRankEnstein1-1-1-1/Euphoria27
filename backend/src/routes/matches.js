import { Router } from 'express';
import { z } from 'zod';
import { Match } from '../models/Match.js';
import { findMatch, saveMatch, updateScore, finishMatch } from '../services/matchService.js';
import { getStandings } from '../services/leagueService.js';
import { requireLogin, requireRole } from '../middleware/auth.js';
import {
    LEAGUE_STAGE_LIST,
    MATCH_FORMAT_LIST,
    MATCH_STATUS_LIST,
    ROLES,
    SIDE_LIST,
} from '../config/constants.js';

const router = Router();

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid id');
const date = z.iso.datetime({ offset: true });
const score = z.number().int().min(0);

const sideSchema = z.strictObject({
    departmentCode: z.string().trim().min(2).max(12).nullish(),
    teamName: z.string().trim().max(100).optional(),
    label: z.string().trim().max(100).optional(),
});

const createSchema = z.strictObject({
    category: z.string().trim().min(1).max(50),
    sport: z.string().trim().min(1).max(50),
    format: z.enum(MATCH_FORMAT_LIST).optional(),
    stage: z.enum(LEAGUE_STAGE_LIST).optional(),
    round: z.string().trim().max(50).optional(),
    matchNumber: z.number().int().min(1).optional(),
    venue: z.string().trim().max(100).optional(),
    startsAt: date,
    endsAt: date.optional(),
    sideA: sideSchema.optional(),
    sideB: sideSchema.optional(),
    scorerId: objectId.nullish(),
    nextMatchId: objectId.nullish(),
    nextSlot: z.enum(SIDE_LIST).nullish(),
});

const editSchema = createSchema.partial();

const listSchema = z.object({
    sport: z.string().optional(),
    category: z.string().optional(),
    format: z.enum(MATCH_FORMAT_LIST).optional(),
    stage: z.enum(LEAGUE_STAGE_LIST).optional(),
    day: z.iso.date().optional(),
    status: z.enum(MATCH_STATUS_LIST).optional(),
});

const standingsSchema = z.object({
    sport: z.string().min(1),
    category: z.string().min(1),
    stage: z.enum(['league', 'super4']).default('league'),
});

const scoreSchema = z.strictObject({ scoreA: score, scoreB: score });
const finishSchema = scoreSchema.extend({ winnerSide: z.enum(SIDE_LIST).optional() });

const adminOnly = [requireLogin, requireRole(ROLES.ADMIN)];
const scorers = [requireLogin, requireRole(ROLES.ADMIN, ROLES.SCORER)];

router.get('/', async (req, res) => {
    const filter = listSchema.parse(req.query);
    const matches = await Match.find(filter)
        .select('-history')
        .sort({ startsAt: 1, matchNumber: 1 });
    res.json(matches);
});

router.get('/standings', async (req, res) => {
    res.json(await getStandings(standingsSchema.parse(req.query)));
});

router.get('/:id', async (req, res) => {
    const match = await findMatch(req.params.id);
    const { history, ...data } = match.toJSON();
    res.json(data);
});

router.post('/', adminOnly, async (req, res) => {
    const data = createSchema.parse(req.body);
    const match = await saveMatch(new Match(), data);
    res.status(201).json(match);
});

router.patch('/:id', adminOnly, async (req, res) => {
    const data = editSchema.parse(req.body);
    const match = await findMatch(req.params.id);
    res.json(await saveMatch(match, data));
});

router.patch('/:id/score', scorers, async (req, res) => {
    const data = scoreSchema.parse(req.body);
    res.json(await updateScore(req.params.id, req.user, data));
});

router.post('/:id/finish', scorers, async (req, res) => {
    const data = finishSchema.parse(req.body);
    res.json(await finishMatch(req.params.id, req.user, data));
});

export default router;
