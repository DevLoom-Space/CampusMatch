export function getErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  if (typeof error === "string") {
    return error;
  }

  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

export function isFirebaseInitializationError(error: unknown): boolean {
  return /default firebaseapp is not initialized/i.test(
    getErrorMessage(error)
  );
}

export function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}