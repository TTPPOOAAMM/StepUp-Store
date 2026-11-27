from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request

from app.core.config import settings
from app.core.db import get_db
from app.core.security import get_current_user, require_roles, send_audit_log
from app.schemas import (
    CartItemAdd,
    CartItemUpdate,
    OrderCreate,
    OrderStatusUpdate,
    ReturnCreate,
)

router = APIRouter(prefix="/api", tags=["Корзина, заказы и возвраты"])

@router.get("/cart")
def get_cart(user: dict = Depends(get_current_user)):
    with get_db() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT
                ci.cart_item_id,
                ci.variant_id,
                ci.quantity,
                pv.sku,
                pv.size_eu,
                pv.color,
                pv.stock_quantity,
                p.product_id,
                p.name AS product_name,
                p.image_url,
                b.name AS brand_name,
                fn_get_effective_price(p.product_id) AS unit_price,
                (fn_get_effective_price(p.product_id) * ci.quantity) AS line_total
            FROM cart_items ci
            JOIN product_variants pv ON pv.variant_id = ci.variant_id
            JOIN products p ON p.product_id = pv.product_id
            JOIN brands b ON b.brand_id = p.brand_id
            WHERE ci.user_id = %s
            ORDER BY ci.added_at DESC
            """,
            (user["user_id"],),
        )
        items = cur.fetchall()
    total = sum(float(i["line_total"]) for i in items)
    return {"items": items, "subtotal": round(total, 2)}


@router.post("/cart", status_code=201)
def add_to_cart(data: CartItemAdd, user: dict = Depends(get_current_user)):
    with get_db(actor_id=user["user_id"]) as conn, conn.cursor() as cur:
        cur.execute("SELECT stock_quantity FROM product_variants WHERE variant_id = %s", (data.variant_id,))
        var = cur.fetchone()
        if not var:
            raise HTTPException(status_code=404, detail="Выбранный размер не найден")
        if var["stock_quantity"] < data.quantity:
            raise HTTPException(status_code=400, detail="Недостаточно товара на складе")

        cur.execute(
            """
            INSERT INTO cart_items (user_id, variant_id, quantity)
            VALUES (%s, %s, %s)
            ON CONFLICT (user_id, variant_id)
            DO UPDATE SET quantity = LEAST(cart_items.quantity + EXCLUDED.quantity, %s)
            RETURNING *
            """,
            (user["user_id"], data.variant_id, data.quantity, var["stock_quantity"]),
        )
        return cur.fetchone()

@router.put("/cart/{cart_item_id}")
def update_cart_item(cart_item_id: int, data: CartItemUpdate, user: dict = Depends(get_current_user)):
    with get_db(actor_id=user["user_id"]) as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT pv.stock_quantity
            FROM cart_items ci
            JOIN product_variants pv ON pv.variant_id = ci.variant_id
            WHERE ci.cart_item_id = %s AND ci.user_id = %s
            """,
            (cart_item_id, user["user_id"]),
        )
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Позиция в корзине не найдена")
        if data.quantity > row["stock_quantity"]:
            raise HTTPException(status_code=400, detail=f"На складе доступно только {row['stock_quantity']} шт.")

        cur.execute(
            "UPDATE cart_items SET quantity = %s WHERE cart_item_id = %s RETURNING *",
            (data.quantity, cart_item_id),
        )
        return cur.fetchone()

@router.delete("/cart/{cart_item_id}")
def remove_cart_item(cart_item_id: int, user: dict = Depends(get_current_user)):
    with get_db(actor_id=user["user_id"]) as conn, conn.cursor() as cur:
        cur.execute(
            "DELETE FROM cart_items WHERE cart_item_id = %s AND user_id = %s RETURNING cart_item_id",
            (cart_item_id, user["user_id"]),
        )
        if not cur.fetchone():
            raise HTTPException(status_code=404, detail="Позиция не найдена")
    return {"message": "Удалено из корзины"}

@router.get("/orders/dictionaries")
def get_order_dictionaries():
    with get_db() as conn, conn.cursor() as cur:
        cur.execute("SELECT * FROM payment_methods ORDER BY payment_method_id")
        payment_methods = cur.fetchall()
        cur.execute("SELECT * FROM delivery_methods ORDER BY delivery_method_id")
        delivery_methods = cur.fetchall()
        cur.execute("SELECT * FROM order_statuses ORDER BY status_id")
        statuses = cur.fetchall()
        cur.execute(
            """
            SELECT pickup_point_id, code, city, address, work_hours, delivery_days_min, delivery_days_max
            FROM pickup_points
            WHERE is_active = TRUE
            ORDER BY city, code
            """
        )
        pickup_points = cur.fetchall()
    return {
        "payment_methods": payment_methods,
        "delivery_methods": delivery_methods,
        "statuses": statuses,
        "pickup_points": pickup_points,
    }

@router.post("/orders", status_code=201)
def create_order(
    data: OrderCreate,
    request: Request,
    bg: BackgroundTasks,
    user: dict = Depends(get_current_user),
):
    with get_db(actor_id=user["user_id"]) as conn, conn.cursor() as cur:
        cur.execute(
            "CALL sp_create_order_from_cart(%s, %s, %s, %s, %s, %s)",
            (
                user["user_id"],
                data.payment_method_id,
                data.delivery_method_id,
                data.delivery_address,
                settings.DATA_ENCRYPTION_KEY,
                None,
            ),
        )
        result = cur.fetchone()
        order_id = result["p_order_id"]

        cur.execute("SELECT * FROM v_order_details WHERE order_id = %s", (order_id,))
        order = cur.fetchone()

    bg.add_task(send_audit_log, "ORDER_CREATED", user["user_id"], "orders", order_id, None, request)
    return order

@router.get("/orders")
def list_orders(
    status_code: Optional[str] = None,
    search: Optional[str] = None,
    user: dict = Depends(get_current_user),
):
    conditions = ["1=1"]
    params = []

    if user["role_name"] == "customer":
        conditions.append("user_id = %s")
        params.append(user["user_id"])
    if status_code:
        conditions.append("status_code = %s")
        params.append(status_code)
    if search and search.strip():
        q = search.strip()
        like = f"%{q}%"
        clean_id = q.lstrip("#")
        conditions.append(
            """(
                customer_name ILIKE %s
                OR customer_email ILIKE %s
                OR CAST(order_id AS TEXT) = %s
                OR EXISTS (
                    SELECT 1
                    FROM order_items oi
                    JOIN product_variants pv ON pv.variant_id = oi.variant_id
                    JOIN products p ON p.product_id = pv.product_id
                    JOIN categories c ON c.category_id = p.category_id
                    JOIN brands b ON b.brand_id = p.brand_id
                    WHERE oi.order_id = v_order_details.order_id
                      AND (
                          p.name ILIKE %s
                          OR p.description ILIKE %s
                          OR c.name ILIKE %s
                          OR b.name ILIKE %s
                          OR pv.sku ILIKE %s
                          OR pv.color ILIKE %s
                      )
                )
            )"""
        )
        params.extend([like, like, clean_id, like, like, like, like, like, like])

    sql = f"SELECT * FROM v_order_details WHERE {' AND '.join(conditions)} ORDER BY created_at DESC"
    with get_db() as conn, conn.cursor() as cur:
        cur.execute(sql, params)
        orders_list = cur.fetchall()
        if not orders_list:
            return []

        order_ids = [o["order_id"] for o in orders_list]
        cur.execute(
            """
            SELECT
                oi.order_id,
                oi.order_item_id,
                oi.variant_id,
                oi.quantity,
                oi.unit_price,
                pv.sku,
                pv.size_eu,
                pv.color,
                p.product_id,
                p.name AS product_name,
                p.image_url,
                b.name AS brand_name,
                c.name AS category_name
            FROM order_items oi
            JOIN product_variants pv ON pv.variant_id = oi.variant_id
            JOIN products p ON p.product_id = pv.product_id
            JOIN brands b ON b.brand_id = p.brand_id
            JOIN categories c ON c.category_id = p.category_id
            WHERE oi.order_id = ANY(%s)
            ORDER BY oi.order_item_id ASC
            """,
            (order_ids,),
        )
        items_by_order = {}
        for item in cur.fetchall():
            items_by_order.setdefault(item["order_id"], []).append(item)

        for o in orders_list:
            o["items"] = items_by_order.get(o["order_id"], [])
        return orders_list

@router.get("/orders/{order_id}")
def get_order_detail(order_id: int, user: dict = Depends(get_current_user)):
    with get_db() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT vod.*,
                   pgp_sym_decrypt(o.delivery_address_encrypted, %s) AS delivery_address,
                   CASE WHEN u.phone_encrypted IS NOT NULL
                        THEN pgp_sym_decrypt(u.phone_encrypted, %s) ELSE NULL END AS customer_phone
            FROM v_order_details vod
            JOIN orders o ON o.order_id = vod.order_id
            JOIN users u ON u.user_id = o.user_id
            WHERE vod.order_id = %s
            """,
            (settings.DATA_ENCRYPTION_KEY, settings.DATA_ENCRYPTION_KEY, order_id),
        )
        order = cur.fetchone()
        if not order:
            raise HTTPException(status_code=404, detail="Заказ не найден")

        if user["role_name"] == "customer" and order["user_id"] != user["user_id"]:
            raise HTTPException(status_code=403, detail="Нет доступа к чужому заказу")

        cur.execute(
            """
            SELECT
                oi.order_item_id, oi.variant_id, oi.quantity, oi.unit_price,
                pv.sku, pv.size_eu, pv.color,
                p.product_id, p.name AS product_name, p.image_url,
                b.name AS brand_name, c.name AS category_name,
                COALESCE((SELECT SUM(r.quantity) FROM returns r WHERE r.order_item_id = oi.order_item_id), 0) AS returned_qty
            FROM order_items oi
            JOIN product_variants pv ON pv.variant_id = oi.variant_id
            JOIN products p ON p.product_id = pv.product_id
            JOIN brands b ON b.brand_id = p.brand_id
            JOIN categories c ON c.category_id = p.category_id
            WHERE oi.order_id = %s
            ORDER BY oi.order_item_id ASC
            """,
            (order_id,),
        )
        items = cur.fetchall()

    return {**order, "items": items}

@router.post("/orders/{order_id}/cancel")
def cancel_order(
    order_id: int,
    request: Request,
    bg: BackgroundTasks,
    user: dict = Depends(get_current_user),
):
    with get_db(actor_id=user["user_id"]) as conn, conn.cursor() as cur:
        cur.execute("SELECT user_id FROM orders WHERE order_id = %s", (order_id,))
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Заказ не найден")
        if user["role_name"] == "customer" and row["user_id"] != user["user_id"]:
            raise HTTPException(status_code=403, detail="Нельзя отменить чужой заказ")

        cur.execute("CALL sp_cancel_order(%s, %s)", (order_id, user["user_id"]))

    bg.add_task(send_audit_log, "ORDER_CANCELLED", user["user_id"], "orders", order_id, None, request)
    return {"message": f"Заказ #{order_id} отменен, остатки возвращены на склад"}

@router.patch("/orders/{order_id}/status")
def update_order_status(
    order_id: int,
    data: OrderStatusUpdate,
    request: Request,
    bg: BackgroundTasks,
    user: dict = Depends(require_roles("manager", "admin")),
):
    with get_db(actor_id=user["user_id"]) as conn, conn.cursor() as cur:
        if data.status_code == "cancelled":
            cur.execute("CALL sp_cancel_order(%s, %s)", (order_id, user["user_id"]))
        else:
            cur.execute("SELECT status_id FROM order_statuses WHERE status_code = %s", (data.status_code,))
            st = cur.fetchone()
            cur.execute(
                """
                UPDATE orders
                SET status_id = %s,
                    manager_id = %s,
                    is_paid = COALESCE(%s, is_paid)
                WHERE order_id = %s
                RETURNING order_id
                """,
                (st["status_id"], user["user_id"], data.is_paid, order_id),
            )
            if not cur.fetchone():
                raise HTTPException(status_code=404, detail="Заказ не найден")

        cur.execute("SELECT * FROM v_order_details WHERE order_id = %s", (order_id,))
        updated = cur.fetchone()

    bg.add_task(
        send_audit_log, "ORDER_STATUS_CHANGED", user["user_id"], "orders",
        order_id, {"status_code": data.status_code}, request,
    )
    return updated

@router.get("/returns")
def list_returns(_user: dict = Depends(require_roles("manager", "admin"))):
    with get_db() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT r.*, oi.order_id, pv.sku, pv.size_eu, p.name AS product_name,
                   CONCAT_WS(' ', m.first_name, m.last_name) AS manager_name
            FROM returns r
            JOIN order_items oi ON oi.order_item_id = r.order_item_id
            JOIN product_variants pv ON pv.variant_id = oi.variant_id
            JOIN products p ON p.product_id = pv.product_id
            LEFT JOIN users m ON m.user_id = r.processed_by
            ORDER BY r.created_at DESC
            """
        )
        return cur.fetchall()

@router.post("/returns", status_code=201)
def process_return(
    data: ReturnCreate,
    request: Request,
    bg: BackgroundTasks,
    user: dict = Depends(require_roles("manager", "admin")),
):
    with get_db(actor_id=user["user_id"]) as conn, conn.cursor() as cur:
        cur.execute(
            "CALL sp_process_return(%s, %s, %s, %s, %s, %s)",
            (data.order_item_id, user["user_id"], data.quantity, data.reason, data.restock, None),
        )
        return_id = cur.fetchone()["p_return_id"]
        cur.execute("SELECT * FROM returns WHERE return_id = %s", (return_id,))
        row = cur.fetchone()

    bg.add_task(
        send_audit_log, "RETURN_PROCESSED", user["user_id"], "returns",
        return_id, {"restock": data.restock, "quantity": data.quantity}, request,
    )
    return row