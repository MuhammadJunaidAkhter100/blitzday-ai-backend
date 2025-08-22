import * as mongoose from 'mongoose';

const chatsSchema = new mongoose.Schema(
    {
        email: {
            // user email
            type: String,
            required: true,
        },
        name: {
            // meeting name
            type: String,
            required: true,
        },
        details: {
            type: String,
        }
    },
    { timestamps: true },
);

const chatsModel = mongoose.model('Chats', chatsSchema, 'Chats');

export { chatsModel };
