import base64
import io
import os
from datetime import datetime, timezone
from processors import PROCESSORS

import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from PIL import Image
from imaging import Scan
from processors import GaussianFilter
from threading import Semaphore
from functools import wraps
from pymongo import MongoClient
from pymongo.errors import PyMongoError

app = FastAPI(title="TTP")
uri = os.getenv("MONGODB_URI")
db = MongoClient(uri, serverSelectionTimeoutMS=2500).ttp if uri else None


@app.get("/health")
def health():
    return {"status": "ok"}


def encode(array):
    buf = io.BytesIO()
    Image.fromarray(array).save(buf, "PNG")
    return base64.b64encode(buf.getvalue()).decode()


def histogram(image):
    return np.bincount(image.ravel(), minlength=256).tolist()


def serialize_processing(function):
    lock = Semaphore(1)

    @wraps(function)
    def wrapped(*args, **kwargs):
        with lock:
            return function(*args, **kwargs)
    return wrapped


@app.post("/api/analyze")
@serialize_processing
def analyze(source: str = Form("CT"), mode: str = Form("Original"),
            center: float | None = Form(None), width: float | None = Form(None),
            sigma: float = Form(1.0, ge=0.2, le=5), image: UploadFile | None = File(None)):
    if mode not in PROCESSORS:
        raise HTTPException(400, "Unknown processing mode.")
    try:
        scan = Scan.read(source, image)
        original, c, w = scan.window(center, width)
    except ValueError as exc:
        raise HTTPException(400, str(exc)[:160])
    except Exception:
        raise HTTPException(400, "Cannot decode this image. Check file type and dimensions.")
    processor = GaussianFilter(sigma) if mode == "Smooth" else PROCESSORS[mode]
    result = processor.process(original)
    record = dict(modality=scan.info["Type"], mode=mode, width=w, center=c, sigma=sigma)
    saved = False
    if db is not None:
        try:
            db.runs.insert_one({**record,"time":datetime.now(timezone.utc)})
            saved = True
        except PyMongoError:
            pass
    return dict(**record, original=encode(original), processed=encode(result), saved=saved,
                rows=original.shape[0], columns=original.shape[1], info=scan.info,
                spacing=scan.spacing, histogram=histogram(original), after=histogram(result))
