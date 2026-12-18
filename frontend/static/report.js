import { vi, errorLabel } from "./vi.js";
function saveBlob(blob) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = "TTP-Spine.pdf";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
window.exportStudy = function (records, paint, results) {
  const date = new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC";
  const pages = [];
  function page(name) {
    const c = document.createElement("canvas");
    c.width = 1240;
    c.height = 1754;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 1240, 1754);
    function text(value, x, y, size = 24, ink = "#173644", width = 1100) {
      ctx.fillStyle = ink;
      ctx.font = size + "px Arial";
      ctx.fillText(value, x, y, width);
    }
    text("TTP   /   CỘT SỐNG VÀ TƯ THẾ", 68, 76, 25, "#057564");
    text(date, 846, 76, 21);
    text(name, 68, 165, 44);
    text(
      "Số đo trên ảnh phục vụ học tập. Báo cáo không dùng để chẩn đoán bệnh.",
      68,
      1688,
      21,
    );
    text(String(pages.length + 1), 1130, 1688, 22);
    pages.push(c);
    return { ctx, text };
  }
  let { text } = page("01   Tổng quan và kiểm tra chất lượng");
  text(
    "Loại ảnh: " +
      vi(records[0].kind) +
      "     •     " +
      records.length +
      " ảnh     •     Người dùng đã xác nhận hướng chụp",
    68,
    243,
  );
  records.forEach((s, i) => {
    const y = 322 + 155 * i;
    text(
      vi(s.label) + " / " + vi(s.view) + "    ·    " + vi(s.status),
      68,
      y,
      27,
      "#067567",
    );
    text(vi(s.reason), 68, y + 38, 22);
    text(
      s.image.width +
        " × " +
        s.image.height +
        " px   ·   " +
        (s.spacing
          ? "Hàng × cột: " + s.spacing.join(" × ") + " mm"
          : "Chưa có tỉ lệ quy đổi sang mm") +
        "   ·   " +
        (s.auto
          ? "Mốc tư thế tự động" + (s.corrected ? ", đã chỉnh thủ công" : "")
          : "Mốc do người dùng đánh dấu"),
      68,
      y + 76,
      22,
    );
    text(
      Object.entries(s.info)
        .map(([k, v]) => vi(k) + " " + vi(v))
        .join("    "),
      68,
      y + 108,
      20,
    );
  });
  for (let i = 0; i < records.length; i += 2) {
    const sheet = page("02   Ảnh gốc và ảnh đã đánh dấu");
    records.slice(i, i + 2).forEach((s, j) => {
      const y = 245 + 695 * j;
      sheet.text(vi(s.label) + " / " + vi(s.view), 68, y);
      sheet.text(
        "Đã đánh dấu · Độ sáng " +
          s.bright +
          "% · Tương phản " +
          s.contrast +
          "%",
        632,
        y,
        21,
      );
      for (let k = 0; k < 2; k++) {
        sheet.ctx.save();
        sheet.ctx.translate(68 + k * 565, y + 26);
        paint(sheet.ctx, s, 535, 586, 1, 0, 0, k === 1);
        sheet.ctx.restore();
      }
    });
  }
  const rows = records.flatMap((s) =>
    results(s).map((row) => [vi(s.label), ...row]),
  );
  for (let i = 0; i < rows.length; i += 16) {
    const table = page("03   Kết quả đo");
    table.text("Ảnh", 68, 255);
    table.text("Phép đo", 362, 255);
    table.text("Giá trị", 910, 255);
    rows.slice(i, i + 16).forEach(([label, name, value], j) => {
      const y = 330 + j * 80;
      table.text(label, 68, y);
      table.text(name, 362, y);
      table.text(value, 910, y, 24, "#087565");
    });
  }
  for (let i = 0; i < rows.length; i += 11) {
    const notes = page("04   Nhận xét");
    rows.slice(i, i + 11).forEach(([label, name, value, note], j) => {
      notes.text(
        label + "   /   " + name + "   ·   " + value,
        68,
        266 + j * 111,
        26,
        "#087565",
      );
      notes.text(note, 68, 309 + j * 111, 23);
    });
    notes.text(
      "Trái và phải tính theo ảnh hiển thị. Góc máy và tư thế có thể ảnh hưởng tới số đo.",
      68,
      1540,
      21,
    );
    notes.text(
      "Kết quả kiểm tra ảnh chỉ mang tính sơ bộ. Hãy kiểm tra lại các điểm mốc trước khi dùng số đo.",
      68,
      1580,
      21,
    );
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
  saveBlob(new Blob(chunks, { type: "application/pdf" }), "report.pdf");
};
