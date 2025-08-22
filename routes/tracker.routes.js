import * as express from "express";

import asyncHandler from "../utils/asyncHandler.js";
import trackerController from "../controllers/tracker.controller.js";
import isAuthenticated from "../middlewares/jwt.js";

export const trackerRoutes = express.Router();
const router = trackerRoutes;

router.get(
    `/getAllTrackers`,
    isAuthenticated,
    asyncHandler(trackerController.getAllTrackers)
);

router.get(
    `/getTrackerById/:id`,
    isAuthenticated,
    asyncHandler(trackerController.getSingleTracker)
);

router.get(
    `/getTaggingSentences/:id`,
    isAuthenticated,
    asyncHandler(trackerController.getTaggingSentences)
);

router.post(
    `/updateTaggingSentencesWithAnswers`,
    isAuthenticated,
    asyncHandler(trackerController.updateTaggingSentencesWithAnswers)
);

router.post(
    `/addTracker`,
    isAuthenticated,
    asyncHandler(trackerController.addTracker)
);

export default router;
