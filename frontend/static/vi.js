const labels = {
  Camera: "Ảnh tư thế",
  "X-ray": "X-quang",
  Front: "Chính diện",
  Back: "Sau lưng",
  Side: "Nhìn nghiêng",
  Frontal: "Thẳng",
  Lateral: "Nghiêng",
  Sagittal: "Dọc (dọc giữa hoặc cạnh giữa)",
  Coronal: "Đứng ngang",
  Axial: "Cắt ngang",
  "Disc height": "Chiều cao đĩa đệm",
  "Cobb angle": "Góc Cobb",
  Distance: "Khoảng cách",
  Area: "Diện tích",
  Centerline: "Đường tâm cột sống",
  "Estimated view": "Góc chụp ước tính",
  Accepted: "Đạt kiểm tra sơ bộ",
  Uncertain: "Cần kiểm tra lại",
  Modality: "Loại phim",
  SliceThickness: "Độ dày lát cắt (mm)",
  MagneticFieldStrength: "Từ trường (T)",
  InstanceNumber: "Số thứ tự",
  KVP: "Điện áp (kV)",
  "Spine tags and visual screening agree.":
    "Thông tin DICOM phù hợp với kết quả kiểm tra ảnh cột sống.",
  "Visual match is inconclusive. Verify the spine, modality and projection.":
    "Chưa thể xác định chắc chắn. Hãy kiểm tra vùng cột sống, loại phim và hướng chụp.",
  "Possible spine image. Verify the modality and projection before marking.":
    "Ảnh có thể chứa cột sống. Hãy kiểm tra loại phim và hướng chụp trước khi đánh dấu.",
  "Image orientation conflicts with metadata. Review the projection.":
    "Hướng ảnh khác với thông tin trong tệp. Hãy kiểm tra lại hướng chụp.",
  "Visual check suggests another body region or modality. Select a clearer spine study.":
    "Ảnh có thể thuộc vùng khác hoặc loại phim khác. Hãy chọn phim cột sống rõ hơn.",
  "Maximum photo size is 16 MP.": "Độ phân giải ảnh tối đa là 16 MP.",
  "Use a grayscale spine image. For posture photos choose Camera.":
    "Hãy chọn phim cột sống thang xám. Với ảnh điện thoại, chọn Ảnh tư thế.",
  "Image too small or too uniform. Choose a clear spine image.":
    "Ảnh quá nhỏ hoặc thiếu tương phản. Hãy chọn phim rõ hơn.",
  "DICOM modality does not match the selected study.":
    "Loại phim trong tệp DICOM khác với chế độ đang chọn.",
  "Use single-frame uncompressed grayscale DICOM up to 12 MP.":
    "Chọn DICOM thang xám đơn khung, không nén, tối đa 12 MP.",
  "DICOM identifies a different anatomical region.":
    "Tệp DICOM ghi nhận vùng cơ thể khác. Hãy chọn phim cột sống.",
  "Choose MRI or X-ray, up to 20 MB per image.":
    "Chọn phim MRI hoặc X-quang, tối đa 20 MB mỗi ảnh.",
  "Cannot read this file. Use DICOM, JPEG, PNG or WebP.":
    "Không đọc được tệp. Hãy dùng DICOM, JPEG, PNG hoặc WebP.",
  "Image screening unavailable. Verify the backend model installation.":
    "Máy chủ chưa sẵn sàng kiểm tra ảnh. Hãy kiểm tra cài đặt mô hình.",
  "The analysis service is unavailable. Please retry.":
    "Máy chủ phân tích chưa phản hồi. Vui lòng thử lại.",
};
export const vi = (key) => (Object.hasOwn(labels, key) ? labels[key] : key);
export const errorLabel = (key) =>
  labels[key] ||
  "Chưa xử lý được ảnh. Kiểm tra định dạng tệp hoặc thử lại sau.";
