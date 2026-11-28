from hashlib import sha256
from ipaddress import ip_address, ip_network
from urllib.parse import urlsplit

from sqlalchemy import case, or_, select
from sqlalchemy.dialects.postgresql import insert as postgres_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

from backend.db import AuthLimit


def public_origin(value):
    if not value:
        return None
    try:
        url = urlsplit(value)
        host = url.hostname
        port = url.port
    except ValueError as error:
        raise RuntimeError("PUBLIC_ORIGIN must be an HTTPS origin.") from error
    if (url.scheme != "https" or not host or url.username is not None or url.password is not None
        or url.path not in ("", "/") or url.query or url.fragment):
        raise RuntimeError("PUBLIC_ORIGIN must be an HTTPS origin.")
    authority = f"[{host}]" if ":" in host else host
    return f"https://{authority}" + (f":{port}" if port not in (None, 443) else "")


def auth_scope(address):
    try:
        address = ip_address(address)
    except ValueError:
        return "unknown"
    if address.version == 4:
        return str(address)
    if address.ipv4_mapped:
        return str(address.ipv4_mapped)
    return str(ip_network((address, 64), strict=False))


def consume_auth_attempt(db, category, address, now, limit, seconds):
    key = sha256(f"{category}:{auth_scope(address)}".encode()).hexdigest()
    dialect = db.get_bind().dialect.name
    insert = postgres_insert if dialect == "postgresql" else sqlite_insert
    expires = now + seconds
    expired = AuthLimit.expires <= now
    statement = insert(AuthLimit).values(key=key, expires=expires, attempts=1).on_conflict_do_update(
        index_elements=[AuthLimit.key],
        set_={
            "expires": case((expired, expires), else_=AuthLimit.expires),
            "attempts": case((expired, 1), else_=AuthLimit.attempts + 1),
        },
        where=or_(expired, AuthLimit.attempts < limit),
    ).returning(AuthLimit.expires)
    accepted = db.execute(statement).scalar_one_or_none()
    retry = 0 if accepted is not None else db.execute(
        select(AuthLimit.expires).where(AuthLimit.key == key)
    ).scalar_one() - now
    db.commit()
    return retry
