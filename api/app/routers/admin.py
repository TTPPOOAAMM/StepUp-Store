from typing import Optional

import httpx
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request
from fastapi.responses import StreamingResponse

from app.core.config import settings
from app.core.db import get_db
from app.core.security import require_roles, send_audit_log
from app.schemas import BlockUserRequest, RoleAssignRequest, SettingUpdateRequest

router = APIRouter(prefix="/api/admin", tags=["Администрирование"])


@router.get("/users")
def list_users(
    search: Optional[str] = None,
    role_name: Optional[str] = None,
    _admin: dict = Depends(require_roles("admin")),
):
    conditions = ["1=1"]
    params = []
    if search:
        conditions.append("(u.email ILIKE %s OR u.first_name ILIKE %s OR u.last_name ILIKE %s)")
        like = f"%{search.strip()}%"
        params.extend([like, like, like])
    if role_name:
        conditions.append("r.role_name = %s")
        params.append(role_name)

    sql = f"""
        SELECT u.user_id, u.email, u.first_name, u.last_name, u.middle_name,
               u.is_blocked, u.created_at, r.role_name
        FROM users u
        JOIN roles r ON r.role_id = u.role_id
        WHERE {' AND '.join(conditions)}
        ORDER BY u.user_id ASC
    """
    with get_db() as conn, conn.cursor() as cur:
        cur.execute(sql, params)
        return cur.fetchall()

@router.patch("/users/{target_user_id}/role")
def assign_role(
    target_user_id: int,
    data: RoleAssignRequest,
    request: Request,
    bg: BackgroundTasks,
    admin: dict = Depends(require_roles("admin")),
):
    if target_user_id == admin["user_id"]:
        raise HTTPException(status_code=400, detail="Нельзя изменить роль собственной учетной записи")
    with get_db(actor_id=admin["user_id"]) as conn, conn.cursor() as cur:
        cur.execute("SELECT role_id FROM roles WHERE role_name = %s", (data.role_name,))
        role_id = cur.fetchone()["role_id"]
        cur.execute(
            "UPDATE users SET role_id = %s WHERE user_id = %s RETURNING user_id",
            (role_id, target_user_id),
        )
        if not cur.fetchone():
            raise HTTPException(status_code=404, detail="Пользователь не найден")

    bg.add_task(
        send_audit_log, "ROLE_CHANGED", admin["user_id"], "users",
        target_user_id, {"new_role": data.role_name}, request,
    )
    return {"message": f"Пользователю назначена роль {data.role_name}"}

@router.patch("/users/{target_user_id}/block")
def toggle_block_user(
    target_user_id: int,
    data: BlockUserRequest,
    request: Request,
    bg: BackgroundTasks,
    admin: dict = Depends(require_roles("admin")),
):
    if target_user_id == admin["user_id"]:
        raise HTTPException(status_code=400, detail="Нельзя заблокировать самого себя")
    with get_db(actor_id=admin["user_id"]) as conn, conn.cursor() as cur:
        cur.execute(
            "UPDATE users SET is_blocked = %s WHERE user_id = %s RETURNING user_id",
            (data.is_blocked, target_user_id),
        )
        if not cur.fetchone():
            raise HTTPException(status_code=404, detail="Пользователь не найден")

    action = "USER_BLOCKED" if data.is_blocked else "USER_UNBLOCKED"
    bg.add_task(send_audit_log, action, admin["user_id"], "users", target_user_id, None, request)
    return {"message": "Статус блокировки обновлен"}

@router.get("/logs")
def list_system_logs(
    action_type: Optional[str] = None,
    limit: int = Query(100, ge=1, le=500),
    _admin: dict = Depends(require_roles("admin")),
):
    conditions = ["1=1"]
    params = []
    if action_type:
        conditions.append("l.action_type ILIKE %s")
        params.append(f"%{action_type}%")
    params.append(limit)

    sql = f"""
        SELECT l.log_id, l.user_id, u.email AS user_email, l.action_type,
               l.entity_name, l.entity_id, l.details, l.ip_address::text, l.created_at
        FROM system_logs l
        LEFT JOIN users u ON u.user_id = l.user_id
        WHERE {' AND '.join(conditions)}
        ORDER BY l.created_at DESC
        LIMIT %s
    """
    with get_db() as conn, conn.cursor() as cur:
        cur.execute(sql, params)
        return cur.fetchall()

@router.get("/settings")
def list_settings(_admin: dict = Depends(require_roles("admin"))):
    with get_db() as conn, conn.cursor() as cur:
        cur.execute("SELECT * FROM system_settings ORDER BY setting_key")
        return cur.fetchall()

@router.put("/settings/{setting_key}")
def update_setting(
    setting_key: str,
    data: SettingUpdateRequest,
    request: Request,
    bg: BackgroundTasks,
    admin: dict = Depends(require_roles("admin")),
):
    with get_db(actor_id=admin["user_id"]) as conn, conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO system_settings (setting_key, setting_value, description, updated_by, updated_at)
            VALUES (%s, %s, %s, %s, NOW())
            ON CONFLICT (setting_key)
            DO UPDATE SET setting_value = EXCLUDED.setting_value,
                          description = COALESCE(EXCLUDED.description, system_settings.description),
                          updated_by = EXCLUDED.updated_by,
                          updated_at = NOW()
            RETURNING *
            """,
            (setting_key, data.setting_value, data.description, admin["user_id"]),
        )
        row = cur.fetchone()
    bg.add_task(
        send_audit_log, "SETTING_UPDATED", admin["user_id"], "system_settings",
        None, {"key": setting_key, "value": data.setting_value}, request,
    )
    return row

@router.get("/backups")
def list_backups(_admin: dict = Depends(require_roles("admin"))):
    with get_db() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT b.*, u.email AS initiator_email
            FROM backup_logs b
            LEFT JOIN users u ON u.user_id = b.created_by
            ORDER BY b.created_at DESC
            LIMIT 50
            """
        )
        return cur.fetchall()


@router.post("/backups/run")
def run_backup(admin: dict = Depends(require_roles("admin"))):
    try:
        resp = httpx.post(
            f"{settings.MONITOR_URL}/backups/run",
            json={"created_by": admin["user_id"]},
            timeout=60.0,
        )
        resp.raise_for_status()
        return resp.json()
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Сервис резервного копирования недоступен: {exc}")


@router.get("/backups/{file_name}/download")
def download_backup_file(file_name: str, _admin: dict = Depends(require_roles("admin"))):
    resp = httpx.get(f"{settings.MONITOR_URL}/backups/{file_name}", timeout=60.0)
    if resp.status_code != 200:
        raise HTTPException(status_code=404, detail="Файл резервной копии не найден")
    return StreamingResponse(
        iter([resp.content]),
        media_type="application/sql",
        headers={"Content-Disposition": f'attachment; filename="{file_name}"'},
    )