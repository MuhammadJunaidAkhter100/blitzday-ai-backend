import * as mongoose from 'mongoose';

const recallaischema = new mongoose.Schema(
    {
        userEmail: {
            type: String,
            required: true,
        },
        meetingId: {
            type: String,
        },
        meetingPlatform: {
            type: String
        },
        meetingLink: {
            type: String
        },
        name: {
            type: String
        },
        time: {
            type: String,
            required: true,
        },
        details: {
            type: String,
        },
        host: {
            type: String,
        },
        duration: {
            type: String,
        }
    },
    { timestamps: true },
);

const recallAiModel = mongoose.model('RecallAIMeetings', recallaischema, 'recallAiMeetings');

export { recallAiModel };
