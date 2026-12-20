import cluster from "node:cluster";
import { availableParallelism } from "node:os";
import process from "node:process";
import mongoose from "mongoose";
import { env } from "./config/env.js";
import app from "./app.js";
import connectDB from "./config/db.js";

const totalCores = availableParallelism();
const workerCount = Math.max(1, Math.min(env.webConcurrency, totalCores));

process.env.UV_THREADPOOL_SIZE = String(Math.min(4, totalCores));

const startServer = async () => {
  try {
    await connectDB(env.mongoUri);

    const server = app.listen(env.port, () => {
      console.log(
        `ListKaro API running on port ${env.port} (${env.nodeEnv}, pid=${process.pid})`,
      );
    });

    const shutdown = async (signal) => {
      console.log(`Received ${signal}. Shutting down gracefully...`);
      server.close(async () => {
        try {
          await mongoose.connection.close();
          console.log("HTTP server and MongoDB connection closed.");
          process.exit(0);
        } catch (err) {
          console.error("Error during shutdown:", err);
          process.exit(1);
        }
      });

      setTimeout(() => {
        console.error("Forced shutdown after timeout.");
        process.exit(1);
      }, 10000).unref();
    };

    process.on("SIGINT", () => shutdown("SIGINT"));
    process.on("SIGTERM", () => shutdown("SIGTERM"));
  } catch (error) {
    console.error("Failed to start server:", error);
    process.exit(1);
  }
};

// In dev, run single process for easy debugging; in prod, cluster by WEB_CONCURRENCY
if (env.enableCluster && workerCount > 1 && cluster.isPrimary) {
  console.log(
    `Primary process ${process.pid} starting ${workerCount} workers...`,
  );

  for (let i = 0; i < workerCount; i++) {
    cluster.fork();
  }

  cluster.on("exit", (worker, code, signal) => {
    console.error(
      `[Alert] Worker ${worker.process.pid} exited (code=${code}, signal=${signal}). Restarting...`,
    );
    cluster.fork();
  });
} else {
  startServer();
}
