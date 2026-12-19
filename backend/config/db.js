import mongoose from 'mongoose';

// Connect once and reuse. Never open a new connection per request.
export async function connectDb() {
    await mongoose.connect(process.env.MONGO, {
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 10000, // give up after 10s instead of hanging
    });
    console.log('MongoDB connected');
}

export function dbState() {
    return mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
}