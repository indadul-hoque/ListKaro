export const apiMetrics = (req, res, next) => {
  const startTime = process.hrtime.bigint();

  res.on("finish", () => {
    const endTime = process.hrtime.bigint();

    const responseTimeMs = Number(endTime - startTime) / 1_000_000;

    const endpoint = req.route?.path
      ? `${req.baseUrl || ""}${req.route.path}`
      : req.originalUrl || req.path;

    console.log({
      method: req.method,
      endpoint,
      statusCode: res.statusCode,
      responseTimeMs: Number(responseTimeMs.toFixed(2)),
    });
  });

  next();
};
