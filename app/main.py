"""FastAPI entry point: REST API under /api, MCP server at /mcp, Genie at /api/genie, web app at /."""

import contextlib
import logging
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from mcp.server.transport_security import TransportSecuritySettings

from app.api.routes import router as api_router
from app.mcp_server import mcp
from app.seed import init_db
from app.services.errors import TwiggyError

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

# Bearer-token auth protects /mcp, so DNS-rebinding host checks (meant for unauthenticated local
# servers) are off; that lets the same app run on localhost and behind any deployment hostname.
mcp_app = mcp.streamable_http_app(
    streamable_http_path="/mcp",
    stateless_http=True,
    transport_security=TransportSecuritySettings(enable_dns_rebinding_protection=False),
)


@contextlib.asynccontextmanager
async def lifespan(_: FastAPI):
    from app.config import get_settings

    if get_settings().jwt_secret == "dev-only-change-me":
        logging.getLogger(__name__).warning("JWT_SECRET is the development default: set it in production!")
    init_db()
    async with mcp.session_manager.run():
        yield


app = FastAPI(title="Twiggy Commerce API + MCP + Genie", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"],
    expose_headers=["Mcp-Session-Id", "WWW-Authenticate"],
)


@app.exception_handler(TwiggyError)
async def twiggy_error_handler(_: Request, exc: TwiggyError):
    return JSONResponse(status_code=exc.status, content=exc.to_dict())


@app.get("/healthz", include_in_schema=False)
def healthz():
    return {"ok": True}


app.include_router(api_router)

try:  # Genie routes are optional at import time so the API still runs while the agent is developed
    from app.agent.routes import router as genie_router

    app.include_router(genie_router)
except ImportError as e:  # pragma: no cover
    logging.getLogger(__name__).warning("Genie routes not loaded: %s", e)

# Food photos (Wikimedia Commons, see MEDIA_CREDITS.md)
MEDIA = Path(__file__).resolve().parent / "static" / "media"
MEDIA.mkdir(parents=True, exist_ok=True)
app.mount("/media", StaticFiles(directory=MEDIA), name="media")

# Web app (built React files)
DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"
if (DIST / "assets").exists():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")


@app.get("/", include_in_schema=False)
def index():
    if (DIST / "index.html").exists():
        return FileResponse(DIST / "index.html")
    return JSONResponse({"service": "twiggy", "docs": "/docs", "mcp": "/mcp", "note": "frontend not built"})


# MCP (Streamable HTTP) last: it serves /mcp and the OAuth protected-resource metadata.
app.mount("/", mcp_app)
