CREATE OR REPLACE FUNCTION fn_get_effective_price(p_product_id BIGINT)
RETURNS NUMERIC(10, 2)
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
    v_base_price NUMERIC(10, 2);
    v_discount   NUMERIC(5, 2);
BEGIN
    SELECT base_price INTO v_base_price
    FROM products
    WHERE product_id = p_product_id;

    IF v_base_price IS NULL THEN
        RAISE EXCEPTION 'Товар с ID % не найден', p_product_id;
    END IF;

    SELECT COALESCE(MAX(discount_percent), 0) INTO v_discount
    FROM discounts
    WHERE product_id = p_product_id
      AND NOW() BETWEEN start_date AND end_date;

    RETURN ROUND(v_base_price * (1 - v_discount / 100.0), 2);
END;
$$;

CREATE OR REPLACE FUNCTION fn_get_active_discount_percent(p_product_id BIGINT)
RETURNS NUMERIC(5, 2)
LANGUAGE sql
STABLE
AS $$
    SELECT COALESCE(MAX(discount_percent), 0)::NUMERIC(5, 2)
    FROM discounts
    WHERE product_id = p_product_id
      AND NOW() BETWEEN start_date AND end_date;
$$;

CREATE OR REPLACE VIEW v_catalog_active AS
SELECT
    p.product_id,
    p.name,
    p.description,
    c.category_id,
    c.name AS category_name,
    b.brand_id,
    b.name AS brand_name,
    b.country AS brand_country,
    p.gender,
    p.season,
    p.material,
    p.image_url,
    p.base_price,
    fn_get_active_discount_percent(p.product_id) AS discount_percent,
    fn_get_effective_price(p.product_id) AS effective_price,
    COALESCE(v.total_stock, 0) AS total_stock,
    COALESCE(v.available_sizes, ARRAY[]::NUMERIC[]) AS available_sizes,
    COALESCE(ROUND(r.avg_rating, 2), 0) AS avg_rating,
    COALESCE(r.reviews_count, 0) AS reviews_count,
    p.created_at
FROM products p
JOIN categories c ON c.category_id = p.category_id
JOIN brands b ON b.brand_id = p.brand_id
LEFT JOIN (
    SELECT
        product_id,
        SUM(stock_quantity) AS total_stock,
        ARRAY_AGG(DISTINCT size_eu ORDER BY size_eu) FILTER (WHERE stock_quantity > 0) AS available_sizes
    FROM product_variants
    GROUP BY product_id
) v ON v.product_id = p.product_id
LEFT JOIN (
    SELECT
        product_id,
        AVG(rating) AS avg_rating,
        COUNT(*) AS reviews_count
    FROM reviews
    GROUP BY product_id
) r ON r.product_id = p.product_id
WHERE p.is_active = TRUE;

CREATE OR REPLACE VIEW v_order_details AS
SELECT
    o.order_id,
    o.user_id,
    CONCAT_WS(' ', u.last_name, u.first_name, u.middle_name) AS customer_name,
    u.email AS customer_email,
    o.manager_id,
    CONCAT_WS(' ', m.last_name, m.first_name) AS manager_name,
    os.status_code,
    os.status_name,
    pm.name AS payment_method,
    dm.name AS delivery_method,
    dm.delivery_cost,
    o.is_paid,
    o.total_amount,
    COALESCE(oi.items_count, 0) AS total_pairs,
    o.created_at,
    o.updated_at,
    dm.estimated_days_min,
    dm.estimated_days_max
FROM orders o
JOIN users u ON u.user_id = o.user_id
LEFT JOIN users m ON m.user_id = o.manager_id
JOIN order_statuses os ON os.status_id = o.status_id
JOIN payment_methods pm ON pm.payment_method_id = o.payment_method_id
JOIN delivery_methods dm ON dm.delivery_method_id = o.delivery_method_id
LEFT JOIN (
    SELECT order_id, SUM(quantity) AS items_count
    FROM order_items
    GROUP BY order_id
) oi ON oi.order_id = o.order_id;

CREATE OR REPLACE VIEW v_sales_statistics AS
SELECT
    DATE(o.created_at) AS sale_date,
    DATE_TRUNC('month', o.created_at)::DATE AS sale_month,
    c.name AS category_name,
    b.name AS brand_name,
    p.product_id,
    p.name AS product_name,
    os.status_code,
    COUNT(DISTINCT o.order_id) AS orders_count,
    SUM(oi.quantity) AS pairs_sold,
    SUM(oi.quantity * oi.unit_price) AS gross_revenue,
    COALESCE(SUM(ret.returned_qty), 0) AS pairs_returned,
    COALESCE(SUM(ret.refund_sum), 0) AS refund_total,
    SUM(oi.quantity * oi.unit_price) - COALESCE(SUM(ret.refund_sum), 0) AS net_revenue
FROM orders o
JOIN order_statuses os ON os.status_id = o.status_id
JOIN order_items oi ON oi.order_id = o.order_id
JOIN product_variants pv ON pv.variant_id = oi.variant_id
JOIN products p ON p.product_id = pv.product_id
JOIN categories c ON c.category_id = p.category_id
JOIN brands b ON b.brand_id = p.brand_id
LEFT JOIN (
    SELECT
        order_item_id,
        SUM(quantity) AS returned_qty,
        SUM(refund_amount) AS refund_sum
    FROM returns
    GROUP BY order_item_id
) ret ON ret.order_item_id = oi.order_item_id
WHERE os.status_code <> 'cancelled'
GROUP BY
    DATE(o.created_at),
    DATE_TRUNC('month', o.created_at)::DATE,
    c.name,
    b.name,
    p.product_id,
    p.name,
    os.status_code;

CREATE OR REPLACE VIEW v_low_stock_variants AS
SELECT
    pv.variant_id,
    pv.sku,
    p.product_id,
    p.name AS product_name,
    b.name AS brand_name,
    c.name AS category_name,
    pv.size_eu,
    pv.color,
    pv.stock_quantity,
    pv.updated_at
FROM product_variants pv
JOIN products p ON p.product_id = pv.product_id
JOIN brands b ON b.brand_id = p.brand_id
JOIN categories c ON c.category_id = p.category_id
WHERE p.is_active = TRUE AND pv.stock_quantity <= 5
ORDER BY pv.stock_quantity ASC, p.name ASC;

CREATE OR REPLACE PROCEDURE sp_create_order_from_cart(
    IN p_user_id BIGINT,
    IN p_payment_method_id SMALLINT,
    IN p_delivery_method_id SMALLINT,
    IN p_delivery_address TEXT,
    IN p_enc_key TEXT,
    INOUT p_order_id BIGINT DEFAULT NULL
)
LANGUAGE plpgsql
AS $$
DECLARE
    v_is_blocked    BOOLEAN;
    v_status_new_id SMALLINT;
    v_delivery_cost NUMERIC(10, 2);
    v_items_total   NUMERIC(12, 2) := 0;
    v_rec           RECORD;
    v_unit_price    NUMERIC(10, 2);
    v_cart_count    INT;
BEGIN
    SELECT is_blocked INTO v_is_blocked
    FROM users WHERE user_id = p_user_id;

    IF v_is_blocked IS NULL THEN
        RAISE EXCEPTION 'Пользователь не найден';
    ELSIF v_is_blocked THEN
        RAISE EXCEPTION 'Аккаунт пользователя заблокирован';
    END IF;

    IF p_delivery_address IS NULL OR LENGTH(TRIM(p_delivery_address)) < 5 THEN
        RAISE EXCEPTION 'Необходимо указать корректный адрес доставки или пункт выдачи';
    END IF;

    SELECT COUNT(*) INTO v_cart_count
    FROM cart_items WHERE user_id = p_user_id;

    IF v_cart_count = 0 THEN
        RAISE EXCEPTION 'Корзина пуста';
    END IF;

    SELECT status_id INTO v_status_new_id
    FROM order_statuses WHERE status_code = 'new';

    SELECT delivery_cost INTO v_delivery_cost
    FROM delivery_methods WHERE delivery_method_id = p_delivery_method_id;

    IF v_delivery_cost IS NULL THEN
        RAISE EXCEPTION 'Указан некорректный способ доставки';
    END IF;

    INSERT INTO orders (
        user_id, status_id, payment_method_id, delivery_method_id,
        delivery_address_encrypted, is_paid, total_amount
    )
    VALUES (
        p_user_id, v_status_new_id, p_payment_method_id, p_delivery_method_id,
        pgp_sym_encrypt(p_delivery_address, p_enc_key),
        FALSE,
        0
    )
    RETURNING order_id INTO p_order_id;

    FOR v_rec IN
        SELECT
            ci.variant_id,
            ci.quantity,
            pv.product_id,
            pv.stock_quantity,
            pv.sku,
            p.is_active
        FROM cart_items ci
        JOIN product_variants pv ON pv.variant_id = ci.variant_id
        JOIN products p ON p.product_id = pv.product_id
        WHERE ci.user_id = p_user_id
        ORDER BY pv.variant_id
        FOR UPDATE OF pv
    LOOP
        IF NOT v_rec.is_active THEN
            RAISE EXCEPTION 'Товар (артикул %) снят с продажи', v_rec.sku;
        END IF;

        IF v_rec.stock_quantity < v_rec.quantity THEN
            RAISE EXCEPTION 'Недостаточно товара на складе (артикул %, доступно: %, запрошено: %)',
                v_rec.sku, v_rec.stock_quantity, v_rec.quantity;
        END IF;

        v_unit_price := fn_get_effective_price(v_rec.product_id);

        INSERT INTO order_items (order_id, variant_id, quantity, unit_price)
        VALUES (p_order_id, v_rec.variant_id, v_rec.quantity, v_unit_price);

        UPDATE product_variants
        SET stock_quantity = stock_quantity - v_rec.quantity,
            updated_at = NOW()
        WHERE variant_id = v_rec.variant_id;

        v_items_total := v_items_total + (v_unit_price * v_rec.quantity);
    END LOOP;

    UPDATE orders
    SET total_amount = v_items_total + v_delivery_cost,
        updated_at = NOW()
    WHERE order_id = p_order_id;

    DELETE FROM cart_items WHERE user_id = p_user_id;
END;
$$;

CREATE OR REPLACE PROCEDURE sp_cancel_order(
    IN p_order_id BIGINT,
    IN p_actor_id BIGINT
)
LANGUAGE plpgsql
AS $$
DECLARE
    v_current_code VARCHAR(30);
    v_cancel_id    SMALLINT;
    v_item         RECORD;
BEGIN
    SELECT os.status_code INTO v_current_code
    FROM orders o
    JOIN order_statuses os ON os.status_id = o.status_id
    WHERE o.order_id = p_order_id
    FOR UPDATE OF o;

    IF v_current_code IS NULL THEN
        RAISE EXCEPTION 'Заказ #% не найден', p_order_id;
    END IF;

    IF v_current_code NOT IN ('new', 'confirmed') THEN
        RAISE EXCEPTION 'Отмена невозможна: текущий статус заказа "%"', v_current_code;
    END IF;

    SELECT status_id INTO v_cancel_id
    FROM order_statuses WHERE status_code = 'cancelled';

    FOR v_item IN
        SELECT variant_id, quantity
        FROM order_items
        WHERE order_id = p_order_id
        ORDER BY variant_id
    LOOP
        UPDATE product_variants
        SET stock_quantity = stock_quantity + v_item.quantity,
            updated_at = NOW()
        WHERE variant_id = v_item.variant_id;
    END LOOP;

    UPDATE orders
    SET status_id = v_cancel_id,
        updated_at = NOW()
    WHERE order_id = p_order_id;

    INSERT INTO system_logs (user_id, action_type, entity_name, entity_id, details)
    VALUES (
        p_actor_id,
        'ORDER_CANCELLED',
        'orders',
        p_order_id,
        jsonb_build_object('previous_status', v_current_code)
    );
END;
$$;

CREATE OR REPLACE PROCEDURE sp_process_return(
    IN p_order_item_id BIGINT,
    IN p_manager_id BIGINT,
    IN p_quantity INT,
    IN p_reason TEXT,
    IN p_restock BOOLEAN,
    INOUT p_return_id BIGINT DEFAULT NULL
)
LANGUAGE plpgsql
AS $$
DECLARE
    v_order_id      BIGINT;
    v_variant_id    BIGINT;
    v_purchased_qty INT;
    v_unit_price    NUMERIC(10, 2);
    v_status_code   VARCHAR(30);
    v_already_ret   INT;
    v_returned_id   SMALLINT;
    v_total_ord_qty INT;
    v_total_ret_qty INT;
BEGIN
    IF p_quantity <= 0 THEN
        RAISE EXCEPTION 'Количество для возврата должно быть больше 0';
    END IF;

    SELECT oi.order_id, oi.variant_id, oi.quantity, oi.unit_price, os.status_code
    INTO v_order_id, v_variant_id, v_purchased_qty, v_unit_price, v_status_code
    FROM order_items oi
    JOIN orders o ON o.order_id = oi.order_id
    JOIN order_statuses os ON os.status_id = o.status_id
    WHERE oi.order_item_id = p_order_item_id
    FOR UPDATE OF oi;

    IF v_order_id IS NULL THEN
        RAISE EXCEPTION 'Позиция заказа #% не найдена', p_order_item_id;
    END IF;

    IF v_status_code NOT IN ('delivered', 'returned') THEN
        RAISE EXCEPTION 'Возврат доступен только для доставленных заказов (текущий статус: %)', v_status_code;
    END IF;

    SELECT COALESCE(SUM(quantity), 0) INTO v_already_ret
    FROM returns WHERE order_item_id = p_order_item_id;

    IF v_already_ret + p_quantity > v_purchased_qty THEN
        RAISE EXCEPTION 'Превышено количество для возврата (куплено: %, уже возвращено: %)',
            v_purchased_qty, v_already_ret;
    END IF;

    INSERT INTO returns (order_item_id, processed_by, quantity, reason, refund_amount, restocked)
    VALUES (p_order_item_id, p_manager_id, p_quantity, p_reason, v_unit_price * p_quantity, p_restock)
    RETURNING return_id INTO p_return_id;

    IF p_restock THEN
        UPDATE product_variants
        SET stock_quantity = stock_quantity + p_quantity,
            updated_at = NOW()
        WHERE variant_id = v_variant_id;
    END IF;

    SELECT SUM(quantity) INTO v_total_ord_qty FROM order_items WHERE order_id = v_order_id;
    SELECT COALESCE(SUM(r.quantity), 0) INTO v_total_ret_qty
    FROM returns r
    JOIN order_items oi ON oi.order_item_id = r.order_item_id
    WHERE oi.order_id = v_order_id;

    IF v_total_ret_qty >= v_total_ord_qty THEN
        SELECT status_id INTO v_returned_id FROM order_statuses WHERE status_code = 'returned';
        UPDATE orders SET status_id = v_returned_id, updated_at = NOW() WHERE order_id = v_order_id;
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION fn_touch_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at := NOW();
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_users_updated_at
BEFORE UPDATE ON users
FOR EACH ROW EXECUTE FUNCTION fn_touch_updated_at();

CREATE TRIGGER trg_variants_updated_at
BEFORE UPDATE ON product_variants
FOR EACH ROW EXECUTE FUNCTION fn_touch_updated_at();

CREATE TRIGGER trg_orders_updated_at
BEFORE UPDATE ON orders
FOR EACH ROW EXECUTE FUNCTION fn_touch_updated_at();

CREATE OR REPLACE FUNCTION fn_audit_trigger()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_user_id   BIGINT;
    v_entity_id BIGINT;
    v_row_json  JSONB;
BEGIN
    BEGIN
        v_user_id := NULLIF(current_setting('app.current_user_id', TRUE), '')::BIGINT;
    EXCEPTION WHEN OTHERS THEN
        v_user_id := NULL;
    END;

    v_row_json := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;

    v_entity_id := COALESCE(
        (v_row_json ->> 'order_id')::BIGINT,
        (v_row_json ->> 'product_id')::BIGINT,
        (v_row_json ->> 'user_id')::BIGINT,
        (v_row_json ->> 'return_id')::BIGINT,
        (v_row_json ->> 'discount_id')::BIGINT
    );

    INSERT INTO system_logs (user_id, action_type, entity_name, entity_id, details)
    VALUES (
        v_user_id,
        'DB_' || TG_OP,
        TG_TABLE_NAME,
        v_entity_id,
        jsonb_build_object(
            'old', CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN to_jsonb(OLD) - 'password_hash' - 'phone_encrypted' - 'default_address_encrypted' - 'delivery_address_encrypted' ELSE NULL END,
            'new', CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN to_jsonb(NEW) - 'password_hash' - 'phone_encrypted' - 'default_address_encrypted' - 'delivery_address_encrypted' ELSE NULL END
        )
    );

    RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER trg_audit_orders
AFTER INSERT OR UPDATE OR DELETE ON orders
FOR EACH ROW EXECUTE FUNCTION fn_audit_trigger();

CREATE TRIGGER trg_audit_products
AFTER INSERT OR UPDATE OR DELETE ON products
FOR EACH ROW EXECUTE FUNCTION fn_audit_trigger();

CREATE TRIGGER trg_audit_returns
AFTER INSERT OR UPDATE ON returns
FOR EACH ROW EXECUTE FUNCTION fn_audit_trigger();