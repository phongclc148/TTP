"""Run with python -m unittest test_analysis inside frontend."""
import unittest
import numpy as np
from fastapi.testclient import TestClient
from app import app

client = TestClient(app)


class ProcessingTests(unittest.TestCase):
    def test_filters(self):
        raw = np.arange(256, dtype=np.uint8).reshape(16,16)
        for mode in "clahe bilateral median gaussian sharp gamma invert equal edges sobel local detail combo".split():
            with self.subTest(mode=mode):
                response = client.post("/api/filter", params=dict(mode=mode, width=16, height=16, level=5),
                                       content=raw.tobytes())
                self.assertEqual(response.status_code, 200)
                self.assertEqual(len(response.content), raw.size)
                if mode == "invert":
                    self.assertEqual(response.content, (255-raw).tobytes())

    def test_curve(self):
        response = client.post("/api/curve", json=dict(points=[[0,0],[3,1],[0,2]], spacing=[1,2]))
        data = response.json()
        self.assertAlmostEqual(data["peak"], 4)
        self.assertEqual(data["unit"], "mm")
        self.assertEqual(data["path"][100], [3,1])
        self.assertTrue(data["plot"].startswith("iVBOR"))

    def test_validation(self):
        self.assertEqual(client.post("/api/curve", json=dict(points=[[0,0],[1,0],[2,4]])).status_code, 400)
        self.assertEqual(client.post("/api/filter?mode=edges&width=10&height=10&level=5",
                                     content=b'12').status_code, 400)
