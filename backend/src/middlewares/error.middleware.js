import AppError from "../utils/appError.js";

export default (err, req, res, next) => {
  err.statusCode = err.statusCode || 500;
  err.message = err.message || "Internal Server Error";

  if (err.name === "CastError") {
    const message = `Resource not found. Invalid: ${err.path}`;
    err = new AppError(message, 404);
  }

  if (err.code === 11000) {
    const message = `This ${Object.keys(err.keyValue)} already exists. Please try again.`;
    err = new AppError(message, 409);
  }

  res.status(err.statusCode).json({
    success: false,
    message: err.message,
  });
};
