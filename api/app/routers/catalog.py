from decimal import Decimal
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request

from app.core.db import get_db
from app.core.security import get_current_user, require_roles, send_audit_log
from app.schemas import (
    BrandCreate,
    CategoryCreate,
    DiscountCreate,
    ProductCreate,
    ProductUpdate,
    ReviewCreate,
    VariantCreate,
    VariantStockUpdate,
)

router = APIRouter(prefix="/api/catalog", tags=["Каталог, склад и акции"])

SORT_MAPPING = {
    "price_asc": "effective_price ASC",
    "price_desc": "effective_price DESC",
    "rating_desc": "avg_rating DESC, reviews_count DESC",
    "newest": "created_at DESC",
    "name_asc": "name ASC",
}


@router.get("/filters")
def get_filter_options():
    with get_db() as conn, conn.cursor() as cur:
        cur.execute("SELECT category_id, name, description FROM categories ORDER BY name")
        categories = cur.fetchall()
        cur.execute("SELECT brand_id, name, country FROM brands ORDER BY name")
        brands = cur.fetchall()
        cur.execute("SELECT DISTINCT size_eu FROM product_variants ORDER BY size_eu")
        sizes = [float(r["size_eu"]) for r in cur.fetchall()]
    return {"categories": categories, "brands": brands, "sizes": sizes}


@router.get("/products")
def list_products(
    search: Optional[str] = None,
    category_id: Optional[int] = None,
    brand_id: Optional[int] = None,
    gender: Optional[str] = None,
    season: Optional[str] = None,
    size_eu: Optional[Decimal] = None,
    min_price: Optional[Decimal] = None,
    max_price: Optional[Decimal] = None,
    only_in_stock: bool = False,
    sort_by: str = Query("newest", pattern="^(price_asc|price_desc|rating_desc|newest|name_asc)$"),
):
    conditions = ["1=1"]
    params = []

    if search:
        conditions.append("(name ILIKE %s OR brand_name ILIKE %s OR description ILIKE %s OR material ILIKE %s)")
        like = f"%{search.strip()}%"
        params.extend([like, like, like, like])
    if category_id is not None:
        conditions.append("category_id = %s")
        params.append(category_id)
    if brand_id is not None:
        conditions.append("brand_id = %s")
        params.append(brand_id)
    if gender:
        conditions.append("gender = %s")
        params.append(gender)
    if season:
        conditions.append("season = %s")
        params.append(season)
    if size_eu is not None:
        conditions.append("%s = ANY(available_sizes)")
        params.append(size_eu)
    if min_price is not None:
        conditions.append("effective_price >= %s")
        params.append(min_price)
    if max_price is not None:
        conditions.append("effective_price <= %s")
        params.append(max_price)
    if only_in_stock:
        conditions.append("total_stock > 0")

    order_clause = SORT_MAPPING[sort_by]
    sql = f"SELECT * FROM v_catalog_active WHERE {' AND '.join(conditions)} ORDER BY {order_clause}"

    with get_db() as conn, conn.cursor() as cur:
        cur.execute(sql, params)
        return cur.fetchall()


@router.get("/products/{product_id}")
def get_product_detail(product_id: int):
    with get_db() as conn, conn.cursor() as cur:
        cur.execute("SELECT * FROM v_catalog_active WHERE product_id = %s", (product_id,))
        product = cur.fetchone()
        if not product:
            raise HTTPException(status_code=404, detail="Товар не найден")

        cur.execute(
            """
            SELECT variant_id, sku, size_eu, color, stock_quantity, updated_at
            FROM product_variants
            WHERE product_id = %s
            ORDER BY size_eu, color
            """,
            (product_id,),
        )
        variants = cur.fetchall()

        cur.execute(
            """
            SELECT r.review_id, r.rating, r.comment, r.created_at,
                   CONCAT_WS(' ', u.first_name, u.last_name) AS author_name
            FROM reviews r
            JOIN users u ON u.user_id = r.user_id
            WHERE r.product_id = %s
            ORDER BY r.created_at DESC
            """,
            (product_id,),
        )
        reviews = cur.fetchall()

        cur.execute(
            """
            SELECT discount_id, discount_percent, start_date, end_date
            FROM discounts
            WHERE product_id = %s AND end_date >= NOW()
            ORDER BY start_date DESC
            """,
            (product_id,),
        )
        discounts = cur.fetchall()

    return {**product, "variants": variants, "reviews": reviews, "discounts": discounts}


@router.post("/categories", status_code=201)
def create_category(
    data: CategoryCreate,
    user: dict = Depends(require_roles("manager", "admin")),
):
    with get_db(actor_id=user["user_id"]) as conn, conn.cursor() as cur:
        cur.execute(
            "INSERT INTO categories (name, description) VALUES (%s, %s) RETURNING *",
            (data.name, data.description),
        )
        return cur.fetchone()


@router.post("/brands", status_code=201)
def create_brand(
    data: BrandCreate,
    user: dict = Depends(require_roles("manager", "admin")),
):
    with get_db(actor_id=user["user_id"]) as conn, conn.cursor() as cur:
        cur.execute(
            "INSERT INTO brands (name, country) VALUES (%s, %s) RETURNING *",
            (data.name, data.country),
        )
        return cur.fetchone()


@router.post("/products", status_code=201)
def create_product(
    data: ProductCreate,
    request: Request,
    bg: BackgroundTasks,
    user: dict = Depends(require_roles("manager", "admin")),
):
    with get_db(actor_id=user["user_id"]) as conn, conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO products (category_id, brand_id, name, description, base_price, gender, season, material, image_url)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
            RETURNING *
            """,
            (
                data.category_id, data.brand_id, data.name, data.description,
                data.base_price, data.gender, data.season, data.material, data.image_url,
            ),
        )
        row = cur.fetchone()
    bg.add_task(send_audit_log, "PRODUCT_CREATED", user["user_id"], "products", row["product_id"], {"name": data.name}, request)
    return row


@router.put("/products/{product_id}")
def update_product(
    product_id: int,
    data: ProductUpdate,
    request: Request,
    bg: BackgroundTasks,
    user: dict = Depends(require_roles("manager", "admin")),
):
    with get_db(actor_id=user["user_id"]) as conn, conn.cursor() as cur:
        cur.execute(
            """
            UPDATE products
            SET category_id = %s, brand_id = %s, name = %s, description = %s,
                base_price = %s, gender = %s, season = %s, material = %s,
                image_url = %s, is_active = %s
            WHERE product_id = %s
            RETURNING *
            """,
            (
                data.category_id, data.brand_id, data.name, data.description,
                data.base_price, data.gender, data.season, data.material,
                data.image_url, data.is_active, product_id,
            ),
        )
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Товар не найден")
    bg.add_task(send_audit_log, "PRODUCT_UPDATED", user["user_id"], "products", product_id, {"name": data.name}, request)
    return row


@router.delete("/products/{product_id}")
def delete_product(
    product_id: int,
    request: Request,
    bg: BackgroundTasks,
    user: dict = Depends(require_roles("manager", "admin")),
):
    with get_db(actor_id=user["user_id"]) as conn, conn.cursor() as cur:
        cur.execute(
            "UPDATE products SET is_active = FALSE WHERE product_id = %s RETURNING product_id",
            (product_id,),
        )
        if not cur.fetchone():
            raise HTTPException(status_code=404, detail="Товар не найден")
    bg.add_task(send_audit_log, "PRODUCT_DELETED", user["user_id"], "products", product_id, None, request)
    return {"message": "Товар удален из активного каталога"}


@router.post("/products/{product_id}/variants", status_code=201)
def add_variant(
    product_id: int,
    data: VariantCreate,
    user: dict = Depends(require_roles("manager", "admin")),
):
    with get_db(actor_id=user["user_id"]) as conn, conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO product_variants (product_id, sku, size_eu, color, stock_quantity)
            VALUES (%s, %s, %s, %s, %s)
            RETURNING *
            """,
            (product_id, data.sku, data.size_eu, data.color, data.stock_quantity),
        )
        return cur.fetchone()


@router.patch("/variants/{variant_id}/stock")
def update_stock(
    variant_id: int,
    data: VariantStockUpdate,
    request: Request,
    bg: BackgroundTasks,
    user: dict = Depends(require_roles("manager", "admin")),
):
    with get_db(actor_id=user["user_id"]) as conn, conn.cursor() as cur:
        cur.execute(
            """
            UPDATE product_variants
            SET stock_quantity = %s
            WHERE variant_id = %s
            RETURNING *
            """,
            (data.stock_quantity, variant_id),
        )
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Вариант товара не найден")
    bg.add_task(
        send_audit_log, "STOCK_UPDATED", user["user_id"], "product_variants",
        variant_id, {"stock_quantity": data.stock_quantity}, request,
    )
    return row


@router.get("/low-stock")
def get_low_stock(_user: dict = Depends(require_roles("manager", "admin"))):
    with get_db() as conn, conn.cursor() as cur:
        cur.execute("SELECT * FROM v_low_stock_variants")
        return cur.fetchall()


@router.get("/discounts")
def list_discounts(_user: dict = Depends(require_roles("manager", "admin"))):
    with get_db() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT d.*, p.name AS product_name
            FROM discounts d
            JOIN products p ON p.product_id = d.product_id
            ORDER BY d.end_date DESC
            """
        )
        return cur.fetchall()


@router.post("/discounts", status_code=201)
def create_discount(
    data: DiscountCreate,
    request: Request,
    bg: BackgroundTasks,
    user: dict = Depends(require_roles("manager", "admin")),
):
    with get_db(actor_id=user["user_id"]) as conn, conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO discounts (product_id, discount_percent, start_date, end_date, created_by)
            VALUES (%s, %s, %s, %s, %s)
            RETURNING *
            """,
            (data.product_id, data.discount_percent, data.start_date, data.end_date, user["user_id"]),
        )
        row = cur.fetchone()
    bg.add_task(send_audit_log, "DISCOUNT_CREATED", user["user_id"], "discounts", row["discount_id"], None, request)
    return row


@router.delete("/discounts/{discount_id}")
def delete_discount(
    discount_id: int,
    user: dict = Depends(require_roles("manager", "admin")),
):
    with get_db(actor_id=user["user_id"]) as conn, conn.cursor() as cur:
        cur.execute("DELETE FROM discounts WHERE discount_id = %s RETURNING discount_id", (discount_id,))
        if not cur.fetchone():
            raise HTTPException(status_code=404, detail="Скидка не найдена")
    return {"message": "Скидка удалена"}


@router.post("/products/{product_id}/reviews", status_code=201)
def upsert_review(
    product_id: int,
    data: ReviewCreate,
    user: dict = Depends(get_current_user),
):
    with get_db(actor_id=user["user_id"]) as conn, conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO reviews (user_id, product_id, rating, comment)
            VALUES (%s, %s, %s, %s)
            ON CONFLICT (user_id, product_id)
            DO UPDATE SET rating = EXCLUDED.rating, comment = EXCLUDED.comment, created_at = NOW()
            RETURNING *
            """,
            (user["user_id"], product_id, data.rating, data.comment),
        )
        return cur.fetchone()