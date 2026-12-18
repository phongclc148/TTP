"""Serve the UI and forward its requests to the separately deployed Python API."""
import os
from pathlib import Path

import httpx
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, RedirectResponse, Response
from fastapi.staticfiles import StaticFiles

app = FastAPI(title="TTP web")
assets = Path(__file__).parent / "static"
app.mount("/static", StaticFiles(directory=assets), name="static")
backend_url = os.getenv("BACKEND_URL", "http://127.0.0.1:8001").rstrip("/")


@app.get("/")
def home():
    return RedirectResponse("/TranTrungPhong20252311M")


@app.get("/TranTrungPhong20252311M")
@app.get("/TranTrungPhong20252311M/huong-dan")
@app.get("/TranTrungPhong20252311M/{mode}")
@app.get("/TranTrungPhong20252311M/{mode}/do")
def viewer(mode: str = ""):
    if mode and mode not in ("mri", "x-quang", "tu-the"):
        raise HTTPException(404, "Không tìm thấy trang.")
    return FileResponse(assets / "index.html")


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
