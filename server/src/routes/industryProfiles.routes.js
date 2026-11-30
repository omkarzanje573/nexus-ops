import { Router } from 'express';
import { industryProfiles } from '../config/industryProfiles.js';

const router = Router();
router.get('/', (req, res) => res.json({ success: true, data: Object.entries(industryProfiles).map(([id, profile]) => ({ id, ...profile })) }));
export default router;
