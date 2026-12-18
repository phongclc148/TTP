from hashlib import sha256
from pathlib import Path
from urllib.request import urlretrieve

model = Path(__file__).with_name('vision.onnx')
digest = '583fd1110a514667812fee7d684952aaf82a99b959760c8d7dca7e0ab9839299'
if not model.exists() or sha256(model.read_bytes()).hexdigest() != digest:
    temp = model.with_suffix('.part')
    urlretrieve('https://huggingface.co/Xenova/clip-vit-base-patch32/resolve/main/onnx/vision_model_quantized.onnx', temp)
    if sha256(temp.read_bytes()).hexdigest() != digest:
        raise RuntimeError('Unexpected model checksum')
    temp.replace(model)
