import { Router } from 'express';
import { listEventsController } from '../controllers/event.controller.js';

export const eventRouter = Router();

eventRouter.get('/', listEventsController);
