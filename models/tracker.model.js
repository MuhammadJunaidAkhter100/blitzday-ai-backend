import * as mongoose from 'mongoose';

const trackerSchema = new mongoose.Schema(
    {
        userEmail: {
            type: String,
            required: true,
        },
        name: {
            type: String,
            required: true
        },
        description: {
            type: String
        },
        speaker: {
            type: String
        },
        sentences: {
            type: String
        },
        time: {
            type: String
        },
        examples: [String]
    },
    { timestamps: true },
);

const trackerModel = mongoose.model('Trackers', trackerSchema, 'trackers');

export { trackerModel };
