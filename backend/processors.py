"""Interchangeable strategies operating on a windowed grayscale image."""
from abc import ABC, abstractmethod

import numpy as np
from scipy import ndimage



class ImageProcessor(ABC):
    @abstractmethod
    def process(self, image: np.ndarray) -> np.ndarray:
        """Return an 8-bit grayscale image with the same dimensions."""


class OriginalImage(ImageProcessor):
    def process(self, image):
        return image


class GaussianFilter(ImageProcessor):
    def __init__(self, sigma=1.5):
        if sigma <= 0:
            raise ValueError("Sigma must be positive.")
        self._sigma = sigma

    def process(self, image):
        return ndimage.gaussian_filter(image.astype(np.float32), self._sigma).astype("uint8")


class EdgeDetector(ImageProcessor):
    def process(self, image):
        pixels = image.astype(np.float32)
        magnitude = np.hypot(ndimage.sobel(pixels, 0), ndimage.sobel(pixels, 1))
        return np.uint8(255 * magnitude / max(magnitude.max(), 1))


class KMeansSegmenter(ImageProcessor):
    def process(self, image):
        # Weighted 1-D K-means on 256 gray levels avoids sampling bias.
        counts = np.bincount(image.ravel(), minlength=256)
        levels = np.flatnonzero(counts)
        centers = np.linspace(levels[0], levels[-1], min(3, len(levels)))
        for _ in range(30):
            labels = np.abs(levels[:, None] - centers).argmin(axis=1)
            updated = np.array([
                np.average(levels[labels == i], weights=counts[levels[labels == i]])
                for i in np.unique(labels)
            ])
            if len(updated) == len(centers) and np.allclose(updated, centers):
                break
            centers = updated
        lut = np.abs(np.arange(256)[:, None] - centers).argmin(axis=1)
        return np.uint8(255 * lut / max(1, len(centers)-1))[image]


class MedianFilter(ImageProcessor):
    def process(self, image):
        return ndimage.median_filter(image, size=3)


PROCESSORS = {
    "Median": MedianFilter(),
    "Original": OriginalImage(),
    "Smooth": GaussianFilter(),
    "Edges": EdgeDetector(),
    "Clusters": KMeansSegmenter(),
}
