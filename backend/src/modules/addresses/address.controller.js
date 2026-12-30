import Addresses from "./address.model.js";

export const saveDeliveryAddress = async (req, res) => {
  try {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({ message: "Unauthorized access." });
    }
    const { fullName, deliveryAddress, pin, phoneNumber, email } = req.body;

    if (!fullName || !deliveryAddress || !pin || !phoneNumber || !email) {
      return res.status(400).json({ message: "All fields are required." });
    }

    if (!/^\d{6}$/.test(String(pin))) {
      return res.status(400).json({ message: "Invalid PIN code." });
    }
    if (!/^\d{10}$/.test(String(phoneNumber))) {
      return res.status(400).json({ message: "Invalid phone number." });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ message: "Invalid email address." });
    }

    const savedAddress = await Addresses.create({
      userId,
      fullName,
      deliveryAddress,
      pin,
      phoneNumber,
      email,
    });

    res.set("Location", `/api/v1/addresses/${savedAddress._id}`);
    res.status(201).json({
      success: true,
      message: "Address saved successfully.",
      address: savedAddress,
      data: savedAddress,
    });
  } catch (error) {
    console.error("Address save error:", error);
    if (error.name === "ValidationError") {
      return res.status(400).json({ message: error.message });
    }
    res.status(500).json({ message: "Failed to save address." });
  }
};

export const getAllAddress = async (req, res) => {
  try {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({ message: "Unauthorized access." });
    }

    const addresses = await Addresses.find({ userId });

    res.status(200).json({
      success: true,
      message:
        addresses.length > 0
          ? "Addresses fetched successfully."
          : "No addresses saved yet.",
      addresses,
      data: addresses,
    });
  } catch (error) {
    console.error("Get all address error:", error);
    res.status(500).json({ message: "Failed to fetch addresses." });
  }
};

export const updateDeliveryAddress = async (req, res) => {
  try {
    const userId = req.userId;
    const addressId = req.params.addressId;

    if (!userId) {
      return res.status(401).json({ message: "Unauthorized access." });
    }

    const { fullName, deliveryAddress, pin, phoneNumber, email } = req.body;

    const address = await Addresses.findOneAndUpdate(
      { _id: addressId, userId },
      { fullName, deliveryAddress, pin, phoneNumber, email },
      { new: true, runValidators: true },
    );

    if (!address) {
      return res.status(404).json({ message: "Address not found." });
    }

    res.status(200).json({
      success: true,
      message: "Address updated successfully.",
      address,
      data: address,
    });
  } catch (error) {
    console.error("Address update error:", error);
    if (error.name === "ValidationError") {
      return res.status(400).json({ message: error.message });
    }
    res.status(500).json({ message: "Failed to update address." });
  }
};

export const deleteDeliveryAddress = async (req, res) => {
  try {
    const userId = req.userId;
    const addressId = req.params.addressId;

    if (!userId) {
      return res.status(401).json({ message: "Unauthorized access." });
    }

    const address = await Addresses.findOneAndDelete({
      _id: addressId,
      userId,
    });

    if (!address) {
      return res.status(404).json({ message: "Address not found." });
    }

    res.status(200).json({
      success: true,
      message: "Address deleted successfully.",
      address,
      data: address,
    });
  } catch (error) {
    console.error("Address delete error:", error);
    res.status(500).json({ message: "Failed to delete address." });
  }
};
