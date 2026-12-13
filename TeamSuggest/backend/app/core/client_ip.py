"""Client IP derivation that cannot be spoofed through a client-supplied X-Forwarded-For.

Every trusted proxy APPENDS the address it received the connection from, so the right-hand entries were written by
our own infrastructure and the left-hand entries by the client. With N trusted hops the real client is the Nth entry
from the right. If the header is shorter than expected (misconfiguration, direct access) we fall back to the socket
peer rather than trusting attacker-controlled data.
"""
from __future__ import annotations

from starlette.requests import Request

from app.core.config import get_settings


def client_ip(request: Request) -> str:
    peer = request.client.host if request.client else "unknown"
    hops = get_settings().trusted_proxy_hops
    if hops <= 0:
        return peer
    raw = request.headers.get("x-forwarded-for", "")
    parts = [p.strip() for p in raw.split(",") if p.strip()]
    if len(parts) < hops:
        return peer
    return parts[-hops][:64]
