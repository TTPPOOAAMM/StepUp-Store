from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, status

from app.core.config import settings
from app.core.db import get_db
from app.core.security import (
    create_access_token,
    get_current_user,
    hash_password,
    send_audit_log,
    verify_password,
)
from app.schemas import (
    ChangeEmailRequest,
    ChangePasswordRequest,
    LoginRequest,
    ProfileUpdateRequest,
    RegisterRequest,
)

router = APIRouter(prefix="/api/auth", tags=["Авторизация и профиль"])


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(data: RegisterRequest, request: Request, bg: BackgroundTasks):
    pwd_hash = hash_password(data.password)
    with get_db() as conn, conn.cursor() as cur:
        cur.execute("SELECT role_id FROM roles WHERE role_name = 'customer'")
        role_id = cur.fetchone()["role_id"]

        cur.execute(
            """
            INSERT INTO users (
                role_id, email, password_hash, first_name, last_name, middle_name,
                phone_encrypted, default_address_encrypted
            )
            VALUES (
                %s, %s, %s, %s, %s, %s,
                CASE WHEN %s::text IS NOT NULL THEN pgp_sym_encrypt(%s::text, %s) ELSE NULL END,
                CASE WHEN %s::text IS NOT NULL THEN pgp_sym_encrypt(%s::text, %s) ELSE NULL END
            )
            RETURNING user_id, email, first_name, last_name
            """,
            (
                role_id,
                data.email.lower(),
                pwd_hash,
                data.first_name,
                data.last_name,
                data.middle_name,
                data.phone, data.phone, settings.DATA_ENCRYPTION_KEY,
                data.default_address, data.default_address, settings.DATA_ENCRYPTION_KEY,
            ),
        )
        new_user = cur.fetchone()

    token = create_access_token(new_user["user_id"], "customer", new_user["email"])
    bg.add_task(send_audit_log, "REGISTER", new_user["user_id"], "users", new_user["user_id"], None, request)
    return {"access_token": token, "token_type": "bearer", "user": {**new_user, "role_name": "customer"}}


@router.post("/login")
def login(data: LoginRequest, request: Request, bg: BackgroundTasks):
    with get_db() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT u.user_id, u.email, u.password_hash, u.first_name, u.last_name,
                   u.is_blocked, r.role_name
            FROM users u
            JOIN roles r ON r.role_id = u.role_id
            WHERE u.email = %s
            """,
            (data.email.lower(),),
        )
        user = cur.fetchone()

    if not user or not verify_password(data.password, user["password_hash"]):
        bg.add_task(send_audit_log, "LOGIN_FAILED", None, "users", None, {"email": data.email}, request)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Неверный email или пароль")

    if user["is_blocked"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Аккаунт заблокирован")

    token = create_access_token(user["user_id"], user["role_name"], user["email"])
    bg.add_task(send_audit_log, "LOGIN", user["user_id"], "users", user["user_id"], None, request)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "user_id": user["user_id"],
            "email": user["email"],
            "first_name": user["first_name"],
            "last_name": user["last_name"],
            "role_name": user["role_name"],
        },
    }


@router.post("/logout")
def logout(request: Request, bg: BackgroundTasks, user: dict = Depends(get_current_user)):
    bg.add_task(send_audit_log, "LOGOUT", user["user_id"], "users", user["user_id"], None, request)
    return {"message": "Выход выполнен"}


@router.get("/me")
def get_me(user: dict = Depends(get_current_user)):
    with get_db() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT u.user_id, u.email, u.first_name, u.last_name, u.middle_name,
                   r.role_name, u.created_at,
                   CASE WHEN u.phone_encrypted IS NOT NULL
                        THEN pgp_sym_decrypt(u.phone_encrypted, %s) ELSE NULL END AS phone,
                   CASE WHEN u.default_address_encrypted IS NOT NULL
                        THEN pgp_sym_decrypt(u.default_address_encrypted, %s) ELSE NULL END AS default_address
            FROM users u
            JOIN roles r ON r.role_id = u.role_id
            WHERE u.user_id = %s
            """,
            (settings.DATA_ENCRYPTION_KEY, settings.DATA_ENCRYPTION_KEY, user["user_id"]),
        )
        return cur.fetchone()


@router.put("/me")
def update_me(
    data: ProfileUpdateRequest,
    request: Request,
    bg: BackgroundTasks,
    user: dict = Depends(get_current_user),
):
    with get_db(actor_id=user["user_id"]) as conn, conn.cursor() as cur:
        cur.execute(
            """
            UPDATE users
            SET first_name = %s,
                last_name = %s,
                middle_name = %s,
                phone_encrypted = CASE WHEN %s::text IS NOT NULL THEN pgp_sym_encrypt(%s::text, %s) ELSE NULL END,
                default_address_encrypted = CASE WHEN %s::text IS NOT NULL THEN pgp_sym_encrypt(%s::text, %s) ELSE NULL END
            WHERE user_id = %s
            """,
            (
                data.first_name,
                data.last_name,
                data.middle_name,
                data.phone, data.phone, settings.DATA_ENCRYPTION_KEY,
                data.default_address, data.default_address, settings.DATA_ENCRYPTION_KEY,
                user["user_id"],
            ),
        )
    bg.add_task(send_audit_log, "PROFILE_UPDATED", user["user_id"], "users", user["user_id"], None, request)
    return {"message": "Профиль обновлен"}


@router.put("/password")
def change_password(
    data: ChangePasswordRequest,
    request: Request,
    bg: BackgroundTasks,
    user: dict = Depends(get_current_user),
):
    with get_db(actor_id=user["user_id"]) as conn, conn.cursor() as cur:
        cur.execute("SELECT password_hash FROM users WHERE user_id = %s", (user["user_id"],))
        row = cur.fetchone()
        if not verify_password(data.old_password, row["password_hash"]):
            raise HTTPException(status_code=400, detail="Текущий пароль указан неверно")

        cur.execute(
            "UPDATE users SET password_hash = %s WHERE user_id = %s",
            (hash_password(data.new_password), user["user_id"]),
        )
    bg.add_task(send_audit_log, "PASSWORD_CHANGED", user["user_id"], "users", user["user_id"], None, request)
    return {"message": "Пароль успешно изменен"}


@router.put("/email")
def change_email(
    data: ChangeEmailRequest,
    request: Request,
    bg: BackgroundTasks,
    user: dict = Depends(get_current_user),
):
    new_email = data.new_email.lower().strip()
    if new_email == user["email"].lower():
        raise HTTPException(status_code=400, detail="Новый email совпадает с текущим")

    with get_db(actor_id=user["user_id"]) as conn, conn.cursor() as cur:
        cur.execute("SELECT password_hash, first_name, last_name FROM users WHERE user_id = %s", (user["user_id"],))
        row = cur.fetchone()
        if not row or not verify_password(data.password, row["password_hash"]):
            raise HTTPException(status_code=400, detail="Текущий пароль указан неверно")

        cur.execute(
            "SELECT user_id FROM users WHERE email = %s AND user_id <> %s",
            (new_email, user["user_id"]),
        )
        if cur.fetchone():
            raise HTTPException(status_code=409, detail="Пользователь с таким email уже существует")

        cur.execute(
            "UPDATE users SET email = %s WHERE user_id = %s",
            (new_email, user["user_id"]),
        )

    token = create_access_token(user["user_id"], user["role_name"], new_email)
    bg.add_task(
        send_audit_log,
        "EMAIL_CHANGED",
        user["user_id"],
        "users",
        user["user_id"],
        {"old_email": user["email"], "new_email": new_email},
        request,
    )
    return {
        "message": "Почта успешно изменена",
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "user_id": user["user_id"],
            "email": new_email,
            "first_name": row["first_name"],
            "last_name": row["last_name"],
            "role_name": user["role_name"],
        },
    }