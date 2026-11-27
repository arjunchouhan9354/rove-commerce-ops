import type { NotificationType, Role } from "../generated/prisma/client.js";
import type { Db } from "./audit.js";

export interface NewNotification {
  type: NotificationType;
  title: string;
  body?: string | null;
  /** The page to open when it's clicked, e.g. "/inventory?lowStock=true" */
  link?: string | null;
}

/**
 * Creates the same notification for every active user with one of these roles.
 * Pass the transaction client so the notification exists only if the change commits.
 */
export async function notifyRoles(
  db: Db,
  roles: Role[],
  notification: NewNotification
) {
  const users = await db.user.findMany({
    where: { role: { in: roles }, isActive: true },
    select: { id: true },
  });
  if (users.length > 0) {
    await db.notification.createMany({
      data: users.map((user) => ({ userId: user.id, ...notification })),
    });
  }
  return users.map((user) => user.id);
}
