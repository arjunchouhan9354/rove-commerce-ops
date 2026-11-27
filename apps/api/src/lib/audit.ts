import type { Prisma, PrismaClient } from "../generated/prisma/client.js";

/** Either the normal client or a transaction, so the audit row can be part of the same transaction. */
export type Db = PrismaClient | Prisma.TransactionClient;

export interface AuditEntry {
  actorId: string | null;
  /** e.g. "user.role_changed" */
  action: string;
  entityType: string;
  entityId: string;
  /** One readable line for the activity timeline, e.g. "Changed Priya's role to ADMIN" */
  summary: string;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
}

/** Records who did what. Call it with the transaction client so the log and the change commit together. */
export function writeAudit(db: Db, entry: AuditEntry) {
  return db.auditLog.create({ data: entry });
}
