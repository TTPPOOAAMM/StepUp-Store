from contextlib import contextmanager
from typing import Optional

from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from app.core.config import settings

pool = ConnectionPool(
    conninfo=settings.dsn,
    min_size=2,
    max_size=15,
    open=False,
    kwargs={"row_factory": dict_row},
)


@contextmanager
def get_db(actor_id: Optional[int] = None):
    """Выдает соединение в рамках транзакции и передает user_id в PostgreSQL для триггеров аудита."""
    with pool.connection() as conn:
        try:
            if actor_id is not None:
                with conn.cursor() as cur:
                    cur.execute("SELECT set_config('app.current_user_id', %s, true)", (str(actor_id),))
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise