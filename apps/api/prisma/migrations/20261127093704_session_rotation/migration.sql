-- DropIndex
DROP INDEX "customers_email_trgm_idx";

-- DropIndex
DROP INDEX "customers_name_trgm_idx";

-- DropIndex
DROP INDEX "orders_order_number_trgm_idx";

-- DropIndex
DROP INDEX "product_variants_sku_trgm_idx";

-- DropIndex
DROP INDEX "products_name_trgm_idx";

-- AlterTable
ALTER TABLE "sessions" ADD COLUMN     "previous_token_hash" TEXT,
ADD COLUMN     "rotated_at" TIMESTAMP(3);
