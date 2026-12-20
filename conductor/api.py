from pathlib import Path
from typing import Literal

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.middleware.trustedhost import TrustedHostMiddleware

from . import store
from .agents import Case

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])


@app.middleware("http")
async def local(request: Request, next_call):
    if request.method == "POST" and request.headers.get("x-conductor") != "1":
        return JSONResponse({"detail": "Local app only"}, 403)
    res = await next_call(request)
    res.headers["Cache-Control"] = "no-store"
    res.headers["Content-Security-Policy"] = (
        "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'"
    )
    return res


@app.exception_handler(store.Conflict)
async def conflict(request, exc):
    return JSONResponse({"detail": str(exc)}, 409)


@app.exception_handler(ValueError)
async def invalid(request, exc):
    return JSONResponse({"detail": str(exc)}, 422)


@app.exception_handler(KeyError)
async def missing(request, exc):
    return JSONResponse({"detail": "Brak sprawy."}, 404)


class Command(BaseModel):
    version: int = Field(gt=0)
    action: Literal["step", "run", "revise", "approved", "rejected"]
    case: Case | None = None
    comment: str = Field(default="", max_length=350)


@app.get("/runs")
def recent():
    return store.recent()


@app.post("/runs")
def create(case: Case):
    return store.create(case)


@app.get("/runs/{key}")
def history(key: str):
    return store.history(key)


@app.post("/runs/{key}")
def act(key: str, command: Command):
    if command.action == "revise":
        if command.case is None:
            raise ValueError("Brak danych.")
        return store.revise(key, command.version, command.case)
    if command.action in ("step", "run"):
        return store.advance(key, command.version, command.action == "run")
    return store.decide(key, command.version, command.action, command.comment)


app.mount("/", StaticFiles(directory=Path(__file__).parent / "web", html=True))
