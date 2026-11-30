import http from 'http';
import mongoose from 'mongoose';
import app from './app.js';
import { env } from './config/env.js';
import { connectDB } from './config/db.js';

const startServer = async () => {
  await connectDB();

  const server = http.createServer(app);

  server.listen(env.PORT, () => {
    console.log(`🚀 NexusOps Server running in ${env.NODE_ENV} mode on port ${env.PORT}`);
    console.log(`🩺 Health check: http://localhost:${env.PORT}/api/health`);
  });

  const shutdown = async (signal) => {
    console.log(`\n🛑 Received ${signal}. Closing server gracefully...`);
    server.close(async () => {
      await mongoose.connection.close();
      console.log('✅ HTTP server and MongoDB connection closed.');
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
};

startServer();