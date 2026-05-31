import { Router } from 'express';
import { protect } from '../middleware/auth.js';
import { buildProfile } from '../services/movieCatalog.js';

const router = Router();

router.get('/profile', protect, async (req, res, next) => {
  try {
    const profile = await buildProfile(req.user._id);

    if (!profile) {
      res.status(404).json({ message: 'Profile not found' });
      return;
    }

    res.json({ profile });
  } catch (error) {
    next(error);
  }
});

export default router;