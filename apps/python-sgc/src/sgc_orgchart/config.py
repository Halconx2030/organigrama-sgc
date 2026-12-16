"""Configuración tipada desde variables de entorno con paridad estricta con .env.example."""

from __future__ import annotations

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Parámetros de ejecución de la aplicación SGC."""

    model_config = SettingsConfigDict(env_prefix="SGC_", env_file=".env", extra="ignore")

    app_env: str = "development"
    host: str = "127.0.0.1"
    port: int = 8080
    database_url: str = "sqlite:///./data/sgc_orgcharts.db"
    log_level: str = "INFO"
    default_company_name: str = "Mi Empresa"
    api_token: str = ""
    backup_dir: str = ""


def get_settings() -> Settings:
    """Construye la configuración actual desde el entorno."""
    return Settings()
