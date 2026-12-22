import mongoose from "mongoose";

const isStandaloneTransactionError = (error) =>
  error?.code === 20 ||
  /Transaction numbers are only allowed on a replica set member or mongos/i.test(
    error?.message || "",
  );

/**
 * Executes `work(session)` inside a MongoDB ACID transaction when supported.
 * If MongoDB is running as a standalone instance without a replica set,
 * executes `work(null)` so development environments do not crash,
 * while Atlas / replica-set deployments get full multi-document ACID guarantees.
 */
export async function withTransaction(work) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } catch (error) {
    if (isStandaloneTransactionError(error)) {
      return await work(null);
    }
    throw error;
  } finally {
    await session.endSession();
  }
}

export const sessionOptions = (session) => (session ? { session } : {});
