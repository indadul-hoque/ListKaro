import mongoose from "mongoose";

const newsletterSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true },
  time: { type: Date, default: Date.now },
});

const Newsletter = mongoose.model("Newsletters", newsletterSchema);
export default Newsletter;
