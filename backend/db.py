import os
from pathlib import Path

from sqlalchemy import BigInteger, Boolean, ForeignKey, Integer, JSON, String, create_engine
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.engine import URL
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

JSON_DATA = JSON().with_variant(JSONB(), "postgresql")


class Base(DeclarativeBase):
    pass


class Player(Base):
    __tablename__ = "players"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    username: Mapped[str] = mapped_column(String(32), unique=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    progress: Mapped[dict] = mapped_column(JSON_DATA)
    imported: Mapped[bool] = mapped_column(Boolean, default=False)
    revision: Mapped[int] = mapped_column(Integer, default=0)
    active_run: Mapped[str | None] = mapped_column(String(32))


class Login(Base):
    __tablename__ = "logins"

    digest: Mapped[str] = mapped_column(String(64), primary_key=True)
    player_id: Mapped[str] = mapped_column(ForeignKey("players.id", ondelete="CASCADE"), index=True)
    expires: Mapped[int] = mapped_column(BigInteger)


class AuthLimit(Base):
    __tablename__ = "auth_limits"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    expires: Mapped[int] = mapped_column(BigInteger, index=True)
    attempts: Mapped[int] = mapped_column(Integer)


class Run(Base):
    __tablename__ = "runs"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    player_id: Mapped[str] = mapped_column(ForeignKey("players.id", ondelete="CASCADE"), index=True)
    started: Mapped[int] = mapped_column(BigInteger)
    coin_bonus: Mapped[int] = mapped_column(Integer)
    credited: Mapped[int | None] = mapped_column(Integer)


def database_url():
    if url := os.environ.get("DATABASE_URL"):
        return url
    password_file = os.environ.get("POSTGRES_PASSWORD_FILE")
    password = Path(password_file).read_text(encoding="utf-8").rstrip("\r\n") if password_file else os.environ.get("POSTGRES_PASSWORD")
    if not password:
        raise RuntimeError("Configure DATABASE_URL or POSTGRES_PASSWORD_FILE.")
    return URL.create(
        "postgresql+psycopg",
        username=os.environ.get("POSTGRES_USER", "pixel"),
        password=password,
        host=os.environ.get("POSTGRES_HOST", "db"),
        database=os.environ.get("POSTGRES_DB", "pixel"),
    )


def database_engine(url=None):
    return create_engine(url or database_url(), pool_pre_ping=True, hide_parameters=True)
