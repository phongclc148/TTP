"""Optional reproducibility script: tokenizers 0.21.4 and the Xenova CLIP text encoder."""
import sys
from pathlib import Path
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

directory = Path(sys.argv[1])
tokenizer = Tokenizer.from_file(str(directory / 'tokenizer.json'))
session = ort.InferenceSession(str(directory / 'text_model_quantized.onnx'))
labels = ['a sagittal MRI of the spine','an axial MRI of the spine','a coronal MRI of the spine',
          'a frontal X-ray of the spine','a lateral X-ray of the spine','an MRI of another body part',
          'a chest x-ray of lungs','an x-ray of a hand, foot or limb','a CT scan',
          'a photograph of a person','a photograph of an object or landscape',
          'a screenshot of text or a diagram','a brain MRI','a dental xray']
features = []
for label in labels:
    ids = np.array([tokenizer.encode(label).ids], dtype=np.int64)
    vector = session.run(None, {'input_ids': ids})[0][0]
    features.append(vector / np.linalg.norm(vector))
np.savez('labels.npz', labels=labels, features=features)
