from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.db import pool
from app.core.errors import register_exception_handlers
from app.routers import admin, analytics_io, auth, catalog, orders


@asynccontextmanager
async def lifespan(_app: FastAPI):
    pool.open()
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