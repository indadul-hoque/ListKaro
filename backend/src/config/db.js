import mongoose from "mongoose";

const connectDB = async (uri) => {
  try {
    await mongoose.connect(uri);
    console.log("ListKaro is connected to database");
  } catch (error) {
    if (error.code === "ECONNREFUSED") {
      console.error("You are not connected to the network!");
    } else {
      console.error("MongoDB Connection Error:", error);
    }
    process.exit(1);
  }
};

export default connectDB;
