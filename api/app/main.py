from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.db import get_db, pool
from app.core.errors import register_exception_handlers
from app.routers import admin, analytics_io, auth, catalog, orders


def ensure_schema_extensions():
    """Идемпотентное обновление схемы для уже существующих томов БД."""
    with get_db() as conn, conn.cursor() as cur:
        cur.execute(
            """
            ALTER TABLE delivery_methods
                ADD COLUMN IF NOT EXISTS estimated_days_min SMALLINT NOT NULL DEFAULT 1,
                ADD COLUMN IF NOT EXISTS estimated_days_max SMALLINT NOT NULL DEFAULT 3;
            """
        )
        cur.execute(
            """
            UPDATE delivery_methods
            SET estimated_days_min = 1, estimated_days_max = 2
            WHERE name = 'Курьерская доставка' AND estimated_days_min = 1 AND estimated_days_max = 3;
            """
        )
        cur.execute(
            """
            UPDATE delivery_methods
            SET estimated_days_min = 2, estimated_days_max = 4
            WHERE name = 'Пункт выдачи' AND estimated_days_min = 1 AND estimated_days_max = 3;
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS pickup_points (
                pickup_point_id   SERIAL PRIMARY KEY,
                code              VARCHAR(30) NOT NULL UNIQUE,
                city              VARCHAR(80) NOT NULL,
                address           VARCHAR(255) NOT NULL,
                work_hours        VARCHAR(100) NOT NULL DEFAULT 'Ежедневно 09:00–21:00',
                delivery_days_min SMALLINT NOT NULL DEFAULT 2 CHECK (delivery_days_min >= 0),
                delivery_days_max SMALLINT NOT NULL DEFAULT 4 CHECK (delivery_days_max >= delivery_days_min),
                is_active         BOOLEAN NOT NULL DEFAULT TRUE
            );
            """
        )
        cur.execute(
            """
            INSERT INTO pickup_points (code, city, address, work_hours, delivery_days_min, delivery_days_max) VALUES
                ('PVZ-04', 'Москва', 'ПВЗ №4, г. Москва, ул. Профсоюзная, д. 24 (м. Профсоюзная)', 'Ежедневно 09:00–21:00', 1, 2),
                ('PVZ-07', 'Москва', 'ПВЗ №7, г. Москва, ул. Тверская, д. 15 (м. Тверская)', 'Ежедневно 10:00–22:00', 1, 2),
                ('PVZ-11', 'Москва', 'ПВЗ №11, г. Москва, Ленинградский пр-т, д. 62 (м. Аэропорт)', 'Ежедневно 09:00–21:00', 1, 2),
                ('PVZ-12', 'Санкт-Петербург', 'ПВЗ №12, г. Санкт-Петербург, Невский пр-т, д. 88 (м. Маяковская)', 'Ежедневно 10:00–21:00', 2, 3),
                ('PVZ-18', 'Санкт-Петербург', 'ПВЗ №18, г. Санкт-Петербург, Московский пр-т, д. 137 (м. Электросила)', 'Ежедневно 09:00–21:00', 2, 3),
                ('PVZ-23', 'Казань', 'ПВЗ №23, г. Казань, ул. Баумана, д. 44', 'Пн–Сб 10:00–20:00', 3, 4),
                ('PVZ-29', 'Екатеринбург', 'ПВЗ №29, г. Екатеринбург, ул. Вайнера, д. 19', 'Ежедневно 10:00–21:00', 3, 5)
            ON CONFLICT (code) DO NOTHING;
            """
        )
        cur.execute(
            """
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
            """
        )


@asynccontextmanager
async def lifespan(_app: FastAPI):
    pool.open()
    ensure_schema_extensions()
    yield
    pool.close()


app = FastAPI(
    title="Shoe Store Management API",
    description="Веб-приложение управления заказами и продажами обуви (PostgreSQL + FastAPI)",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

register_exception_handlers(app)

app.include_router(auth.router)
app.include_router(catalog.router)
app.include_router(orders.router)
app.include_router(admin.router)
app.include_router(analytics_io.router)


@app.get("/health", tags=["Система"])
def health():
    return {"status": "ok", "service": "api"}