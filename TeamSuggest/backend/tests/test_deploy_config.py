"""Static guards on the deployment files so unsafe settings cannot sneak back in."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RENDER = (ROOT / "backend" / "render.yaml").read_text()


def test_render_start_command_is_production_safe():
    start = next(l for l in RENDER.splitlines() if l.strip().startswith("startCommand:"))
    assert "uvicorn app.main:app" in start and "--port $PORT" in start and "--host 0.0.0.0" in start
    assert "--reload" not in start                                   # no dev reload in production
    assert "--no-proxy-headers" in start                             # client IP comes from TRUSTED_PROXY_HOPS only
    assert "--forwarded-allow-ips" not in start and "--proxy-headers" not in start.replace("--no-proxy-headers", "")
    assert "alembic upgrade head" in start


def test_render_blueprint_has_no_literal_secrets_and_the_required_variables():
    lines = RENDER.splitlines()

    def following(key):                     # the line right after "- key: NAME" (ignores trailing comments)
        i = next(n for n, l in enumerate(lines) if l.strip().startswith(f"- key: {key}"))
        return lines[i + 1].strip()

    for key in ("DATABASE_URL", "DATABASE_URL_DIRECT", "CORS_ORIGINS"):
        assert following(key) == "sync: false", key                  # entered in the dashboard, never committed
    assert following("JWT_SECRET") == "generateValue: true"
    assert "postgresql://" not in RENDER and "postgres://" not in RENDER
    assert "rootDir: backend" in RENDER and "healthCheckPath: /health" in RENDER


def test_a_single_render_blueprint_exists():
    assert not (ROOT / "render.yaml").exists()                       # no duplicated configuration


def test_every_setting_is_documented():
    from app.core.config import Settings
    doc = (ROOT / "docs" / "ENVIRONMENT_VARIABLES.md").read_text()
    missing = [n.upper() for n in Settings.model_fields if n.upper() not in doc]
    assert not missing, f"undocumented settings: {missing}"
