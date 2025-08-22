import httpStatusCodes from "http-status-codes";
import axios from 'axios';
import ApiResponse from "../utils/ApiResponse.js";
import { ApiError } from "../utils/ApiError.js";
import { recallAiModel } from "../models/recallai.model.js";
import { Types } from "mongoose";
import { formatDuration, mergeTranscript } from "../utils/methods.js";

const getAllMeetings = async (req, res) => {
    const meetings = await recallAiModel.find({ userEmail: req.email, details: { $ne: null } });
    const filteredArray = [];

    meetings?.map(item => {
        if (item.details) {
            const uniqueSet = new Set();
            const transcript = JSON.parse(item.details);
            transcript?.map(words => {
                uniqueSet.add(words?.speaker);
            })

            item.participants = [...uniqueSet];
            delete item.details

            filteredArray.push({
                participants: [...uniqueSet],
                name: item.name,
                id: item._id,
                time: item.time,
                meetingPlatform: item.meetingPlatform,
                duration: item.duration
            });
        }
    })

    ApiResponse.result(res, { meetings: filteredArray }, httpStatusCodes.OK);
}

const getSingleMeeting = async (req, res) => {
    const { id } = req.params;

    if (!id) {
        throw new ApiError(
            httpStatusCodes.UNPROCESSABLE_ENTITY,
            "Meeting Id is required",
            httpStatusCodes.UNPROCESSABLE_ENTITY
        );
    }

    const meeting = await recallAiModel.findOne({ _id: new Types.ObjectId(id), userEmail: req.email });

    if (!meeting) {
        throw new ApiError(
            httpStatusCodes.NOT_FOUND,
            "No meeting found with this Id",
            httpStatusCodes.NOT_FOUND
        );
    }

    let processedMeetingDetail = {};

    if (meeting?.details) {
        const transcript = JSON.parse(meeting?.details || '');

        const processedTranscript = transcript.flatMap(item => {
            const speaker = item?.speaker;

            const sentence = item?.words?.map(word => word?.text)?.join(" ");

            return {
                speaker,
                word: sentence,
                time: item?.words?.length > 0 && item?.words[0]?.start_timestamp
            }
        });

        processedMeetingDetail = {
            id: meeting?._id,
            meetingPlatform: meeting.meetingPlatform,
            transcript: mergeTranscript(processedTranscript)
        }
    }

    ApiResponse.result(res, { meeting: processedMeetingDetail }, httpStatusCodes.OK);
}


const addRecallAiMeeting = async (req, res) => {
    const { meetingLink, meetingPlatform, time } = req.body;
    if (!meetingLink || !meetingPlatform) {
        throw new ApiError(
            httpStatusCodes.BAD_REQUEST,
            "Required information not provided",
            httpStatusCodes.BAD_REQUEST
        );
    }

    const existingMeetings = await recallAiModel.find({
        meetingLink,
        userEmail: req.email,
        createdAt: { $gte: new Date(Date.now() - 6 * 60 * 60 * 1000) },
        $and: [
            { details: null },
            { host: null },
            { duration: null }
        ]
    });

    if (existingMeetings && existingMeetings?.length > 0) {
        for (let i = 0; i < existingMeetings?.length; i++) {
            const bot = await axios.get(`${process.env.RECALL_AI_BASE_URL}/bot/${existingMeetings[i]?.meetingId}`, {
                headers: {
                    Authorization: `Token ${process.env.RECALL_AI_API_KEY}`
                }
            })
            if (bot && bot?.data) {
                const isBotInCall = true;
                bot?.data?.status_change?.map(item => {
                    if (item?.code === 'call_ended') {
                        isBotInCall = false;
                    }
                })

                if (isBotInCall) {
                    throw new ApiError(
                        httpStatusCodes.INTERNAL_SERVER_ERROR,
                        "Another bot is already in the given call",
                        httpStatusCodes.INTERNAL_SERVER_ERROR
                    );
                }
            }
        }
    }

    const { data, error } = await axios.post(`${process.env.RECALL_AI_BASE_URL}/bot`, {
        meeting_url: meetingLink,
        transcription_options: {
            provider: "meeting_captions"
        }
    },
        {
            headers: {
                Authorization: `Token ${process.env.RECALL_AI_API_KEY}`
            }
        })

    if (error) {
        throw new ApiError(
            httpStatusCodes.INTERNAL_SERVER_ERROR,
            "Error in joining meeting",
            httpStatusCodes.INTERNAL_SERVER_ERROR
        );
    }

    const meeting = await recallAiModel.create({
        meetingLink,
        meetingId: data?.id,
        meetingPlatform,
        time,
        userEmail: req.email
    });

    ApiResponse.result(res, { meeting }, httpStatusCodes.OK);
}

const recallAIWebhook = async (req, res) => {
    const { data } = req.body;

    if (data?.status?.code === 'call_ended') {
        const meeting = await recallAiModel.findOne({ meetingId: data?.bot_id });

        if (!meeting) {
            throw new ApiError(
                httpStatusCodes.NOT_FOUND,
                "No meeting exists with this bot id",
                httpStatusCodes.NOT_FOUND
            );
        }

        const botTranscript = await axios.get(`${process.env.RECALL_AI_BASE_URL}/bot/${data?.bot_id}/transcript?enhanced_diarization=true`, {
            headers: {
                Authorization: `Token ${process.env.RECALL_AI_API_KEY}`
            }
        })

        const transcirptToUpload = botTranscript?.data?.flatMap(item => {
            const speaker = item?.speaker;

            const sentence = item?.words?.map(word => word?.text)?.join(" ");

            return {
                speaker,
                word: sentence
            }
        });

        axios.post(`${process.env.BASE_URL}/langchain/uploadeJSONToVectorDb`, {
            jsonContent: JSON.stringify(transcirptToUpload),
            email: meeting.userEmail
        }, {
            headers: {
                "Content-Type": 'application/json'
            }
        })

        const botMeetingDetail = await axios.get(`${process.env.RECALL_AI_BASE_URL}/bot/${data?.bot_id}`, {
            headers: {
                Authorization: `Token ${process.env.RECALL_AI_API_KEY}`
            }
        })

        let host = '-';
        botMeetingDetail?.data?.meeting_participants?.map(item => {
            if (item?.is_host) {
                host = item?.name;
            }
        })

        let startTime = new Date();
        let endTime = new Date();

        botMeetingDetail?.data?.status_changes?.map(item => {
            if (item?.code === "joining_call") {
                startTime = item?.created_at;
            } else if (item?.code === "done") {
                endTime = item?.created_at;
            }
        })

        const duration = formatDuration(startTime, endTime);

        await recallAiModel.updateOne(
            {
                _id: new Types.ObjectId(meeting.id),
                userEmail: meeting.userEmail
            },
            {
                $set: { details: JSON.stringify(botTranscript?.data), host, duration }
            }
        )
    }

    ApiResponse.result(res, { status: 'success' }, httpStatusCodes.OK);
}

export default {
    getAllMeetings,
    addRecallAiMeeting,
    recallAIWebhook,
    getSingleMeeting
}