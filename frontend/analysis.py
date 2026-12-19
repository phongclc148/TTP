"""Stateless display processing and geometric analysis, separate from the AI worker."""
import base64
import io
import os
import threading

for var in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ[var] = "1"

import cv2
import numpy as np
from fastapi import APIRouter, HTTPException, Query, Request, Response
from starlette.concurrency import run_in_threadpool

router = APIRouter()
cv2.setNumThreads(1)
work = threading.Lock()


def enhance(a, mode, level):
    k = level / 5
    if mode == "clahe":
        return cv2.createCLAHE(1 + k, (8, 8)).apply(a)
    if mode == "bilateral":
        return cv2.bilateralFilter(a, 5, 16 + 28*k, 3 + k)
    if mode == "median":
        return cv2.medianBlur(a, 3 if level <= 5 else 5)
    if mode == "gaussian":
        return cv2.GaussianBlur(a, (9, 9), .4 + k)
    if mode == "sharp":
        return cv2.addWeighted(a, 1+k, cv2.GaussianBlur(a, (0, 0), 1.6), -k, 0)
    if mode == "gamma":
        return cv2.LUT(a, np.uint8(255*(np.arange(256)/255)**(2**(k-1))))
    if mode == "invert":
        return cv2.bitwise_not(a)
    if mode == "equal":
        return cv2.equalizeHist(a)
    if mode == "edges":
        return cv2.Canny(cv2.GaussianBlur(a, (5, 5), 1), 32*k, 92*k)
    if mode == "sobel":
        axes = [cv2.convertScaleAbs(cv2.Sobel(a, cv2.CV_16S, x, 1-x), alpha=k)
                for x in (1, 0)]
        return cv2.addWeighted(axes[0], .5, axes[1], .5, 0)
    if mode == "local":
        return cv2.adaptiveThreshold(a, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
                                     cv2.THRESH_BINARY, 31, level)
    if mode == "detail":
        radius = 2*level + 3
        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (radius, radius))
        return cv2.morphologyEx(a, cv2.MORPH_TOPHAT, kernel)
    if mode == "combo":
        return enhance(enhance(a, "bilateral", level), "clahe", level)
    raise HTTPException(400, "Bộ lọc không hợp lệ.")


def process(data, width, height, mode, level):
    with work:
        a = np.frombuffer(data, np.uint8).reshape(height, width)
        out = enhance(a, mode, level)
        return Response(out.tobytes(), media_type="application/octet-stream",
                        headers={"Cache-Control":"no-store"})


@router.post("/api/filter")
async def filter_image(request: Request, mode: str, width: int = Query(ge=1,le=16384),
                       height: int = Query(ge=1,le=16384), level: int = Query(ge=1,le=10)):
    n = width * height
    if n > 12000000 or request.headers.get("content-length") != str(n):
        raise HTTPException(400, "Kích thước ảnh không hợp lệ.")
    data = await request.body()
    if len(data) != n:
        raise HTTPException(400, "Dữ liệu ảnh không đầy đủ.")
    return await run_in_threadpool(process, data, width, height, mode, level)


@router.post("/api/curve")
def curve(payload: dict):
    try:
        points = np.array(payload["points"], dtype=float)
        dy, dx = map(float, payload.get("spacing") or [1, 1])
        if (not 3 <= len(points) <= 512 or points.shape != (len(points), 2)
                or not np.isfinite(points).all() or np.abs(points).max() > 1e6
                or not (1e-6 < dy < 1e5 and 1e-6 < dx < 1e5)
                or np.min(np.diff(points[:,1])) < 1e-5):
            raise ValueError()
    except (TypeError, KeyError, ValueError, OverflowError):
        raise HTTPException(400, "Chọn 3–512 mốc từ trên xuống, khác độ cao.")
    with work:
        from scipy.interpolate import CubicSpline
        from sklearn.linear_model import LinearRegression
        from matplotlib.figure import Figure
        from matplotlib.backends.backend_agg import FigureCanvasAgg

        x, y = points.T * np.array([[dx],[dy]])
        fit = LinearRegression().fit(y[:,None], x)
        ys = np.linspace(y[0], y[-1], 201)
        xs = CubicSpline(y, x, bc_type="natural")(ys)
        axis = fit.predict(ys[:,None])
        residual = x - fit.predict(y[:,None])
        unit = "mm" if payload.get("spacing") else "px"
        fig = Figure(figsize=(7, 2.75), dpi=125, layout="constrained")
        FigureCanvasAgg(fig)
        ax = fig.subplots()
        ax.axhline(0, color="#61728b", linestyle="--", linewidth=1)
        ax.plot(ys-y[0], xs-axis, color="#00786b", linewidth=2)
        ax.scatter(y-y[0], residual, color="#bb620e", zorder=4)
        ax.set(xlabel=f"Từ mốc đầu xuống dưới ({unit})",
               ylabel=f"Lệch ngang ({unit})")
        ax.grid(alpha=.13)
        ax.spines[["top","right"]].set_visible(False)
        buf = io.BytesIO()
        fig.savefig(buf, format="png")
        fig.clear()
        return dict(path=np.column_stack((xs/dx,ys/dy)).tolist(),
                    axis=[[axis[i]/dx,ys[i]/dy] for i in (0,-1)],
                    peak=float(abs(residual).max()), unit=unit,
                    plot=base64.b64encode(buf.getvalue()).decode())
