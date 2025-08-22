import * as express from "express";

import asyncHandler from "../utils/asyncHandler.js";
import chatsController from "../controllers/chats.controller.js";
import isAuthenticated from "../middlewares/jwt.js";

export const chatRoutes = express.Router();
const router = chatRoutes;

router.get(
    `/getAllChats`,
    isAuthenticated,
    asyncHandler(chatsController.getAllChats)
);

router.get(
    `/getSingleChat/:id`,
    isAuthenticated,
    asyncHandler(chatsController.getSingleChat)
);

router.post(
    `/saveChat`,
    isAuthenticated,
    asyncHandler(chatsController.saveChat)
);

router.post(
    `/deleteChat`,
    isAuthenticated,
    asyncHandler(chatsController.deleteChat)
);


export default router;
