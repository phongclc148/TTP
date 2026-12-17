"""Decode images and retain only non-identifying acquisition parameters."""
import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError
from pydicom import dcmread, examples


class Scan:
    def __init__(self, pixels, modality, spacing=None, inverse=False):
        self.pixels = pixels
        self.spacing = spacing
        self.inverse = inverse
        self.info = {"Type": modality, "Dimensions": f"{pixels.shape[1]} × {pixels.shape[0]} px"}
        self.preset = None

    @staticmethod
    def check_size(width, height):
        if not (0 < width <= 8192 and 0 < height <= 8192 and width * height <= 20_000_000):
            raise ValueError("Image exceeds 20 MP or 8192 px per side.")

    @classmethod
    def read(cls, source, upload):
        if source == "CT":
            return cls.dicom(examples.ct)
        if source == "MR":
            return cls.dicom(examples.mr)
        if source != "Upload" or not upload or not upload.size or upload.size > 20_000_000:
            raise ValueError("Select an image up to 20 MB.")
        stream = upload.file
        try:
            photo = Image.open(stream, formats=["JPEG", "PNG", "WEBP", "BMP"])
        except UnidentifiedImageError:
            stream.seek(0)
            try:
                dataset = dcmread(stream)
            except Exception as exc:
                raise ValueError("Unable to read this file. Choose DICOM, JPEG, PNG, WebP or BMP.") from exc
            return cls.dicom(dataset)
        cls.check_size(*photo.size)
        gray = ImageOps.exif_transpose(photo).convert("L")
        size = gray.size
        gray.thumbnail((2048, 2048))
        scan = cls(np.asarray(gray, dtype=np.float32), photo.format)
        scan.preset = (127.5, 255)
        scan.info["Source size"] = f"{size[0]} × {size[1]} px"
        scan.info["Display"] = "Grayscale"
        return scan

    @classmethod
    def dicom(cls, ds):
        if (ds.Modality not in ("CT", "MR") or ds.SamplesPerPixel != 1
                or ds.PhotometricInterpretation not in ("MONOCHROME1", "MONOCHROME2")
                or max(ds.Rows, ds.Columns) > 2048 or int(ds.get("NumberOfFrames", 1)) != 1
                or ds.file_meta.TransferSyntaxUID.is_compressed):
            raise ValueError("Choose an uncompressed single-frame grayscale CT/MR up to 2048 × 2048.")
        pixels = ds.pixel_array.astype(np.float32)
        pixels *= float(ds.get("RescaleSlope", 1))
        pixels += float(ds.get("RescaleIntercept", 0))
        if not np.isfinite(pixels).all():
            raise ValueError("Invalid pixel values.")
        spacing = None
        try:
            row, col = map(float, ds.PixelSpacing)
            if min(row, col) > 0 and np.isfinite([row, col]).all():
                spacing = [row, col]
        except (AttributeError, TypeError, ValueError):
            pass
        scan = cls(pixels, str(ds.Modality), spacing, ds.PhotometricInterpretation == "MONOCHROME1")
        if spacing:
            scan.info["Row × column"] = f"{row:g} × {col:g} mm"
        for key, name, unit in [
            ("SliceThickness", "Slice thickness", " mm"), ("InstanceNumber", "Instance", ""),
            ("KVP", "Tube voltage", " kV"), ("MagneticFieldStrength", "Field strength", " T"),
            ("EchoTime", "Echo time", " ms"), ("RepetitionTime", "Repetition", " ms"),
            ("BitsStored", "Stored depth", " bits")]:
            if ds.get(key) is not None:
                scan.info[name] = str(ds.get(key)) + unit
        return scan

    def window(self, center, width):
        low, high = np.percentile(self.pixels, [1, 99])
        if low == high:
            low, high = self.pixels.min(), self.pixels.max()
        auto_center, auto_width = self.preset or (float(high+low)/2, max(1., float(high-low)))
        c = auto_center if center is None else center
        w = auto_width if width is None else width
        if not (0.0001 <= w <= 1e10 and abs(c) <= 1e10):
            raise ValueError("Check window values. Width must be positive.")
        values = np.clip((self.pixels - c) / w + .5, 0, 1)
        image = np.rint(values * 255).astype(np.uint8)
        return (255-image if self.inverse else image), float(c), float(w)
