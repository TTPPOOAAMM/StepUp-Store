import logging
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from psycopg import errors as pg_errors

logger = logging.getLogger("shoe_store_api")


def register_exception_handlers(app: FastAPI):
    @app.exception_handler(RequestValidationError)
    async def validation_error_handler(_request: Request, exc: RequestValidationError):
        messages = [
            f"{'.'.join(str(x) for x in err['loc'])}: {err['msg']}"
            for err in exc.errors()
        ]
        return JSONResponse(
            status_code=422,
            content={"detail": "Ошибка валидации входных данных", "errors": messages},
        )

    @app.exception_handler(pg_errors.RaiseException)
    async def pg_raise_handler(_request: Request, exc: pg_errors.RaiseException):
        msg = exc.diag.message_primary if exc.diag and exc.diag.message_primary else str(exc)
        return JSONResponse(status_code=400, content={"detail": msg})

    @app.exception_handler(pg_errors.UniqueViolation)
    async def pg_unique_handler(_request: Request, exc: pg_errors.UniqueViolation):
        detail = exc.diag.message_detail if exc.diag and exc.diag.message_detail else "Запись уже существует"
        return JSONResponse(status_code=409, content={"detail": f"Конфликт уникальности: {detail}"})

    @app.exception_handler(pg_errors.ForeignKeyViolation)
    async def pg_fk_handler(_request: Request, _exc: pg_errors.ForeignKeyViolation):
        return JSONResponse(
            status_code=400,
            content={"detail": "Нарушение ссылочной целостности: связанная запись не найдена или используется"},
        )

    @app.exception_handler(pg_errors.CheckViolation)
    async def pg_check_handler(_request: Request, exc: pg_errors.CheckViolation):
        constraint = exc.diag.constraint_name if exc.diag else ""
        return JSONResponse(
            status_code=400,
            content={"detail": f"Недопустимое значение поля (ограничение {constraint})"},
        )

    @app.exception_handler(Exception)
    async def generic_error_handler(_request: Request, exc: Exception):
        logger.exception("Необработанная ошибка сервера: %s", exc)
        return JSONResponse(
            status_code=500,
            content={"detail": "Внутренняя ошибка сервера. Обратитесь к администратору."},
        )