type ErrorDetails = {
  name: string;
  message: string | undefined;
  code: unknown;
  errno: unknown;
  hostname: unknown;
  syscall: unknown;
  address: unknown;
  port: unknown;
  stack: string | undefined;
  cause?: ErrorDetails;
};

const asErrorRecord = (value: unknown): Record<string, unknown> | undefined => {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }

  return value as Record<string, unknown>;
};

const getErrorDetails = (error: unknown, includeCause = true): ErrorDetails => {
  const errorRecord = asErrorRecord(error);
  const causeRecord = asErrorRecord(errorRecord?.cause);
  const getProperty = (property: string) =>
    errorRecord?.[property] ?? causeRecord?.[property];
  const name =
    error instanceof Error
      ? error.name
      : typeof errorRecord?.name === "string"
        ? errorRecord.name
        : "UnknownError";
  const message =
    errorRecord && ("query" in errorRecord || "params" in errorRecord)
      ? undefined
      : error instanceof Error
        ? error.message
        : typeof errorRecord?.message === "string"
          ? errorRecord.message
          : undefined;
  const stack =
    errorRecord && ("query" in errorRecord || "params" in errorRecord)
      ? undefined
      : error instanceof Error
        ? error.stack
        : typeof errorRecord?.stack === "string"
          ? errorRecord.stack
          : undefined;
  const details: ErrorDetails = {
    name,
    message,
    code: getProperty("code"),
    errno: getProperty("errno"),
    hostname: getProperty("hostname"),
    syscall: getProperty("syscall"),
    address: getProperty("address"),
    port: getProperty("port"),
    stack,
  };

  if (includeCause && causeRecord) {
    details.cause = getErrorDetails(errorRecord?.cause, false);
  }

  return details;
};

export const logError = (message: string, error: unknown) => {
  console.error(message, getErrorDetails(error));
};
