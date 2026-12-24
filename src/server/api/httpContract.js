const invalidBody = (statusCode) => Object.assign(
  new Error(statusCode === 413 ? "Solicitud demasiado grande." : "JSON inválido."), { statusCode },
);

export const readJsonBody = async (req) => {
  const limit = 64 * 1024;
  let body = req.body;
  if (req.bodyStream) {
    if (Number(req.contentLength) > limit) throw invalidBody(413);
    const reader = req.bodyStream.getReader();
    const decoder = new TextDecoder();
    let total = 0;
    body = "";
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > limit) {
          await reader.cancel();
          throw invalidBody(413);
        }
        body += decoder.decode(value, { stream: true });
      }
      body += decoder.decode();
    } finally {
      reader.releaseLock();
    }
  }
  if (!body) return {};
  try {
    return typeof body === "string" ? JSON.parse(body) : body;
  } catch {
    throw invalidBody(400);
  }
};

export const sendError = (res, error) => {
  const statusCode = error?.statusCode || 500;
  const isServerError = statusCode >= 500;

  if (isServerError) {
    console.error("Private API request failed.", {
      code: error?.code || null,
      name: error?.name || "Error",
      requestId: res.requestId || null,
    });
  }

  return res.status(statusCode).json({
    error: isServerError
      ? "Error interno del servidor."
      : error?.message || "Solicitud invalida.",
  });
};
