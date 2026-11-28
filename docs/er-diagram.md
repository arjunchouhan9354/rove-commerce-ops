# Database ER diagram

PostgreSQL, managed with Prisma (`apps/api/prisma/schema.prisma`). GitHub renders the diagram below.
Only keys and the most important columns are shown; every table also has `created_at` / `updated_at`.

```mermaid
erDiagram
    users ||--o{ sessions : "logs in on"
    users ||--o{ notifications : receives
    users ||--o{ audit_logs : "acts in"
    users ||--o{ tickets : "is assigned"
    users ||--o{ ticket_messages : writes

    categories ||--o{ categories : "parent of"
    categories ||--o{ products : contains
    products ||--|{ product_variants : "has variants"
    products ||--o{ product_media : "has images"

    product_variants ||--o{ inventory_levels : "stocked as"
    warehouses ||--o{ inventory_levels : holds
    product_variants ||--o{ inventory_movements : "ledger for"
    warehouses ||--o{ inventory_movements : "ledger in"

    product_variants ||--o{ listings : "listed as"
    marketplaces ||--o{ listings : offers
    marketplaces ||--o{ sync_runs : "sync history"

    customers ||--o{ orders : places
    marketplaces |o--o{ orders : "source of"
    warehouses ||--o{ orders : fulfils
    orders ||--|{ order_items : contains
    product_variants ||--o{ order_items : "sold as"
    orders ||--o{ order_status_history : "status changes"

    customers ||--o{ tickets : opens
    orders |o--o{ tickets : "about"
    tickets ||--|{ ticket_messages : thread
    ticket_messages ||--o{ attachments : "has files"

    users {
        uuid id PK
        string email UK
        string password_hash
        enum role "ADMIN MANAGER WAREHOUSE SUPPORT VIEWER"
        bool is_active
    }
    sessions {
        uuid id PK
        uuid user_id FK
        string refresh_token_hash
        string previous_token_hash
        timestamp rotated_at
        timestamp expires_at
        timestamp revoked_at
    }
    categories {
        uuid id PK
        string slug UK
        uuid parent_id FK
    }
    products {
        uuid id PK
        string slug UK
        enum status "DRAFT ACTIVE ARCHIVED"
        uuid category_id FK
    }
    product_variants {
        uuid id PK
        uuid product_id FK
        string sku UK
        int price_cents
        json attributes
    }
    product_media {
        uuid id PK
        uuid product_id FK
        string url
        string storage_key
        int sort_order
    }
    warehouses {
        uuid id PK
        string code UK
    }
    inventory_levels {
        uuid id PK
        uuid variant_id FK
        uuid warehouse_id FK
        int on_hand "CHECK >= 0"
        int reserved "CHECK 0..on_hand"
        int low_stock_threshold
    }
    inventory_movements {
        uuid id PK
        uuid variant_id FK
        uuid warehouse_id FK
        enum type "ADJUSTMENT TRANSFER_IN/OUT RESERVE RELEASE SHIP"
        int quantity "signed"
        string ref_type
        uuid ref_id
    }
    marketplaces {
        uuid id PK
        enum code UK "AMAZON WALMART SHOPIFY EBAY BESTBUY"
    }
    listings {
        uuid id PK
        uuid variant_id FK
        uuid marketplace_id FK
        int price_override_cents
        int stock_buffer
        int stock_override
        enum sync_status "PENDING SYNCING SYNCED FAILED"
        string last_error
    }
    sync_runs {
        uuid id PK
        uuid marketplace_id FK
        enum type "LISTING_SYNC ORDER_IMPORT"
        enum status
    }
    customers {
        uuid id PK
        string email UK
        string name
    }
    orders {
        uuid id PK
        string order_number UK
        uuid marketplace_id FK "null = manual"
        string external_order_id "UK with marketplace_id"
        uuid customer_id FK
        uuid warehouse_id FK
        enum status "PENDING CONFIRMED PACKED SHIPPED DELIVERED CANCELLED"
        int total_cents
        int version "optimistic lock"
    }
    order_items {
        uuid id PK
        uuid order_id FK
        uuid variant_id FK
        string sku "copied at order time"
        int quantity "CHECK > 0"
        int unit_price_cents
    }
    order_status_history {
        uuid id PK
        uuid order_id FK
        enum from_status
        enum to_status
        uuid actor_id FK
    }
    tickets {
        uuid id PK
        int number UK
        uuid customer_id FK
        uuid order_id FK
        enum priority "URGENT HIGH MEDIUM LOW"
        enum status
        uuid assignee_id FK
        timestamp sla_due_at
        bool sla_breached
    }
    ticket_messages {
        uuid id PK
        uuid ticket_id FK
        uuid author_id FK "null = customer"
        bool is_internal
    }
    attachments {
        uuid id PK
        uuid message_id FK
        string storage_key "random, private bucket"
        string file_name
        int size_bytes
    }
    audit_logs {
        uuid id PK
        uuid actor_id FK
        string action
        string entity_type
        string entity_id
        string summary
        json before
        json after
    }
    notifications {
        uuid id PK
        uuid user_id FK
        enum type
        string title
        timestamp read_at
    }
```

## Design notes

- **Variants are the sellable unit.** Stock, marketplace listings and order lines all point at `product_variants`, not `products`.
- **Stock is per variant per warehouse** (`inventory_levels`, unique on both). `available = on_hand − reserved`. CHECK constraints make negative or over-reserved stock impossible, even if application code has a bug.
- **Every stock change writes a row to `inventory_movements`** (a ledger), so the history of any number can be explained.
- **Order lines copy SKU, name and price** at order time, so editing a product later doesn't change past orders.
- **`orders (marketplace_id, external_order_id)` is unique**, so importing the same marketplace order twice can't create a duplicate.
- **Order numbers** (`RO-100001`…) come from a Postgres sequence (`order_number_seq`), so two orders created at the same moment can never get the same number.
- **`sessions` keep the previous refresh-token hash** for a few seconds after each rotation, so two tabs refreshing at once aren't mistaken for a stolen token; any older token ends the session.
- **`orders.version`** is an optimistic lock: a status change with a stale version is rejected with 409.
- **`audit_logs`** is written in the same transaction as the change it describes, and feeds the activity timelines.

## Indexes

| Index                                                                                                            | Used by                            |
| ---------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| `orders (status, placed_at)`, `orders (placed_at)`, `orders (marketplace_id, placed_at)`, `orders (customer_id)` | Order list filters, dashboard KPIs |
| `inventory_levels (variant_id, warehouse_id)` unique, `(warehouse_id)`                                           | Stock lookups and warehouse filter |
| `inventory_movements (variant_id, created_at)`, `(warehouse_id, created_at)`                                     | Stock history                      |
| `listings (marketplace_id, sync_status)`                                                                         | Listings filtered by sync status   |
| `tickets (status, sla_due_at)`, `(assignee_id, status)`                                                          | SLA check job, "my tickets"        |
| `audit_logs (entity_type, entity_id, created_at)`, `(created_at)`                                                | Per-item timeline, global feed     |
| `notifications (user_id, created_at)`, `(user_id, read_at)`                                                      | Notification list, unread count    |
| Trigram GIN on product name, variant SKU, customer name and email, order number                                  | Global search (`ILIKE '%term%'`)   |
