import Newsletter from "./newsletter.model.js";

export const subscribeNewsletter = async (req, res) => {
  const { email } = req.body;

  if (!email) {
    return res.status(400).json({ message: "Please enter a valid email" });
  }

  try {
    const existingUser = await Newsletter.findOne({ email });
    if (existingUser) {
      return res
        .status(409)
        .json({ message: "You are already subscribed to ListKaro." });
    }

    await Newsletter.create({ email });
    res
      .status(201)
      .json({ message: "Congratulations! You subscribed to ListKaro" });
  } catch (error) {
    console.error(error);
    res
      .status(500)
      .json({ message: "Something went wrong! Please try again later" });
  }
};
