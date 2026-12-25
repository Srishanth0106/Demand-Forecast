export function errorHandler(err, req, res, _next) {
  console.error(`[API Error] ${req.method} ${req.originalUrl}:`, err.message);

  if (err.name === "ValidationError") {
    return res.status(400).json({ detail: err.message });
  }
  if (err.name === "CastError") {
    return res.status(400).json({ detail: `Invalid identifier: ${err.value}` });
  }
  if (err.code === 11000) {
    return res.status(409).json({ detail: "Duplicate record violates unique constraint." });
  }

  const status = err.status || err.statusCode || 500;
  return res.status(status).json({
    detail: err.message || "Internal server error",
  });
}
