"""TTP Spine: transient image intake and assisted modality checks."""
import base64
import hashlib
import io
import re
import threading
from pathlib import Path
import numpy as np
import onnxruntime as ort
from fastapi import FastAPI, HTTPException, Form, UploadFile
from PIL import Image, ImageOps, ImageStat, UnidentifiedImageError
from pydicom import dcmread

ROOT = Path(__file__).parent
app = FastAPI(title='TTP Spine')
lock = threading.Lock()


class ImageCheck:
    def __init__(self):
        self.session = None
        self.features = np.load(ROOT / 'labels.npz')['features']

    def scores(self, image):
        if self.session is None:
            options = ort.SessionOptions()
            options.intra_op_num_threads = 1
            options.enable_cpu_mem_arena = False
            self.session = ort.InferenceSession(str(ROOT / 'vision.onnx'), options)
        square = ImageOps.pad(image.convert('RGB'), (224, 224), color='black')
        pixels = np.asarray(square, dtype=np.float32) / 255
        pixels = (pixels - [.48145466,.4578275,.40821073]) / [.26862954,.26130258,.27577711]
        batch = pixels.transpose(2,0,1)[None].astype('float32')
        vector = self.session.run(None, {'pixel_values':batch})[0][0]
        return self.features @ (vector / np.linalg.norm(vector))

    def assess(self, image, kind, tagged):
        scores = self.scores(image)
        group = [0,1,2] if kind == 'MRI' else [3,4]
        winner = int(np.argmax(scores))
        gap = max(scores[group]) - max(np.delete(scores, group))
        view = ''
        if tagged and gap >= 0:
            return 'Accepted', 'Spine tags and visual screening agree.', view
        if not tagged and (max(scores[:5]) < .235 or (winner >= 5 and gap < -.015)):
            raise ValueError('Visual check suggests another body region or modality. Select a clearer spine study.')
        if winner not in group:
            return 'Uncertain', 'Visual match is inconclusive. Verify the spine, modality and projection.', view
        return 'Uncertain', 'Possible spine image. Verify the modality and projection before marking.', view


class Study:
    def __init__(self, upload, kind):
        self.series = None
        self.spacing = None
        self.meta = {}
        self.tagged = False
        self.view = ''
        try:
            image = Image.open(upload.file, formats=['JPEG','PNG','WEBP'])
        except UnidentifiedImageError:
            upload.file.seek(0)
            self.image = self.read_scan(dcmread(upload.file), kind)
        else:
            if image.width * image.height > 16000000:
                raise ValueError('Maximum photo size is 16 MP.')
            rgb = ImageOps.exif_transpose(image).convert('RGB')
            sample = np.asarray(rgb.resize((128,128)),dtype=float)
            if np.mean(np.ptp(sample,axis=2)>45) > .28:
                raise ValueError('Use a grayscale spine image.')
            self.image = rgb.convert('L')
            self.image.thumbnail((1600,1600))
        if min(self.image.size) < 96 or ImageStat.Stat(self.image).stddev[0] < 5:
            raise ValueError('Image too small or too uniform. Choose a clear spine image.')

    def read_scan(self, ds, kind):
        allowed = {'MRI': {'MR'}, 'X-ray': {'DX','CR','RG'}}
        if ds.get('Modality') not in allowed[kind]:
            raise ValueError('DICOM modality does not match the selected study.')
        if (int(ds.get('NumberOfFrames',1)) != 1 or ds.SamplesPerPixel != 1
                or ds.PhotometricInterpretation not in ('MONOCHROME1','MONOCHROME2')
                or ds.Rows*ds.Columns > 12000000 or ds.file_meta.TransferSyntaxUID.is_compressed):
            raise ValueError('Use single-frame uncompressed grayscale DICOM up to 12 MP.')
        body = str(ds.get('BodyPartExamined','')).upper()
        if body in {'BRAIN','HEAD','HAND','FOOT','KNEE','ANKLE','ELBOW','WRIST','SKULL','FEMUR','CHEST'}:
            raise ValueError('DICOM identifies a different anatomical region.')
        self.tagged = bool(re.search('SPINE|CERVIC|LUMBAR|VERTEBR|THORACIC',body))
        view = str(ds.get('ViewPosition','')).upper()
        self.view = {'AP':'Frontal','PA':'Frontal','LAT':'Lateral','LL':'Lateral','RL':'Lateral'}.get(view,'')
        if 'ImageOrientationPatient' in ds and kind=='MRI':
            vectors = np.asarray(ds.ImageOrientationPatient,float).reshape(2,3)
            normal = abs(np.cross(*vectors))
            if normal.max()>.9:
                self.view = ['Sagittal','Coronal','Axial'][normal.argmax()]
        if 'PixelSpacing' in ds:
            values = np.array(ds.PixelSpacing,float)
            if values.shape==(2,) and np.isfinite(values).all() and (values>0).all():
                self.spacing = values.tolist()
        for field in ['Modality','SliceThickness','MagneticFieldStrength','KVP','InstanceNumber']:
            if field in ds:
                self.meta[field] = str(ds.get(field))[:24]
        uid = str(ds.get("SeriesInstanceUID", ""))
        if uid and kind == "MRI":
            # Group slices without returning patient fields or raw UIDs.
            self.series = dict(key=hashlib.sha256(uid.encode()).hexdigest(),
                               number=int(ds.InstanceNumber) if ds.get("InstanceNumber") is not None else None)
            if "ImagePositionPatient" in ds and "ImageOrientationPatient" in ds:
                direction = np.cross(*vectors)
                self.series.update(position=float(direction @ np.asarray(ds.ImagePositionPatient, float)),
                                   orientation=vectors.round(4).tolist())
        a = ds.pixel_array.astype(np.float32)
        a *= float(ds.get('RescaleSlope',1))
        a += float(ds.get('RescaleIntercept',0))
        lo,hi = np.percentile(a,[.5,99.5])
        gray = np.uint8(np.clip((a-lo)/max(hi-lo,1e-6),0,1)*255)
        return Image.fromarray(255-gray if ds.PhotometricInterpretation=='MONOCHROME1' else gray)


checker = ImageCheck()


@app.get('/health')
def health():
    return {'status':'ok','spine_model':(ROOT/'vision.onnx').exists()}


@app.post('/api/analyze')
def analyze(image: UploadFile, kind: str = Form(...)):
    if kind not in ('MRI','X-ray') or not image.size or image.size>20000000:
        raise HTTPException(400,'Choose MRI or X-ray, up to 20 MB per image.')
    with lock:
        try:
            study = Study(image,kind)
        except ValueError as exc:
            raise HTTPException(400,str(exc)[:180])
        except Exception:
            raise HTTPException(400,'Cannot read this file. Use DICOM, JPEG, PNG or WebP.')
        try:
            status, reason, view = checker.assess(study.image,kind,study.tagged)
        except ValueError as exc:
            raise HTTPException(400,str(exc))
        except Exception:
            raise HTTPException(503,'Image screening unavailable. Verify the backend model installation.')
        if study.view and view and study.view!=view:
            status,reason='Uncertain','Image orientation conflicts with metadata. Review the projection.'
        buf=io.BytesIO()
        study.image.save(buf,'PNG')
        return dict(status=status, reason=reason, view=study.view or view, info=study.meta,
                    series=study.series, spacing=study.spacing, pixels=base64.b64encode(buf.getvalue()).decode())
