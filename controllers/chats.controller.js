import httpStatusCodes from "http-status-codes";
import ApiResponse from "../utils/ApiResponse.js";
import { chatsModel } from "../models/chat.model.js";
import { ApiError } from "../utils/ApiError.js";
import { Types } from "mongoose";

const getAllChats = async (req, res) => {
    const chats = await chatsModel.find({ email: req.email }).select('-details').sort({ createdAt: -1 });
    ApiResponse.result(res, { chats }, httpStatusCodes.OK);
}

const getSingleChat = async (req, res) => {
    const { id } = req.params;
    const chat = await chatsModel.findOne({ _id: new Types.ObjectId(id) });
    ApiResponse.result(res, { chat }, httpStatusCodes.OK);
}

const saveChat = async (req, res) => {
    const { id, name, details } = req.body;

    if (!name || !details) {
        throw new ApiError(
            httpStatusCodes.UNPROCESSABLE_ENTITY,
            "chat name and details are required",
            httpStatusCodes.UNPROCESSABLE_ENTITY
        );
    }

    let chat;
    if (id) {
        chat = await chatsModel.updateOne({
            _id: new Types.ObjectId(id)
        }, { $set: { details } });
    } else {
        chat = await chatsModel.create({
            email: req.email,
            name,
            details
        });
    }

    ApiResponse.result(res, { chat }, httpStatusCodes.OK);
}

const deleteChat = async (req, res) => {
    const { id } = req.body;

    if (!id) {
        throw new ApiError(
            httpStatusCodes.UNPROCESSABLE_ENTITY,
            "Chat id is required",
            httpStatusCodes.UNPROCESSABLE_ENTITY
        );
    }

    await chatsModel.deleteOne({ _id: new Types.ObjectId(id) });;

    ApiResponse.result(res, { isDeleted: true }, httpStatusCodes.OK);
}

export default {
    getAllChats,
    saveChat,
    deleteChat,
    getSingleChat
};