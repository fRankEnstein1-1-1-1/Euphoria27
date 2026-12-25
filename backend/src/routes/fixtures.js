import { Router } from 'express';
import { z } from 'zod';
import { previewFixtures, importFixtures } from '../services/fixtureService.js';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { ROLES } from '../config/constants.js';

const router = Router();
const schema = z.strictObject({ csv: z.string().min(1) });

router.use(requireLogin, requireRole(ROLES.ADMIN));

router.post('/preview', async (req, res) => {
    const { csv } = schema.parse(req.body);
    res.json(await previewFixtures(csv));
});

router.post('/import', async (req, res) => {
    const { csv } = schema.parse(req.body);
    res.status(201).json(await importFixtures(csv));
});

export default router;