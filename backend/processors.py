"""Interchangeable strategies operating on a windowed grayscale image."""
from abc import ABC, abstractmethod

import numpy as np
from scipy import ndimage
from scipy.cluster.vq import kmeans2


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
        return ndimage.gaussian_filter(image.astype(float), self._sigma).astype("uint8")


class EdgeDetector(ImageProcessor):
    def process(self, image):
        pixels = image.astype(float)
        magnitude = np.hypot(ndimage.sobel(pixels, 0), ndimage.sobel(pixels, 1))
        return np.uint8(255 * magnitude / max(magnitude.max(), 1))


class KMeansSegmenter(ImageProcessor):
    def process(self, image):
        sample = image.ravel()[::max(1, image.size // 60000)].astype(float)
        seeds = np.unique(np.percentile(sample, [10, 50, 90]))
        means, _ = kmeans2(sample, seeds, minit="matrix")
        centers = np.sort(means)
        labels = np.digitize(image, (centers[1:] + centers[:-1]) / 2)
        return np.uint8(255 * labels / max(1, len(centers) - 1))


PROCESSORS = {
    "Original": OriginalImage(),
    "Smooth": GaussianFilter(),
    "Edges": EdgeDetector(),
    "Clusters": KMeansSegmenter(),
}
