import { randomUUID } from "node:crypto";
import { AppError } from "../../errors/AppError.js";
import type { MovementType } from "../../generated/prisma/client.js";
import type { Db } from "../../lib/audit.js";
import { notifyRoles } from "../../lib/notifications.js";

/**
 * THE STOCK ENGINE. Every change to stock goes through one of these functions.
 *
 * Stock is kept per variant per warehouse: on_hand (physically there) and reserved (promised to
 * confirmed orders). available = on_hand - reserved.
 *
 * How it stays correct when many requests run at once:
 *   Each change is ONE conditional UPDATE, e.g.
 *     UPDATE ... SET reserved = reserved + 3 WHERE ... AND on_hand - reserved >= 3
 *   Postgres checks the condition and writes the row in a single step while holding the row lock.
 *   If two orders race for the last unit, the second one finds the condition false, updates
 *   0 rows, and gets "insufficient stock". No read-then-write gap, so no overselling.
 *   (CHECK constraints on the table are the safety net if code ever gets this wrong.)
 *
 * Every function must be called with a TRANSACTION client, so the stock change, its ledger row,
 * the marketplace resync flag and any low-stock notification commit together or not at all.
 */

interface LevelRow {
  onHand: number;
  reserved: number;
  lowStockThreshold: number;
}

/** What every stock change needs to know. `quantity` is always a positive number of units. */
export interface StockChange {
  variantId: string;
  warehouseId: string;
  quantity: number;
  actorId: string | null;
  /** What caused it, e.g. "ORDER" + the order id, or "ADJUSTMENT". */
  refType: string;
  refId?: string | null;
  reason?: string | null;
}

export const availableOf = (level: LevelRow) => level.onHand - level.reserved;

/**
 * True only when stock goes from "at or above the threshold" to "below it".
 * Alerting on every change while low would send a notification for every single sale.
 */
export function crossedBelowThreshold(
  availableBefore: number,
  availableAfter: number,
  threshold: number
) {
  return availableBefore >= threshold && availableAfter < threshold;
}

async function insufficientStock(db: Db, change: StockChange, action: string) {
  const level = await db.inventoryLevel.findUnique({
    where: {
      variantId_warehouseId: {
        variantId: change.variantId,
        warehouseId: change.warehouseId,
      },
    },
  });
  const available = level ? availableOf(level) : 0;
  return new AppError(
    409,
    "INSUFFICIENT_STOCK",
    `Not enough stock to ${action}: ${available} available, ${change.quantity} needed`,
    { available, requested: change.quantity }
  );
}

/** Ledger row + marketplace resync flag + low-stock check. Runs after every successful change. */
async function recordChange(
  db: Db,
  change: StockChange,
  type: MovementType,
  signedQuantity: number,
  availableBefore: number,
  after: LevelRow
) {
  await db.inventoryMovement.create({
    data: {
      variantId: change.variantId,
      warehouseId: change.warehouseId,
      type,
      quantity: signedQuantity,
      reason: change.reason ?? null,
      refType: change.refType,
      refId: change.refId ?? null,
      actorId: change.actorId,
    },
  });

  // Marketplaces show our available quantity, so their listings must be pushed again.
  // Listings with a fixed stockOverride (e.g. "show 0, paused") don't depend on stock.
  await db.listing.updateMany({
    where: { variantId: change.variantId, stockOverride: null },
    data: { syncStatus: "PENDING" },
  });

  const availableAfter = availableOf(after);
  if (
    crossedBelowThreshold(
      availableBefore,
      availableAfter,
      after.lowStockThreshold
    )
  ) {
    const [variant, warehouse] = await Promise.all([
      db.productVariant.findUniqueOrThrow({
        where: { id: change.variantId },
        select: { sku: true },
      }),
      db.warehouse.findUniqueOrThrow({
        where: { id: change.warehouseId },
        select: { code: true },
      }),
    ]);
    await notifyRoles(db, ["MANAGER", "WAREHOUSE"], {
      type: "LOW_STOCK",
      title: `Low stock: ${variant.sku} at ${warehouse.code}`,
      body: `${availableAfter} available (threshold ${after.lowStockThreshold})`,
      link: `/inventory/${change.variantId}`,
    });
  }
}

/** Promise units to an order. Fails if fewer than `quantity` are available. */
export async function reserveStock(db: Db, change: StockChange) {
  const [after] = await db.$queryRaw<LevelRow[]>`
    UPDATE inventory_levels
       SET reserved = reserved + ${change.quantity}, updated_at = now()
     WHERE variant_id = ${change.variantId}::uuid
       AND warehouse_id = ${change.warehouseId}::uuid
       AND on_hand - reserved >= ${change.quantity}
    RETURNING on_hand AS "onHand", reserved, low_stock_threshold AS "lowStockThreshold"`;
  if (!after) throw await insufficientStock(db, change, "reserve");
  await recordChange(
    db,
    change,
    "RESERVE",
    change.quantity,
    availableOf(after) + change.quantity,
    after
  );
  return after;
}

/** Give back units that were reserved (order cancelled). */
export async function releaseStock(db: Db, change: StockChange) {
  const [after] = await db.$queryRaw<LevelRow[]>`
    UPDATE inventory_levels
       SET reserved = reserved - ${change.quantity}, updated_at = now()
     WHERE variant_id = ${change.variantId}::uuid
       AND warehouse_id = ${change.warehouseId}::uuid
       AND reserved >= ${change.quantity}
    RETURNING on_hand AS "onHand", reserved, low_stock_threshold AS "lowStockThreshold"`;
  if (!after) {
    throw new AppError(
      409,
      "NOT_RESERVED",
      "These units aren't reserved, so they can't be released"
    );
  }
  await recordChange(
    db,
    change,
    "RELEASE",
    -change.quantity,
    availableOf(after) - change.quantity,
    after
  );
  return after;
}

/** Reserved units leave the building (order shipped): both on_hand and reserved go down. */
export async function shipStock(db: Db, change: StockChange) {
  const [after] = await db.$queryRaw<LevelRow[]>`
    UPDATE inventory_levels
       SET on_hand = on_hand - ${change.quantity},
           reserved = reserved - ${change.quantity},
           updated_at = now()
     WHERE variant_id = ${change.variantId}::uuid
       AND warehouse_id = ${change.warehouseId}::uuid
       AND reserved >= ${change.quantity}
    RETURNING on_hand AS "onHand", reserved, low_stock_threshold AS "lowStockThreshold"`;
  if (!after) {
    throw new AppError(
      409,
      "NOT_RESERVED",
      "These units aren't reserved, so they can't be shipped"
    );
  }
  // Available doesn't change: those units were already promised.
  await recordChange(
    db,
    change,
    "SHIP",
    -change.quantity,
    availableOf(after),
    after
  );
  return after;
}

/** Adds units, creating the stock row if this warehouse never had the variant. */
async function addOnHand(
  db: Db,
  variantId: string,
  warehouseId: string,
  quantity: number
) {
  const [after] = await db.$queryRaw<LevelRow[]>`
    INSERT INTO inventory_levels (id, variant_id, warehouse_id, on_hand, updated_at)
    VALUES (gen_random_uuid(), ${variantId}::uuid, ${warehouseId}::uuid, ${quantity}, now())
    ON CONFLICT (variant_id, warehouse_id)
    DO UPDATE SET on_hand = inventory_levels.on_hand + EXCLUDED.on_hand, updated_at = now()
    RETURNING on_hand AS "onHand", reserved, low_stock_threshold AS "lowStockThreshold"`;
  return after!;
}

/** Removes units, but never below what's reserved for orders. Returns null if there aren't enough. */
async function removeOnHand(
  db: Db,
  variantId: string,
  warehouseId: string,
  quantity: number
) {
  const [after] = await db.$queryRaw<LevelRow[]>`
    UPDATE inventory_levels
       SET on_hand = on_hand - ${quantity}, updated_at = now()
     WHERE variant_id = ${variantId}::uuid
       AND warehouse_id = ${warehouseId}::uuid
       AND on_hand - reserved >= ${quantity}
    RETURNING on_hand AS "onHand", reserved, low_stock_threshold AS "lowStockThreshold"`;
  return after ?? null;
}

/**
 * A manual correction: received goods (+), damaged or lost (-), a stock count.
 * `delta` is signed. Units reserved for orders can't be adjusted away.
 */
export async function adjustStock(
  db: Db,
  change: Omit<StockChange, "quantity"> & { delta: number }
) {
  const { delta, ...rest } = change;
  const quantity = Math.abs(delta);
  const after =
    delta > 0
      ? await addOnHand(db, change.variantId, change.warehouseId, quantity)
      : await removeOnHand(db, change.variantId, change.warehouseId, quantity);
  if (!after)
    throw await insufficientStock(db, { ...rest, quantity }, "remove");
  await recordChange(
    db,
    { ...rest, quantity },
    "ADJUSTMENT",
    delta,
    availableOf(after) - delta,
    after
  );
  return after;
}

/** Moves available units between warehouses. Both halves happen in the caller's transaction. */
export async function transferStock(
  db: Db,
  change: Omit<StockChange, "warehouseId" | "refType"> & {
    fromWarehouseId: string;
    toWarehouseId: string;
  }
) {
  const { fromWarehouseId, toWarehouseId, ...rest } = change;
  const transferId = randomUUID(); // links the OUT and IN ledger rows

  // Lock both rows in a fixed order (by warehouse id). Without this, a transfer A→B and a
  // transfer B→A at the same moment could each lock one row and wait for the other: a deadlock.
  await db.$queryRaw`
    SELECT id FROM inventory_levels
     WHERE variant_id = ${change.variantId}::uuid
       AND warehouse_id IN (${fromWarehouseId}::uuid, ${toWarehouseId}::uuid)
     ORDER BY warehouse_id
       FOR UPDATE`;

  const source = await removeOnHand(
    db,
    change.variantId,
    fromWarehouseId,
    change.quantity
  );
  const out = {
    ...rest,
    warehouseId: fromWarehouseId,
    refType: "TRANSFER",
    refId: transferId,
  };
  if (!source) throw await insufficientStock(db, out, "transfer");
  await recordChange(
    db,
    out,
    "TRANSFER_OUT",
    -change.quantity,
    availableOf(source) + change.quantity,
    source
  );

  const target = await addOnHand(
    db,
    change.variantId,
    toWarehouseId,
    change.quantity
  );
  const into = {
    ...rest,
    warehouseId: toWarehouseId,
    refType: "TRANSFER",
    refId: transferId,
  };
  await recordChange(
    db,
    into,
    "TRANSFER_IN",
    change.quantity,
    availableOf(target) - change.quantity,
    target
  );

  return { transferId, source, target };
}
