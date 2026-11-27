CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE roles (
    role_id     SMALLSERIAL PRIMARY KEY,
    role_name   VARCHAR(30) NOT NULL UNIQUE,
    description VARCHAR(150)
);

CREATE TABLE users (
    user_id                   BIGSERIAL PRIMARY KEY,
    role_id                   SMALLINT NOT NULL REFERENCES roles(role_id),
    email                     VARCHAR(255) NOT NULL UNIQUE,
    password_hash             VARCHAR(255) NOT NULL,
    first_name                VARCHAR(100) NOT NULL,
    last_name                 VARCHAR(100) NOT NULL,
    middle_name               VARCHAR(100),
    phone_encrypted           BYTEA,
    default_address_encrypted BYTEA,
    is_blocked                BOOLEAN NOT NULL DEFAULT FALSE,
    created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_users_email_format CHECK (email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$')
);

CREATE TABLE categories (
    category_id SERIAL PRIMARY KEY,
    name        VARCHAR(100) NOT NULL UNIQUE,
    description TEXT
);

CREATE TABLE brands (
    brand_id SERIAL PRIMARY KEY,
    name     VARCHAR(100) NOT NULL UNIQUE,
    country  VARCHAR(80)
);

CREATE TABLE products (
    product_id  BIGSERIAL PRIMARY KEY,
    category_id INT NOT NULL REFERENCES categories(category_id) ON DELETE RESTRICT,
    brand_id    INT NOT NULL REFERENCES brands(brand_id) ON DELETE RESTRICT,
    name        VARCHAR(200) NOT NULL,
    description TEXT,
    base_price  NUMERIC(10, 2) NOT NULL CHECK (base_price > 0),
    gender      VARCHAR(20) NOT NULL CHECK (gender IN ('men', 'women', 'unisex', 'kids')),
    season      VARCHAR(20) NOT NULL CHECK (season IN ('winter', 'summer', 'demi', 'all')),
    material    VARCHAR(100) NOT NULL,
    image_url   VARCHAR(500),
    is_active   BOOLEAN NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE product_variants (
    variant_id     BIGSERIAL PRIMARY KEY,
    product_id     BIGINT NOT NULL REFERENCES products(product_id) ON DELETE CASCADE,
    sku            VARCHAR(64) NOT NULL UNIQUE,
    size_eu        NUMERIC(4, 1) NOT NULL CHECK (size_eu BETWEEN 16.0 AND 52.0),
    color          VARCHAR(50) NOT NULL,
    stock_quantity INT NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_product_size_color UNIQUE (product_id, size_eu, color)
);

CREATE TABLE discounts (
    discount_id      BIGSERIAL PRIMARY KEY,
    product_id       BIGINT NOT NULL REFERENCES products(product_id) ON DELETE CASCADE,
    discount_percent NUMERIC(5, 2) NOT NULL CHECK (discount_percent > 0 AND discount_percent <= 90),
    start_date       TIMESTAMPTZ NOT NULL,
    end_date         TIMESTAMPTZ NOT NULL,
    created_by       BIGINT REFERENCES users(user_id) ON DELETE SET NULL,
    CONSTRAINT chk_discount_dates CHECK (end_date > start_date)
);

CREATE TABLE cart_items (
    cart_item_id BIGSERIAL PRIMARY KEY,
    user_id      BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    variant_id   BIGINT NOT NULL REFERENCES product_variants(variant_id) ON DELETE CASCADE,
    quantity     INT NOT NULL CHECK (quantity > 0),
    added_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_cart_user_variant UNIQUE (user_id, variant_id)
);

CREATE TABLE order_statuses (
    status_id   SMALLSERIAL PRIMARY KEY,
    status_code VARCHAR(30) NOT NULL UNIQUE,
    status_name VARCHAR(60) NOT NULL
);

CREATE TABLE payment_methods (
    payment_method_id SMALLSERIAL PRIMARY KEY,
    name              VARCHAR(80) NOT NULL UNIQUE
);

CREATE TABLE delivery_methods (
    delivery_method_id SMALLSERIAL PRIMARY KEY,
    name               VARCHAR(80) NOT NULL UNIQUE,
    delivery_cost      NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (delivery_cost >= 0),
    estimated_days_min SMALLINT NOT NULL DEFAULT 1 CHECK (estimated_days_min >= 0),
    estimated_days_max SMALLINT NOT NULL DEFAULT 3 CHECK (estimated_days_max >= estimated_days_min)
);

CREATE TABLE pickup_points (
    pickup_point_id   SERIAL PRIMARY KEY,
    code              VARCHAR(30) NOT NULL UNIQUE,
    city              VARCHAR(80) NOT NULL,
    address           VARCHAR(255) NOT NULL,
    work_hours        VARCHAR(100) NOT NULL DEFAULT 'Ежедневно 09:00–21:00',
    delivery_days_min SMALLINT NOT NULL DEFAULT 2 CHECK (delivery_days_min >= 0),
    delivery_days_max SMALLINT NOT NULL DEFAULT 4 CHECK (delivery_days_max >= delivery_days_min),
    is_active         BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE orders (
    order_id                   BIGSERIAL PRIMARY KEY,
    user_id                    BIGINT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
    manager_id                 BIGINT REFERENCES users(user_id) ON DELETE SET NULL,
    status_id                  SMALLINT NOT NULL REFERENCES order_statuses(status_id),
    payment_method_id          SMALLINT NOT NULL REFERENCES payment_methods(payment_method_id),
    delivery_method_id         SMALLINT NOT NULL REFERENCES delivery_methods(delivery_method_id),
    delivery_address_encrypted BYTEA NOT NULL,
    is_paid                    BOOLEAN NOT NULL DEFAULT FALSE,
    total_amount               NUMERIC(12, 2) NOT NULL CHECK (total_amount >= 0),
    created_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE order_items (
    order_item_id BIGSERIAL PRIMARY KEY,
    order_id      BIGINT NOT NULL REFERENCES orders(order_id) ON DELETE CASCADE,
    variant_id    BIGINT NOT NULL REFERENCES product_variants(variant_id) ON DELETE RESTRICT,
    quantity      INT NOT NULL CHECK (quantity > 0),
    unit_price    NUMERIC(10, 2) NOT NULL CHECK (unit_price >= 0)
);

CREATE TABLE returns (
    return_id     BIGSERIAL PRIMARY KEY,
    order_item_id BIGINT NOT NULL REFERENCES order_items(order_item_id) ON DELETE RESTRICT,
    processed_by  BIGINT REFERENCES users(user_id) ON DELETE SET NULL,
    quantity      INT NOT NULL CHECK (quantity > 0),
    reason        TEXT NOT NULL,
    refund_amount NUMERIC(10, 2) NOT NULL CHECK (refund_amount >= 0),
    restocked     BOOLEAN NOT NULL DEFAULT FALSE,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE reviews (
    review_id  BIGSERIAL PRIMARY KEY,
    user_id    BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    product_id BIGINT NOT NULL REFERENCES products(product_id) ON DELETE CASCADE,
    rating     SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment    TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_review_user_product UNIQUE (user_id, product_id)
);

CREATE TABLE system_logs (
    log_id      BIGSERIAL PRIMARY KEY,
    user_id     BIGINT REFERENCES users(user_id) ON DELETE SET NULL,
    action_type VARCHAR(50) NOT NULL,
    entity_name VARCHAR(60),
    entity_id   BIGINT,
    details     JSONB,
    ip_address  INET,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE system_settings (
    setting_key   VARCHAR(100) PRIMARY KEY,
    setting_value TEXT NOT NULL,
    description   VARCHAR(255),
    updated_by    BIGINT REFERENCES users(user_id) ON DELETE SET NULL,
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE backup_logs (
    backup_id       BIGSERIAL PRIMARY KEY,
    created_by      BIGINT REFERENCES users(user_id) ON DELETE SET NULL,
    file_name       VARCHAR(255) NOT NULL,
    file_size_bytes BIGINT CHECK (file_size_bytes >= 0),
    status          VARCHAR(20) NOT NULL CHECK (status IN ('success', 'failed', 'in_progress')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_products_filter ON products (category_id, brand_id, gender, season, base_price) WHERE is_active = TRUE;
CREATE INDEX idx_products_name_trgm ON products USING GIN (name gin_trgm_ops);
CREATE INDEX idx_products_fts ON products USING GIN (to_tsvector('russian', COALESCE(name, '') || ' ' || COALESCE(description, '') || ' ' || COALESCE(material, '')));
CREATE INDEX idx_variants_product_stock ON product_variants (product_id, size_eu, color, stock_quantity);
CREATE INDEX idx_discounts_active ON discounts (product_id, start_date, end_date);
CREATE INDEX idx_orders_user_status_date ON orders (user_id, status_id, created_at DESC);
CREATE INDEX idx_order_items_order ON order_items (order_id);
CREATE INDEX idx_system_logs_created ON system_logs (created_at DESC, action_type);