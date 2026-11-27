import { Prisma } from "../generated/prisma/client.js";

/** True when an insert or update broke a UNIQUE constraint (e.g. two users with the same email). */
export function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}
