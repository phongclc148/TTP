import { vi, errorLabel } from "./vi.js";
let detector;
export async function detect(image) {
  if (!detector) {
    const { FilesetResolver, PoseLandmarker } =
      await import("./pose/vision_bundle.mjs");
    const files = await FilesetResolver.forVisionTasks("/static/pose");
    detector = await PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: "/static/pose/pose.task" },
      numPoses: 3,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.55,
    });
  }
  return detector.detect(image).landmarks;
}

export async function photo(file, view) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
    throw Error("Chọn ảnh JPEG, PNG hoặc WebP.");
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw Error(
      "Không đọc được ảnh. Hãy lưu dưới dạng JPEG hoặc PNG rồi thử lại.",
    );
  }
  const ratio = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
  const image = document.createElement("canvas");
  image.width = bitmap.width * ratio;
  image.height = bitmap.height * ratio;
  const w = image.width,
    h = image.height;
  if (Math.min(w, h) < 240)
    throw Error(
      "Ảnh quá nhỏ. Chọn ảnh có cả hai chiều từ 240 px sau khi thu nhỏ.",
    );
  const ctx = image.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const rgba = ctx.getImageData(0, 0, w, h).data;
  let mean = 0,
    sharp = 0,
    count = 0;
  for (let i = 4 * w + 4; i < rgba.length - 4 * w - 4; i += 12) {
    mean += rgba[i + 1];
    sharp += Math.abs(
      4 * rgba[i + 1] -
        rgba[i - 3] -
        rgba[i + 5] -
        rgba[i + 1 - 4 * w] -
        rgba[i + 1 + 4 * w],
    );
    count++;
  }
  mean /= count;
  sharp /= count;
  if (mean < 22 || mean > 241 || sharp < 0.6)
    throw Error("Hãy chụp lại ở nơi đủ sáng và lấy nét rõ hơn.");
  let poses;
  try {
    poses = await detect(image);
  } catch {
    throw Error(
      "Chưa tải được mô hình tư thế. Hãy thử lại bằng Chrome phiên bản mới.",
    );
  }
  if (poses.length !== 1)
    throw Error(
      poses.length
        ? "Phát hiện nhiều người. Hãy chọn ảnh chỉ có một người."
        : "Chưa nhận diện được phần thân trên.",
    );
  const p = poses[0];
  const point = (i) => [p[i].x * w, p[i].y * h];
  const inside = (i) =>
    p[i].x > 0.015 && p[i].x < 0.985 && p[i].y > 0.015 && p[i].y < 0.985;
  const visible = (i) => inside(i) && p[i].visibility > 0.45;
  const dist = (i, j) =>
    Math.hypot((p[i].x - p[j].x) * w, (p[i].y - p[j].y) * h);
  const body = (dist(11, 23) + dist(12, 24)) / 2;
  if (
    ![11, 12, 23, 24].every(inside) ||
    ![0, 7, 8].some(inside) ||
    ![11, 12].some(visible) ||
    ![23, 24].some(visible) ||
    body < 0.15 * h ||
    Math.min(p[7].y, p[8].y) < 0.04 ||
    p[0].y > Math.max(p[11].y, p[12].y)
  ) {
    throw Error(
      "Chụp rõ đầu, hai vai và hông. Đến gần hơn hoặc bỏ vật che khuất.",
    );
  }
  const span = dist(11, 12) / body;
  const predicted = span < 0.33 ? "Side" : p[11].x > p[12].x ? "Front" : "Back";
  if ((view === "Side" && span > 0.54) || (view !== "Side" && span < 0.22))
    throw Error(
      "Ảnh có vẻ chụp " +
        vi(predicted).toLowerCase() +
        ". Hãy kiểm tra lại góc chụp.",
    );
  const warnings = [];
  if (predicted !== view)
    warnings.push(
      "Ảnh có thể chụp " +
        vi(predicted).toLowerCase() +
        " hoặc đã bị lật ngang.",
    );
  if (sharp < 3 || mean < 48 || mean > 215)
    warnings.push("Kiểm tra ánh sáng và độ nét.");
  if (![11, 12, 23, 24].every(visible))
    warnings.push("Một số điểm mốc có thể bị che.");
  if (span >= 0.22 && span <= 0.54)
    warnings.push("Có thể người trong ảnh đang xoay chéo.");
  const side = p[11].visibility > p[12].visibility ? 0 : 1;
  const points = (
    view === "Side" ? [7 + side, 11 + side, 23 + side] : [11, 12, 23, 24]
  ).map(point);
  const tiny = document.createElement("canvas");
  tiny.width = tiny.height = 24;
  const small = tiny.getContext("2d");
  small.drawImage(image, 0, 0, 24, 24);
  const fingerprint = small
    .getImageData(0, 0, 24, 24)
    .data.filter((v, i) => i % 4 === 1);
  return {
    image,
    points,
    view,
    fingerprint,
    status: warnings.length ? "Uncertain" : "Accepted",
    reason:
      warnings.join(" ") ||
      "Đã nhận diện thân trên của một người. Hãy kiểm tra các mốc gợi ý.",
    info: { "Estimated view": predicted },
    auto: true,
  };
}
