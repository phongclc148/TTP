import base64
import io
import os
from datetime import datetime, timezone
from processors import PROCESSORS

import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from PIL import Image
from pydicom import dcmread, examples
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


@app.post("/api/analyze")
def analyze(source: str = Form("CT"), mode: str = Form("Original"),
            center: float | None = Form(None), width: float | None = Form(None),
            image: UploadFile | None = File(None)):
    if mode not in PROCESSORS:
        raise HTTPException(400, "Unknown processing mode.")
    try:
        if source == "Upload":
            if not image or not image.size or image.size > 8_000_000:
                raise ValueError()
            ds = dcmread(image.file)
        else:
            ds = {"CT": lambda: examples.ct, "MR": lambda: examples.mr}[source]()
        if (ds.Modality not in ("CT", "MR") or ds.SamplesPerPixel != 1
                or max(ds.Rows, ds.Columns) > 2048 or int(ds.get("NumberOfFrames", 1)) != 1
                or ds.file_meta.TransferSyntaxUID.is_compressed):
            raise ValueError()
        raw = ds.pixel_array.astype(float) * float(ds.get("RescaleSlope", 1)) + float(ds.get("RescaleIntercept", 0))
        low, high = np.percentile(raw, [1, 99])
        w = width if width is not None else max(1, high-low)
        c = center if center is not None else (high+low)/2
        if w <= 0 or not np.isfinite([w,c]).all():
            raise ValueError()
    except Exception:
        raise HTTPException(400, "Use an uncompressed single-frame grayscale CT/MR DICOM up to 8 MB and 2048 × 2048, with a positive window width.")
    original = np.uint8(np.clip((raw-c)/w+0.5, 0, 1)*255)
    if ds.PhotometricInterpretation == "MONOCHROME1":
        original = 255-original
    result = PROCESSORS[mode].process(original)
    record = dict(modality=str(ds.Modality), mode=mode, width=float(w), center=float(c))
    saved = False
    if db is not None:
        try:
            db.runs.insert_one({**record,"time":datetime.now(timezone.utc)})
            saved = True
        except PyMongoError:
            pass
    return dict(**record, original=encode(original), processed=encode(result), saved=saved,
                rows=ds.Rows, columns=ds.Columns, histogram=np.histogram(original,32,(0,256))[0].tolist())
