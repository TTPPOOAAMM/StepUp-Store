import os


class Settings:
    DB_HOST: str = os.getenv("POSTGRES_HOST", "db")
    DB_PORT: int = int(os.getenv("POSTGRES_PORT", "5432"))
    DB_NAME: str = os.getenv("POSTGRES_DB", "shoe_store")
    DB_USER: str = os.getenv("POSTGRES_USER", "shoe_admin")
    DB_PASSWORD: str = os.getenv("POSTGRES_PASSWORD", "shoe_secure_pass_2026")

    DATA_ENCRYPTION_KEY: str = os.getenv("DATA_ENCRYPTION_KEY", "super_secret_pgcrypto_key_2026")
    JWT_SECRET_KEY: str = os.getenv("JWT_SECRET_KEY", "super_secret_jwt_key_change_in_prod_2026")
    JWT_ALGORITHM: str = os.getenv("JWT_ALGORITHM", "HS256")
    JWT_EXPIRE_MINUTES: int = int(os.getenv("JWT_EXPIRE_MINUTES", "120"))

    MONITOR_URL: str = os.getenv("MONITOR_URL", "http://monitor:8001")

    @property
    def dsn(self) -> str:
        return (
            f"host={self.DB_HOST} port={self.DB_PORT} dbname={self.DB_NAME} "
            f"user={self.DB_USER} password={self.DB_PASSWORD}"
        )


settings = Settings()