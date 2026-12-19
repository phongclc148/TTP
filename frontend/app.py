"""Serve the UI and forward its requests to the separately deployed Python API."""
import os
import logging
from starlette.background import BackgroundTask
from pathlib import Path

from analysis import router
import httpx
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, RedirectResponse, Response
from fastapi.staticfiles import StaticFiles

app = FastAPI(title="TTP web")
app.include_router(router)
assets = Path(__file__).parent / "static"
app.mount("/static", StaticFiles(directory=assets), name="static")
backend_url = os.getenv("BACKEND_URL", "http://127.0.0.1:8001").rstrip("/")


async def wake_backend():
    """Run once after serving the HTML, without delaying the first screen."""
    try:
        async with httpx.AsyncClient(timeout=100, trust_env=False) as client:
            response = await client.get(backend_url + "/health")
            response.raise_for_status()
    except httpx.HTTPError as exc:
        logging.getLogger(__name__).warning("Backend wake-up failed: %s", exc)


@app.get("/TranTrungPhong20252311M/tu-the")
@app.get("/TranTrungPhong20252311M/tu-the/do")
@app.get("/")
def home():
    return RedirectResponse("/TranTrungPhong20252311M")


@app.get("/TranTrungPhong20252311M")
@app.get("/TranTrungPhong20252311M/huong-dan")
@app.get("/TranTrungPhong20252311M/{mode}")
@app.get("/TranTrungPhong20252311M/{mode}/do")
def viewer(mode: str = ""):
    if mode and mode not in ("mri", "x-quang"):
        raise HTTPException(404, "Không tìm thấy trang.")
    return FileResponse(
        assets / "index.html",
        headers={"Cache-Control": "no-store"},
        background=BackgroundTask(wake_backend),
    )


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/api/analyze")
async def forward_analysis(request: Request):
    try:
        async with httpx.AsyncClient(timeout=100, trust_env=False) as client:
            reply = await client.post(
                backend_url + "/api/analyze",
                content=request.stream(),
                headers={"Content-Type": request.headers.get("content-type", "")},
            )
    except httpx.RequestError:
        raise HTTPException(503, "The analysis service is unavailable. Please retry.")
    return Response(reply.content, status_code=reply.status_code,
                    media_type=reply.headers.get("content-type", "application/json"))
