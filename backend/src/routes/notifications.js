import { Router } from 'express';
import { z } from 'zod';
import { Notification } from '../models/Notification.js';
import { latestNotifications } from '../services/notificationService.js';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { AppError } from '../utils/AppError.js';
import { ROLES } from '../config/constants.js';

const router = Router();

const announcementSchema = z.strictObject({
    title: z.string().trim().min(1).max(150),
    message: z.string().trim().min(1).max(500),
    link: z.string().trim().max(200).regex(/^\/(?!\/)/, 'Use a path such as /matches').optional(),
});

const adminOnly = [requireLogin, requireRole(ROLES.ADMIN)];

router.get('/', async (req, res) => {
    res.json(await latestNotifications(50));
});

router.get('/unread', requireLogin, async (req, res) => {
    const count = await Notification.countDocuments({
        createdAt: { $gt: req.user.lastSeenNotificationAt },
    });
    res.json({ count });
});

router.post('/seen', requireLogin, async (req, res) => {
    req.user.lastSeenNotificationAt = new Date();
    await req.user.save();
    res.json({ count: 0 });
});

router.post('/', adminOnly, async (req, res) => {
    const data = announcementSchema.parse(req.body);
    const notification = await Notification.create({ ...data, type: 'announcement' });
    res.status(201).json(notification);
});

router.delete('/:id', adminOnly, async (req, res) => {
    const deleted = await Notification.findByIdAndDelete(req.params.id);
    if (!deleted) {
        throw new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found');
    }
    res.status(204).end();
});

export default router;