type ErrorDetails = {
  name: string;
  message?: string;
  code?: string;
};

const getErrorDetails = (error: unknown): ErrorDetails => {
  if (!(error instanceof Error)) {
    return { name: "UnknownError" };
  }

  const errorRecord = error as Error & {
    code?: unknown;
    query?: unknown;
    params?: unknown;
    cause?: { code?: unknown };
  };
  const code = errorRecord.cause?.code ?? errorRecord.code;
  const details: ErrorDetails = { name: error.name };

  if (!("query" in errorRecord) && !("params" in errorRecord)) {
    details.message = error.message;
  }

  if (typeof code === "string") {
    details.code = code;
  }

  return details;
};

export const logError = (message: string, error: unknown) => {
  console.error(message, getErrorDetails(error));
};
