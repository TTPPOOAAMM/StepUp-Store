import json
import logging
import os
import subprocess
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import Any, Optional

import psycopg
from apscheduler.schedulers.background import BackgroundScheduler
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel

DB_HOST = os.getenv("POSTGRES_HOST", "db")
DB_PORT = os.getenv("POSTGRES_PORT", "5432")
DB_NAME = os.getenv("POSTGRES_DB", "shoe_store")
DB_USER = os.getenv("POSTGRES_USER", "shoe_admin")
DB_PASSWORD = os.getenv("POSTGRES_PASSWORD", "shoe_secure_pass_2026")
BACKUP_HOUR = int(os.getenv("BACKUP_CRON_HOUR", "3"))
BACKUP_MINUTE = int(os.getenv("BACKUP_CRON_MINUTE", "0"))

BACKUP_DIR = Path("/backups")
LOG_DIR = Path("/logs")
BACKUP_DIR.mkdir(parents=True, exist_ok=True)
LOG_DIR.mkdir(parents=True, exist_ok=True)

audit_logger = logging.getLogger("shoe_store_audit")
audit_logger.setLevel(logging.INFO)
handler = RotatingFileHandler(
    LOG_DIR / "app_audit.log", maxBytes=5 * 1024 * 1024, backupCount=5, encoding="utf-8"
)
handler.setFormatter(logging.Formatter("%(asctime)s | %(levelname)s | %(message)s"))
audit_logger.addHandler(handler)

scheduler = BackgroundScheduler(timezone="UTC")


def get_db_conn():
    return psycopg.connect(
        host=DB_HOST,
        port=DB_PORT,
        dbname=DB_NAME,
        user=DB_USER,
        password=DB_PASSWORD,
        autocommit=True,
    )


def cleanup_old_backups():
    retention_days = 30
    try:
        with get_db_conn() as conn, conn.cursor() as cur:
            cur.execute(
                "SELECT setting_value FROM system_settings WHERE setting_key = 'backup_retention_days'"
            )
            row = cur.fetchone()
            if row and row[0].isdigit():
                retention_days = int(row[0])
    except Exception as exc:
        audit_logger.warning("Не удалось прочитать срок хранения бэкапов: %s", exc)

    cutoff = datetime.now(timezone.utc) - timedelta(days=retention_days)
    for file_path in BACKUP_DIR.glob("backup_*.sql"):
        mtime = datetime.fromtimestamp(file_path.stat().st_mtime, tz=timezone.utc)
        if mtime < cutoff:
            file_path.unlink(missing_ok=True)
            audit_logger.info("Удалена устаревшая резервная копия: %s", file_path.name)


def run_backup_task(created_by: Optional[int] = None) -> dict:
    """Выполняет pg_dump в /backups и фиксирует результат в backup_logs."""
    timestamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    file_name = f"backup_{DB_NAME}_{timestamp}.sql"
    file_path = BACKUP_DIR / file_name
    backup_id = None

    with get_db_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO backup_logs (created_by, file_name, file_size_bytes, status)
            VALUES (%s, %s, 0, 'in_progress')
            RETURNING backup_id
            """,
            (created_by, file_name),
        )
        backup_id = cur.fetchone()[0]

    env = os.environ.copy()
    env["PGPASSWORD"] = DB_PASSWORD
    cmd = [
        "pg_dump",
        "-h", DB_HOST,
        "-p", DB_PORT,
        "-U", DB_USER,
        "-d", DB_NAME,
        "--clean",
        "--if-exists",
        "--no-owner",
        "--no-privileges",
        "-f", str(file_path),
    ]

    try:
        subprocess.run(cmd, env=env, check=True, capture_output=True, text=True)
        size_bytes = file_path.stat().st_size
        status = "success"
        audit_logger.info(
            "BACKUP_SUCCESS | file=%s | size=%d | user_id=%s",
            file_name, size_bytes, created_by,
        )
        cleanup_old_backups()
    except subprocess.CalledProcessError as exc:
        size_bytes = 0
        status = "failed"
        file_path.unlink(missing_ok=True)
        audit_logger.error("BACKUP_FAILED | stderr=%s", exc.stderr)

    with get_db_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            UPDATE backup_logs
            SET file_size_bytes = %s, status = %s
            WHERE backup_id = %s
            """,
            (size_bytes, status, backup_id),
        )
        cur.execute(
            """
            INSERT INTO system_logs (user_id, action_type, entity_name, entity_id, details)
            VALUES (%s, %s, 'backup_logs', %s, %s::jsonb)
            """,
            (
                created_by,
                "BACKUP_" + status.upper(),
                backup_id,
                json.dumps({"file_name": file_name, "size_bytes": size_bytes}),
            ),
        )

    if status == "failed":
        raise HTTPException(status_code=500, detail="Ошибка при создании резервной копии БД")

    return {
        "backup_id": backup_id,
        "file_name": file_name,
        "file_size_bytes": size_bytes,
        "status": status,
    }


def scheduled_backup_job():
    try:
        with get_db_conn() as conn, conn.cursor() as cur:
            cur.execute(
                "SELECT setting_value FROM system_settings WHERE setting_key = 'auto_backup_enabled'"
            )
            row = cur.fetchone()
            if row and row[0].lower() != "true":
                audit_logger.info("Автобэкап пропущен (отключен в system_settings)")
                return
        run_backup_task(created_by=None)
    except Exception as exc:
        audit_logger.error("Ошибка планового резервного копирования: %s", exc)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    scheduler.add_job(
        scheduled_backup_job,
        trigger="cron",
        hour=BACKUP_HOUR,
        minute=BACKUP_MINUTE,
        id="daily_pg_backup",
        replace_existing=True,
    )
    scheduler.start()
    audit_logger.info("Параллельный сервис monitor запущен (бэкап в %02d:%02d UTC)", BACKUP_HOUR, BACKUP_MINUTE)
    yield
    scheduler.shutdown()


app = FastAPI(title="Shoe Store Monitor (Backups & Audit)", lifespan=lifespan)


class LogEvent(BaseModel):
    user_id: Optional[int] = None
    action_type: str
    entity_name: Optional[str] = None
    entity_id: Optional[int] = None
    details: Optional[dict[str, Any]] = None
    ip_address: Optional[str] = None


class BackupRequest(BaseModel):
    created_by: Optional[int] = None


@app.get("/health")
def health():
    return {"status": "ok", "service": "monitor"}


@app.post("/logs", status_code=201)
def record_log(event: LogEvent):
    audit_logger.info(
        "USER=%s | ACTION=%s | ENTITY=%s(%s) | IP=%s | DETAILS=%s",
        event.user_id,
        event.action_type,
        event.entity_name,
        event.entity_id,
        event.ip_address,
        json.dumps(event.details or {}, ensure_ascii=False),
    )
    with get_db_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO system_logs (user_id, action_type, entity_name, entity_id, details, ip_address)
            VALUES (%s, %s, %s, %s, %s::jsonb, %s)
            RETURNING log_id
            """,
            (
                event.user_id,
                event.action_type,
                event.entity_name,
                event.entity_id,
                json.dumps(event.details) if event.details is not None else None,
                event.ip_address,
            ),
        )
        log_id = cur.fetchone()[0]
    return {"log_id": log_id}


@app.post("/backups/run")
def trigger_backup(req: BackupRequest):
    return run_backup_task(created_by=req.created_by)


@app.get("/backups/{file_name}")
def download_backup(file_name: str):
    safe_name = Path(file_name).name
    target = BACKUP_DIR / safe_name
    if not target.exists() or not target.is_file():
        raise HTTPException(status_code=404, detail="Файл резервной копии не найден")
    return FileResponse(path=target, filename=safe_name, media_type="application/sql")