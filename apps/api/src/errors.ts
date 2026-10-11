export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}
export function logError(event: string, error: unknown) {
  const code =
    error &&
    typeof error === "object" &&
    "code" in error &&
    typeof error.code === "string"
      ? error.code
      : "UNEXPECTED";
  console.error(
    JSON.stringify({
      level: "error",
      event,
      code,
      time: new Date().toISOString(),
    }),
  );
}
