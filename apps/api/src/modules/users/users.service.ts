import type { z } from "zod";
import { AppError, notFound } from "../../errors/AppError.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { writeAudit } from "../../lib/audit.js";
import type { AccessTokenClaims } from "../../lib/jwt.js";
import { pageArgs, pageMeta } from "../../lib/pagination.js";
import { hashPassword } from "../../lib/password.js";
import type { PrismaClient } from "../../lib/prisma.js";
import { isUniqueViolation } from "../../lib/prismaErrors.js";
import { toPublicUser } from "../auth/auth.service.js";
import type {
  createUserBody,
  listUsersQuery,
  updateUserBody,
} from "./users.schemas.js";
import { containsText } from "../../lib/search.js";

export function createUsersService({ prisma }: { prisma: PrismaClient }) {
  return {
    async list(query: z.output<typeof listUsersQuery>) {
      const where: Prisma.UserWhereInput = {
        role: query.role,
        isActive:
          query.status === "all" ? undefined : query.status === "active",
        OR: query.search
          ? [
              { name: containsText(query.search) },
              { email: containsText(query.search) },
            ]
          : undefined,
      };
      const [users, total] = await Promise.all([
        prisma.user.findMany({
          where,
          orderBy: { createdAt: "asc" },
          ...pageArgs(query.page, query.pageSize),
        }),
        prisma.user.count({ where }),
      ]);
      return {
        data: users.map(toPublicUser),
        meta: pageMeta(query.page, query.pageSize, total),
      };
    },

    async create(
      caller: AccessTokenClaims,
      body: z.output<typeof createUserBody>
    ) {
      const passwordHash = await hashPassword(body.password);
      try {
        return await prisma.$transaction(async (tx) => {
          const user = await tx.user.create({
            data: {
              email: body.email,
              name: body.name,
              role: body.role,
              passwordHash,
            },
          });
          await writeAudit(tx, {
            actorId: caller.userId,
            action: "user.created",
            entityType: "user",
            entityId: user.id,
            summary: `Created user ${user.email} as ${user.role}`,
            after: { email: user.email, role: user.role },
          });
          return toPublicUser(user);
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new AppError(
            409,
            "EMAIL_TAKEN",
            "A user with this email already exists"
          );
        }
        throw error;
      }
    },

    /** Change name, role or active status. Deactivating someone also logs them out everywhere. */
    async update(
      caller: AccessTokenClaims,
      userId: string,
      body: z.output<typeof updateUserBody>
    ) {
      // An admin can't remove their own admin role or deactivate themselves (no lock-out).
      if (
        userId === caller.userId &&
        (body.role !== undefined || body.isActive === false)
      ) {
        throw new AppError(
          400,
          "CANNOT_CHANGE_OWN_ACCESS",
          "You can't change your own role or deactivate yourself"
        );
      }

      return prisma.$transaction(async (tx) => {
        const before = await tx.user.findUnique({ where: { id: userId } });
        if (!before) throw notFound("User");

        const user = await tx.user.update({
          where: { id: userId },
          data: body,
        });

        if (body.isActive === false && before.isActive) {
          await tx.session.updateMany({
            where: { userId, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        }

        const changes: string[] = [];
        if (body.role && body.role !== before.role)
          changes.push(`role ${before.role} → ${body.role}`);
        if (body.isActive !== undefined && body.isActive !== before.isActive) {
          changes.push(body.isActive ? "reactivated" : "deactivated");
        }
        if (body.name && body.name !== before.name)
          changes.push("name changed");

        await writeAudit(tx, {
          actorId: caller.userId,
          action: "user.updated",
          entityType: "user",
          entityId: user.id,
          summary: `Updated user ${user.email}: ${changes.join(", ") || "no changes"}`,
          before: {
            name: before.name,
            role: before.role,
            isActive: before.isActive,
          },
          after: { name: user.name, role: user.role, isActive: user.isActive },
        });
        return toPublicUser(user);
      });
    },
  };
}

export type UsersService = ReturnType<typeof createUsersService>;
