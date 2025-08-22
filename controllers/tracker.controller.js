import httpStatusCodes from "http-status-codes";
import ApiResponse from "../utils/ApiResponse.js";
import { ApiError } from "../utils/ApiError.js";
import { trackerModel } from "../models/tracker.model.js";
import { Types } from "mongoose";
import { ChatOpenAI } from "@langchain/openai";

const getAllTrackers = async (req, res) => {
    const trackers = await trackerModel.find({ userEmail: req.email });
    ApiResponse.result(res, { trackers }, httpStatusCodes.OK);
}

const getSingleTracker = async (req, res) => {
    const { id } = req.params;
    if (!id) {
        throw new ApiError(
            httpStatusCodes.BAD_REQUEST,
            "Tracker Id is required",
            httpStatusCodes.BAD_REQUEST
        );
    }

    const tracker = await trackerModel.findOne({ _id: new Types.ObjectId(id) });
    ApiResponse.result(res, { tracker }, httpStatusCodes.OK);
}

const getTaggingSentences = async (req, res) => {
    const { id } = req.params;
    if (!id) {
        throw new ApiError(
            httpStatusCodes.BAD_REQUEST,
            "Tracker Id is required",
            httpStatusCodes.BAD_REQUEST
        );
    }

    const tracker = await trackerModel.findOne({ _id: new Types.ObjectId(id) });

    if (!tracker) {
        throw new ApiError(
            httpStatusCodes.NOT_FOUND,
            "No tracker found with this Id",
            httpStatusCodes.NOT_FOUND
        );
    }

    const model = new ChatOpenAI({
        openAIApiKey: process.env.OPENAI_API_KEY,
    });

    const taggingPrompt = `Can you please give me 5 paragraphs seperated by $$, each with 4 sentences (answer should be in html markup with one bold sentence out of 4), based on following example(s).
    Don't use Exactly same wording of given examples.
    -----------------------------------
    Examples:
    ${tracker.examples}
    
    `
    const response = await model.invoke(taggingPrompt);
    let taggingSentences = response?.content?.replace('$$', '')?.replace(/\n/g, '');
    taggingSentences = taggingSentences?.split('$$');

    taggingSentences = taggingSentences?.map((item, index) => {
        return {
            text: item,
            id: index
        }
    });

    ApiResponse.result(res, { taggingSentences }, httpStatusCodes.OK);
}

const updateTaggingSentencesWithAnswers = async (req, res) => {
    const { id, sentences } = req.body;
    if (!id) {
        throw new ApiError(
            httpStatusCodes.BAD_REQUEST,
            "Tracker Id is required",
            httpStatusCodes.BAD_REQUEST
        );
    }

    const tracker = await trackerModel.findOne({ _id: new Types.ObjectId(id) });

    if (!tracker) {
        throw new ApiError(
            httpStatusCodes.NOT_FOUND,
            "No tracker found with this Id",
            httpStatusCodes.NOT_FOUND
        );
    }

    await trackerModel.updateOne(
        {
            _id: new Types.ObjectId(id)
        },
        {
            $set: { sentences }
        }
    )

    ApiResponse.result(res, { status: 'updated' }, httpStatusCodes.OK);
}

const addTracker = async (req, res) => {
    const { name, description, speaker, examples, time } = req.body;

    const tracker = await trackerModel.create({
        userEmail: req.email,
        name,
        description,
        speaker,
        examples,
        time
    })

    ApiResponse.result(res, { tracker }, httpStatusCodes.OK);
}

export default {
    addTracker,
    getAllTrackers,
    getSingleTracker,
    getTaggingSentences,
    updateTaggingSentencesWithAnswers
}