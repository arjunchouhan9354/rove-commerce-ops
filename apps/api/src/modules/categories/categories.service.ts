import type { z } from "zod";
import { AppError, notFound } from "../../errors/AppError.js";
import { writeAudit } from "../../lib/audit.js";
import type { AccessTokenClaims } from "../../lib/jwt.js";
import type { PrismaClient } from "../../lib/prisma.js";
import { slugify, uniqueSlug } from "../../lib/slug.js";
import type { categoryBody, updateCategoryBody } from "./categories.schemas.js";

export interface CategoryNode {
  id: string;
  name: string;
  slug: string;
  parentId: string | null;
  productCount: number;
  children: CategoryNode[];
}

export function createCategoriesService({ prisma }: { prisma: PrismaClient }) {
  /** True if `candidateParentId` is `categoryId` itself or sits anywhere below it. */
  async function wouldCreateCycle(
    categoryId: string,
    candidateParentId: string
  ) {
    let current: string | null = candidateParentId;
    while (current) {
      if (current === categoryId) return true;
      const parent: { parentId: string | null } | null =
        await prisma.category.findUnique({
          where: { id: current },
          select: { parentId: true },
        });
      current = parent?.parentId ?? null;
    }
    return false;
  }

  async function assertParentExists(parentId: string | null | undefined) {
    if (!parentId) return;
    const parent = await prisma.category.findUnique({
      where: { id: parentId },
    });
    if (!parent)
      throw new AppError(
        400,
        "PARENT_NOT_FOUND",
        "The parent category doesn't exist"
      );
  }

  return {
    /** All categories as a tree, with how many products each one has directly. */
    async tree(): Promise<CategoryNode[]> {
      const categories = await prisma.category.findMany({
        orderBy: { name: "asc" },
        include: { _count: { select: { products: true } } },
      });
      const nodes = new Map<string, CategoryNode>(
        categories.map((c) => [
          c.id,
          {
            id: c.id,
            name: c.name,
            slug: c.slug,
            parentId: c.parentId,
            productCount: c._count.products,
            children: [],
          },
        ])
      );
      const roots: CategoryNode[] = [];
      for (const node of nodes.values()) {
        const parent = node.parentId ? nodes.get(node.parentId) : undefined;
        if (parent) parent.children.push(node);
        else roots.push(node);
      }
      return roots;
    },

    async create(
      caller: AccessTokenClaims,
      body: z.output<typeof categoryBody>
    ) {
      await assertParentExists(body.parentId);
      const slug = await uniqueSlug(slugify(body.name), async (s) =>
        Boolean(await prisma.category.findUnique({ where: { slug: s } }))
      );
      return prisma.$transaction(async (tx) => {
        const category = await tx.category.create({ data: { ...body, slug } });
        await writeAudit(tx, {
          actorId: caller.userId,
          action: "category.created",
          entityType: "category",
          entityId: category.id,
          summary: `Created category ${category.name}`,
        });
        return category;
      });
    },

    async update(
      caller: AccessTokenClaims,
      id: string,
      body: z.output<typeof updateCategoryBody>
    ) {
      const existing = await prisma.category.findUnique({ where: { id } });
      if (!existing) throw notFound("Category");
      if (body.parentId) {
        await assertParentExists(body.parentId);
        if (await wouldCreateCycle(id, body.parentId)) {
          throw new AppError(
            400,
            "CATEGORY_CYCLE",
            "A category can't be moved inside itself or one of its own subcategories"
          );
        }
      }
      return prisma.$transaction(async (tx) => {
        const category = await tx.category.update({
          where: { id },
          data: body,
        });
        await writeAudit(tx, {
          actorId: caller.userId,
          action: "category.updated",
          entityType: "category",
          entityId: id,
          summary: `Updated category ${category.name}`,
          before: { name: existing.name, parentId: existing.parentId },
          after: { name: category.name, parentId: category.parentId },
        });
        return category;
      });
    },
  };
}

export type CategoriesService = ReturnType<typeof createCategoriesService>;
