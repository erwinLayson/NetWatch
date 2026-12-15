import { Router } from 'express';
import { listEventsController } from '../controllers/event.controller.js';
import { requireAuth } from '../middlewares/auth.js';

export const eventRouter = Router();

eventRouter.get('/', requireAuth, listEventsController);
