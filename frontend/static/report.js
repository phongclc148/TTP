import { vi } from "./vi.js?v=7";

const definitions = {
  "Cobb angle":
    "Góc nhỏ giữa hai đường vuông góc với hai mâm tận đã chọn (0°–90°).",
  Joint: "Góc nhỏ giữa hai mâm tận đối diện của hai đốt liền kề.",
  Centerline:
    "Độ lệch ngang lớn nhất của các tâm đốt so với đường nối hai tâm đầu và cuối.",
  "Disc height":
    "Khoảng cách giữa hai mâm tận ở vị trí đã chọn trên lát cắt dọc.",
  Distance: "Độ dài đoạn thẳng nối hai mốc.",
  Area: "Diện tích bên trong đa giác đã khoanh.",
};
function download(blob, filename) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
export function exportTable(records, results) {
  const lines = [
    ["Ảnh", "Tỷ lệ", "Hướng chụp", "Phép đo", "Kết quả", "Giải thích"],
  ];
  for (const s of records)
    for (const [name, value, note] of results(s))
      lines.push([
        s.label,
        s.manual ? "Thước chuẩn" : s.spacing ? "DICOM" : "Pixel",
        vi(s.view) || "Chưa rõ hướng",
        name,
        value,
        note,
      ]);
  const csv = lines
    .map((row) =>
      row.map((cell) => '"' + cell.replaceAll('"', '""') + '"').join(","),
    )
    .join("\r\n");
  download(
    new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }),
    "TTP-so-do.csv",
  );
}
export function exportStudy(records, paint, results) {
  const pages = [];
  const date = new Date().toLocaleString("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
  });
  const perPage =
    records.length > 4 ? Math.ceil(records.length / 2) : records.length;
  const total = Math.ceil(records.length / perPage);
  for (let start = 0; start < records.length; start += perPage) {
    const scans = records.slice(start, start + perPage);
    const page = document.createElement("canvas");
    page.width = 1240;
    page.height = 1754;
    pages.push(page);
    const ctx = page.getContext("2d");
    const ink = "#122f3f",
      teal = "#00685b",
      muted = "#415f6c";
    function box(x, y, w, h, color) {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    }
    function text(str, x, y, size = 24, color = ink, bold = false, max = 1120) {
      ctx.fillStyle = color;
      ctx.font = (bold ? "bold " : "") + size + "px Arial";
      ctx.fillText(str, x, y, max);
    }
    box(0, 0, 1240, 1754, "white");
    box(0, 0, 1240, 10, teal);
    text("TTP    /    CỘT SỐNG", 58, 70, 26, teal, true);
    text(date, 917, 70, 23, muted);
    text("Kết quả đo trên phim " + vi(records[0].kind), 58, 137, 45, ink, true);
    const types = [
      ...new Set(scans.flatMap((s) => s.marks.map((m) => m.name))),
    ];
    const legendY = 1565 - types.length * 42;
    const block = Math.floor((legendY - 195) / scans.length);
    scans.forEach((s, i) => {
      const top = 183 + block * i;
      const single = scans.length === 1;
      const iw = single ? 1124 : Math.min(500, block + 80);
      const ih = single ? Math.min(780, block - 310) : block - 25;
      ctx.save();
      ctx.translate(58, top);
      paint(ctx, s, iw, ih);
      ctx.restore();
      const left = single ? 58 : iw + 88,
        width = 1182 - left;
      const y = single ? top + ih + 44 : top + 32;
      text(
        s.label + "   ·   " + (vi(s.view) || "Chưa rõ hướng"),
        left,
        y,
        29,
        ink,
        true,
        width,
      );
      const spacing = s.spacing
        ? (s.manual ? "Chuẩn tay " : "Bước ảnh ") +
          s.spacing.map((v) => Number(v.toPrecision(5))).join(" × ") +
          " mm/px"
        : "Đo theo pixel";
      text(
        s.image.width +
          " × " +
          s.image.height +
          " px • " +
          spacing +
          " • " +
          (s.modeName || "Gốc") +
          " · Sáng/tương phản (%) " +
          s.bright +
          "/" +
          s.contrast,
        left,
        y + 36,
        22,
        muted,
        false,
        width,
      );
      const rows = results(s);
      const room = top + block - y - 65;
      const cols = rows.length > Math.floor(room / 38) ? 2 : 1;
      const step = cols === 1 ? 38 : 33;
      const capacity = Math.floor(room / step) * cols;
      const overflow = rows.length > capacity;
      const shown = overflow ? capacity - cols : rows.length;
      rows.slice(0, shown).forEach(([label, value], j) => {
        const row = Math.floor(j / cols);
        const x = left + (j % cols) * (width / cols);
        const dy = y + 55 + row * step;
        const col = width / cols;
        if (row % 2 === 0) box(x, dy, col - 3, step, "#edf6f4");
        text(
          label,
          x + 7,
          dy + step * 0.72,
          cols === 2 ? 20 : 24,
          ink,
          false,
          col * 0.62 - 10,
        );
        ctx.textAlign = "right";
        text(
          value,
          x + col - 10,
          dy + step * 0.72,
          cols === 2 ? 20 : 24,
          teal,
          true,
          col * 0.38 - 5,
        );
        ctx.textAlign = "left";
      });
      if (overflow)
        text(
          "Còn " + (rows.length - shown) + " phép đo trong bảng CSV đầy đủ.",
          left,
          y + 78 + (shown / cols) * step,
          21,
          muted,
        );
      box(58, top + block - 12, 1124, 1, "#c6d9dd");
    });
    text("Cách đọc số đo", 58, legendY + 26, 28, teal, true);
    types.forEach((key, i) => {
      const y = legendY + 73 + i * 42;
      text(vi(key), 58, y, 23, ink, true, 246);
      text(definitions[key], 320, y, 23, ink, false, 860);
    });
    text(
      "Số thứ tự trên phim khớp với từng phép đo. Đơn vị px chỉ khoảng cách theo pixel trên ảnh.",
      58,
      1640,
      21,
      muted,
    );
    text(
      "Dùng cho học tập. Số đo phụ thuộc vào vị trí mốc và góc chụp.",
      58,
      1702,
      22,
      muted,
    );
    text("Trang " + pages.length + " / " + total, 1040, 1702, 22, ink, true);
  }
  const count = pages.length;
  const chunks = [],
    offsets = [0];
  let length = 0;
  function append(value) {
    const bytes =
      typeof value === "string" ? new TextEncoder().encode(value) : value;
    chunks.push(bytes);
    length += bytes.length;
  }
  function object(id, body) {
    offsets[id] = length;
    append(id + " 0 obj\n" + body);
  }
  append("%PDF-1.4\n");
  object(1, "<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  const kids = Array.from({ length: count }, (_, i) => 3 + i * 3 + " 0 R").join(
    " ",
  );
  object(
    2,
    "<< /Type /Pages /Kids [" + kids + "] /Count " + count + " >>\nendobj\n",
  );
  for (let i = 0; i < count; i++) {
    const page = pages[i];
    const raw = atob(page.toDataURL("image/jpeg", 0.95).split(",")[1]);
    const jpeg = Uint8Array.from(raw, (c) => c.charCodeAt(0));
    const id = 3 + i * 3;
    object(
      id,
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Img " +
        (id + 2) +
        " 0 R >> >> /Contents " +
        (id + 1) +
        " 0 R >>\nendobj\n",
    );
    const paint = "q 595 0 0 842 0 0 cm /Img Do Q\n";
    object(
      id + 1,
      "<< /Length " +
        paint.length +
        " >>\nstream\n" +
        paint +
        "endstream\nendobj\n",
    );
    object(
      id + 2,
      "<< /Type /XObject /Subtype /Image /Width 1240 /Height 1754 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " +
        jpeg.length +
        " >>\nstream\n",
    );
    append(jpeg);
    append("\nendstream\nendobj\n");
  }
  const xref = length;
  append("xref\n0 " + offsets.length + "\n0000000000 65535 f \n");
  for (const offset of offsets.slice(1))
    append(String(offset).padStart(10, "0") + " 00000 n \n");
  append(
    "trailer\n<< /Size " +
      offsets.length +
      " /Root 1 0 R >>\nstartxref\n" +
      xref +
      "\n%%EOF",
  );
  download(new Blob(chunks, { type: "application/pdf" }), "TTP-ket-qua.pdf");
}
