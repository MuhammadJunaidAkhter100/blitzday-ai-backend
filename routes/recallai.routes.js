import * as express from "express";

import asyncHandler from "../utils/asyncHandler.js";
import recallAiController from "../controllers/recallai.controller.js";
import isAuthenticated from "../middlewares/jwt.js";

export const recallAiRoutes = express.Router();
const router = recallAiRoutes;


router.get(
    `/getAllMeetings`,
    isAuthenticated,
    asyncHandler(recallAiController.getAllMeetings)
);

router.get(
    `/getSingleMeeting/:id`,
    isAuthenticated,
    asyncHandler(recallAiController.getSingleMeeting)
);

router.post(
    `/addRecallAiMeeting`,
    isAuthenticated,
    asyncHandler(recallAiController.addRecallAiMeeting)
);

router.post(
    `/webhook/recall`,
    asyncHandler(recallAiController.recallAIWebhook)
);

export default router;
