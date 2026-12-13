// An error whose message is safe to show the user, with its HTTP status.
export class AppError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
export const requireAdmin = (session) => { if (session?.role !== "admin") throw new AppError("Administrators only", 403); };
