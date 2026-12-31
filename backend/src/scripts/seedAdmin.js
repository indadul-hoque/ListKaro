import bcryptjs from "bcryptjs";
import mongoose from "mongoose";
import process from "node:process";
import { pathToFileURL } from "node:url";
import { env } from "../config/env.js";
import connectDB from "../config/db.js";
import { User } from "../modules/auth/user.model.js";
import { PendingUser } from "../modules/auth/pendingUser.model.js";

const parseCliArgs = (argv = []) => {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;
    const eqIndex = token.indexOf("=");
    if (eqIndex !== -1) {
      args[token.slice(2, eqIndex)] = token.slice(eqIndex + 1);
    } else if (i + 1 < argv.length && !argv[i + 1].startsWith("--")) {
      args[token.slice(2)] = argv[i + 1];
      i += 1;
    } else {
      args[token.slice(2)] = "true";
    }
  }
  return args;
};

/**
 * Creates a new verified admin user or promotes an existing user to admin.
 * Intended for CLI / operator execution only (never exposed as an HTTP route).
 */
export const seedAdminUser = async ({
  email,
  password,
  name,
  phone,
} = {}) => {
  const normalizedEmail = String(email ?? "")
    .trim()
    .toLowerCase();
  const normalizedName = String(name ?? "").trim();
  const normalizedPhone = String(phone ?? "").trim();
  const rawPassword = String(password ?? "");

  if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new Error("A valid ADMIN_EMAIL (or --email) is required.");
  }

  const existingUser = await User.findOne({ email: normalizedEmail });

  if (existingUser) {
    existingUser.role = "admin";
    existingUser.isVarified = true;
    existingUser.isDeleted = false;
    existingUser.deletedAt = undefined;
    if (normalizedName) {
      existingUser.name = normalizedName;
    }
    if (normalizedPhone) {
      existingUser.phone = normalizedPhone;
    }
    if (rawPassword) {
      if (rawPassword.length < 8) {
        throw new Error("Admin password must be at least 8 characters long.");
      }
      existingUser.password = await bcryptjs.hash(rawPassword, 10);
    }

    await existingUser.save();
    await PendingUser.deleteMany({ email: normalizedEmail });

    return {
      action: "promoted",
      userId: existingUser._id,
      email: existingUser.email,
      role: existingUser.role,
    };
  }

  if (!normalizedName) {
    throw new Error(
      "ADMIN_NAME (or --name) is required when creating a new admin.",
    );
  }
  if (rawPassword.length < 8) {
    throw new Error(
      "ADMIN_PASSWORD (or --password) must be at least 8 characters long.",
    );
  }

  const hashedPassword = await bcryptjs.hash(rawPassword, 10);
  const newAdmin = await User.create({
    name: normalizedName,
    email: normalizedEmail,
    password: hashedPassword,
    ...(normalizedPhone ? { phone: normalizedPhone } : {}),
    role: "admin",
    isVarified: true,
    isDeleted: false,
  });

  await PendingUser.deleteMany({ email: normalizedEmail });

  return {
    action: "created",
    userId: newAdmin._id,
    email: newAdmin.email,
    role: newAdmin.role,
  };
};

const runCli = async () => {
  const cli = parseCliArgs(process.argv.slice(2));
  const options = {
    email: cli.email || process.env.ADMIN_EMAIL,
    password: cli.password || process.env.ADMIN_PASSWORD,
    name: cli.name || process.env.ADMIN_NAME,
    phone: cli.phone || process.env.ADMIN_PHONE,
  };

  if (!env.mongoUri) {
    console.error("MONGO_URI is missing in environment configuration.");
    process.exit(1);
  }

  await connectDB(env.mongoUri);
  try {
    const result = await seedAdminUser(options);
    console.log(
      `Admin user ${result.action} successfully: ${result.email} (id=${result.userId}, role=${result.role})`,
    );
  } catch (error) {
    console.error("Failed to seed admin user:", error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.connection.close();
  }
};

const isDirectExecution =
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  runCli();
}
