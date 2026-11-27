import csv
import io
import os
import subprocess
import tempfile
from datetime import date
from decimal import Decimal
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, Request, UploadFile
from fastapi.responses import StreamingResponse

from app.core.config import settings
from app.core.db import get_db
from app.core.security import require_roles, send_audit_log

router = APIRouter(prefix="/api", tags=["Аналитика, экспорт и импорт"])

@router.get("/analytics/dashboard")
def get_analytics_dashboard(
    date_from: Optional[date] = None,
    date_to: Optional[date] = None,
    _user: dict = Depends(require_roles("manager", "admin")),
):
    conditions = ["1=1"]
    params = []
    if date_from:
        conditions.append("sale_date >= %s")
        params.append(date_from)
    if date_to:
        conditions.append("sale_date <= %s")
        params.append(date_to)
    where_sql = " AND ".join(conditions)

    with get_db() as conn, conn.cursor() as cur:
        cur.execute(
            f"""
            SELECT
                COALESCE(SUM(orders_count), 0) AS total_orders,
                COALESCE(SUM(pairs_sold), 0) AS total_pairs_sold,
                COALESCE(SUM(pairs_returned), 0) AS total_pairs_returned,
                COALESCE(SUM(gross_revenue), 0) AS gross_revenue,
                COALESCE(SUM(refund_total), 0) AS refund_total,
                COALESCE(SUM(net_revenue), 0) AS net_revenue
            FROM v_sales_statistics
            WHERE {where_sql}
            """,
            params,
        )
        kpi = cur.fetchone()

        cur.execute(
            f"""
            SELECT sale_date::text AS label,
                   SUM(net_revenue) AS net_revenue,
                   SUM(pairs_sold) AS pairs_sold
            FROM v_sales_statistics
            WHERE {where_sql}
            GROUP BY sale_date
            ORDER BY sale_date ASC
            """,
            params,
        )
        by_date = cur.fetchall()

        cur.execute(
            f"""
            SELECT category_name AS name,
                   SUM(net_revenue) AS revenue,
                   SUM(pairs_sold) AS pairs_sold
            FROM v_sales_statistics
            WHERE {where_sql}
            GROUP BY category_name
            ORDER BY revenue DESC
            """,
            params,
        )
        by_category = cur.fetchall()

        cur.execute(
            f"""
            SELECT brand_name AS name,
                   SUM(net_revenue) AS revenue,
                   SUM(pairs_sold) AS pairs_sold
            FROM v_sales_statistics
            WHERE {where_sql}
            GROUP BY brand_name
            ORDER BY revenue DESC
            """,
            params,
        )
        by_brand = cur.fetchall()

        cur.execute(
            f"""
            SELECT product_name AS name,
                   SUM(pairs_sold) AS pairs_sold,
                   SUM(net_revenue) AS revenue
            FROM v_sales_statistics
            WHERE {where_sql}
            GROUP BY product_name
            ORDER BY revenue DESC
            LIMIT 7
            """,
            params,
        )
        top_products = cur.fetchall()

        cur.execute(
            f"""
            SELECT p.product_id,
                   p.name AS name,
                   b.name AS brand_name,
                   c.name AS category_name,
                   COALESCE(s.pairs_sold, 0) AS pairs_sold,
                   COALESCE(s.revenue, 0) AS revenue,
                   COALESCE(st.total_stock, 0) AS total_stock
            FROM products p
            JOIN brands b ON b.brand_id = p.brand_id
            JOIN categories c ON c.category_id = p.category_id
            LEFT JOIN (
                SELECT product_id,
                       SUM(pairs_sold) AS pairs_sold,
                       SUM(net_revenue) AS revenue
                FROM v_sales_statistics
                WHERE {where_sql}
                GROUP BY product_id
            ) s ON s.product_id = p.product_id
            LEFT JOIN (
                SELECT product_id, SUM(stock_quantity) AS total_stock
                FROM product_variants
                GROUP BY product_id
            ) st ON st.product_id = p.product_id
            WHERE p.is_active = TRUE
            ORDER BY COALESCE(s.pairs_sold, 0) ASC, COALESCE(s.revenue, 0) ASC, total_stock DESC, p.name ASC
            LIMIT 7
            """,
            params,
        )
        least_selling_products = cur.fetchall()

        cur.execute(
            """
            SELECT status_name AS name, COUNT(*) AS count
            FROM v_order_details
            GROUP BY status_name
            ORDER BY count DESC
            """
        )
        by_status = cur.fetchall()

    avg_check = (
        round(float(kpi["net_revenue"]) / int(kpi["total_orders"]), 2)
        if kpi["total_orders"]
        else 0.0
    )

    return {
        "kpi": {**kpi, "avg_check": avg_check},
        "by_date": by_date,
        "by_category": by_category,
        "by_brand": by_brand,
        "top_products": top_products,
        "least_selling_products": least_selling_products,
        "by_status": by_status,
    }

@router.get("/io/export/catalog-csv")
def export_catalog_csv(
    request: Request,
    bg: BackgroundTasks,
    user: dict = Depends(require_roles("manager", "admin")),
):
    with get_db() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT p.product_id, p.name, c.name AS category, b.name AS brand,
                   p.base_price, p.gender, p.season, p.material,
                   pv.sku, pv.size_eu, pv.color, pv.stock_quantity
            FROM products p
            JOIN categories c ON c.category_id = p.category_id
            JOIN brands b ON b.brand_id = p.brand_id
            LEFT JOIN product_variants pv ON pv.product_id = p.product_id
            WHERE p.is_active = TRUE
            ORDER BY p.product_id, pv.size_eu
            """
        )
        rows = cur.fetchall()

    buf = io.StringIO()
    writer = csv.writer(buf, delimiter=";")
    writer.writerow([
        "product_id", "name", "category", "brand", "base_price",
        "gender", "season", "material", "sku", "size_eu", "color", "stock_quantity",
    ])
    for r in rows:
        writer.writerow([
            r["product_id"], r["name"], r["category"], r["brand"], r["base_price"],
            r["gender"], r["season"], r["material"], r["sku"], r["size_eu"], r["color"], r["stock_quantity"],
        ])

    bg.add_task(send_audit_log, "EXPORT_CATALOG_CSV", user["user_id"], "products", None, {"rows": len(rows)}, request)
    content = "\ufeff" + buf.getvalue()  # UTF-8 BOM для корректного открытия в Excel
    return StreamingResponse(
        iter([content.encode("utf-8")]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="catalog_export.csv"'},
    )


@router.get("/io/export/sales-csv")
def export_sales_csv(
    request: Request,
    bg: BackgroundTasks,
    user: dict = Depends(require_roles("manager", "admin")),
):
    with get_db() as conn, conn.cursor() as cur:
        cur.execute("SELECT * FROM v_sales_statistics ORDER BY sale_date DESC")
        rows = cur.fetchall()

    buf = io.StringIO()
    writer = csv.writer(buf, delimiter=";")
    writer.writerow([
        "sale_date", "category", "brand", "product", "status",
        "orders_count", "pairs_sold", "gross_revenue", "pairs_returned", "refund_total", "net_revenue",
    ])
    for r in rows:
        writer.writerow([
            r["sale_date"], r["category_name"], r["brand_name"], r["product_name"],
            r["status_code"], r["orders_count"], r["pairs_sold"], r["gross_revenue"],
            r["pairs_returned"], r["refund_total"], r["net_revenue"],
        ])

    bg.add_task(send_audit_log, "EXPORT_SALES_CSV", user["user_id"], "orders", None, {"rows": len(rows)}, request)
    content = "\ufeff" + buf.getvalue()
    return StreamingResponse(
        iter([content.encode("utf-8")]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="sales_report.csv"'},
    )


@router.post("/io/import/catalog-csv")
async def import_catalog_csv(
    request: Request,
    bg: BackgroundTasks,
    file: UploadFile = File(...),
    user: dict = Depends(require_roles("manager", "admin")),
):
    raw = await file.read()
    text = raw.decode("utf-8-sig")
    delimiter = ";" if ";" in text.splitlines()[0] else ","
    reader = csv.DictReader(io.StringIO(text), delimiter=delimiter)

    required_cols = {"name", "category", "brand", "base_price", "gender", "season", "material", "sku", "size_eu", "color", "stock_quantity"}
    if not reader.fieldnames or not required_cols.issubset(set(reader.fieldnames)):
        raise HTTPException(
            status_code=400,
            detail=f"В CSV отсутствуют обязательные колонки: {', '.join(sorted(required_cols))}",
        )

    imported_variants = 0
    with get_db(actor_id=user["user_id"]) as conn, conn.cursor() as cur:
        for line_num, row in enumerate(reader, start=2):
            try:
                cur.execute(
                    "INSERT INTO categories (name) VALUES (%s) ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING category_id",
                    (row["category"].strip(),),
                )
                cat_id = cur.fetchone()["category_id"]

                cur.execute(
                    "INSERT INTO brands (name) VALUES (%s) ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING brand_id",
                    (row["brand"].strip(),),
                )
                brand_id = cur.fetchone()["brand_id"]

                cur.execute(
                    "SELECT product_id FROM products WHERE name = %s AND brand_id = %s",
                    (row["name"].strip(), brand_id),
                )
                existing_prod = cur.fetchone()
                if existing_prod:
                    prod_id = existing_prod["product_id"]
                    cur.execute(
                        "UPDATE products SET base_price = %s, is_active = TRUE WHERE product_id = %s",
                        (Decimal(row["base_price"]), prod_id),
                    )
                else:
                    cur.execute(
                        """
                        INSERT INTO products (category_id, brand_id, name, base_price, gender, season, material)
                        VALUES (%s, %s, %s, %s, %s, %s, %s)
                        RETURNING product_id
                        """,
                        (
                            cat_id, brand_id, row["name"].strip(), Decimal(row["base_price"]),
                            row["gender"].strip(), row["season"].strip(), row["material"].strip(),
                        ),
                    )
                    prod_id = cur.fetchone()["product_id"]

                cur.execute(
                    """
                    INSERT INTO product_variants (product_id, sku, size_eu, color, stock_quantity)
                    VALUES (%s, %s, %s, %s, %s)
                    ON CONFLICT (sku)
                    DO UPDATE SET stock_quantity = EXCLUDED.stock_quantity, updated_at = NOW()
                    """,
                    (
                        prod_id, row["sku"].strip(), Decimal(row["size_eu"]),
                        row["color"].strip(), int(row["stock_quantity"]),
                    ),
                )
                imported_variants += 1
            except Exception as exc:
                raise HTTPException(
                    status_code=400,
                    detail=f"Ошибка в строке {line_num}: {exc}. Импорт полностью отменен (ROLLBACK).",
                )

    bg.add_task(send_audit_log, "IMPORT_CATALOG_CSV", user["user_id"], "products", None, {"rows": imported_variants}, request)
    return {"message": f"Успешно импортировано/обновлено позиций: {imported_variants}"}

@router.get("/io/export/sql")
def export_sql_dump(
    request: Request,
    bg: BackgroundTasks,
    admin: dict = Depends(require_roles("admin")),
):
    env = os.environ.copy()
    env["PGPASSWORD"] = settings.DB_PASSWORD
    cmd = [
        "pg_dump",
        "-h", settings.DB_HOST,
        "-p", str(settings.DB_PORT),
        "-U", settings.DB_USER,
        "-d", settings.DB_NAME,
        "--clean",
        "--if-exists",
        "--no-owner",
        "--no-privileges",
    ]
    res = subprocess.run(cmd, env=env, capture_output=True)
    if res.returncode != 0:
        raise HTTPException(status_code=500, detail=f"Ошибка pg_dump: {res.stderr.decode('utf-8', 'ignore')}")

    bg.add_task(send_audit_log, "EXPORT_SQL_DUMP", admin["user_id"], "database", None, None, request)
    return StreamingResponse(
        iter([res.stdout]),
        media_type="application/sql",
        headers={"Content-Disposition": 'attachment; filename="shoe_store_dump.sql"'},
    )

@router.post("/io/import/sql")
async def import_sql_dump(
    request: Request,
    bg: BackgroundTasks,
    file: UploadFile = File(...),
    admin: dict = Depends(require_roles("admin")),
):
    if not file.filename or not file.filename.lower().endswith(".sql"):
        raise HTTPException(status_code=400, detail="Допускаются только файлы с расширением .sql")

    content = await file.read()
    with tempfile.NamedTemporaryFile(suffix=".sql", delete=False) as tmp:
        tmp.write(content)
        tmp_path = tmp.name

    env = os.environ.copy()
    env["PGPASSWORD"] = settings.DB_PASSWORD
    cmd = [
        "psql",
        "-h", settings.DB_HOST,
        "-p", str(settings.DB_PORT),
        "-U", settings.DB_USER,
        "-d", settings.DB_NAME,
        "-v", "ON_ERROR_STOP=1",
        "--single-transaction",
        "-f", tmp_path,
    ]
    try:
        res = subprocess.run(cmd, env=env, capture_output=True, text=True)
        if res.returncode != 0:
            raise HTTPException(status_code=400, detail=f"Ошибка выполнения SQL (откат транзакции): {res.stderr}")
    finally:
        os.unlink(tmp_path)

    bg.add_task(send_audit_log, "IMPORT_SQL_DUMP", admin["user_id"], "database", None, {"file": file.filename}, request)
    return {"message": f"SQL-файл '{file.filename}' успешно импортирован"}