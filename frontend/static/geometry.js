import { vi, errorLabel } from "./vi.js";
const deg = (r) => (r * 180) / Math.PI;
const fmt = (n) => n.toFixed(2);
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const angle = (a, b) => deg(Math.atan2(b[1] - a[1], b[0] - a[0]));
function tilt(label, a, b) {
  const v = Math.abs(deg(Math.atan2(a[1] - b[1], Math.abs(a[0] - b[0]))));
  const high = a[1] < b[1] ? a : b;
  return [
    label,
    fmt(v) + "°",
    Math.abs(a[1] - b[1]) < 1
      ? "Chênh lệch độ cao dưới một pixel."
      : (high[0] === Math.min(a[0], b[0]) ? "Bên trái ảnh" : "Bên phải ảnh") +
        " cao hơn.",
  ];
}
function vertical(label, top, base) {
  const shift = top[0] - base[0];
  return [
    label,
    fmt(deg(Math.atan2(Math.abs(shift), Math.abs(base[1] - top[1])))) + "°",
    Math.abs(shift) < 1
      ? "Độ lệch ngang dưới một pixel."
      : "Điểm trên lệch về phía " + (shift < 0 ? "trái ảnh." : "phải ảnh."),
  ];
}
export function results(s) {
  const rows = [];
  if (s.auto) {
    const [a, b, c, d] = s.points;
    if (d)
      rows.push(
        tilt("Độ nghiêng vai", a, b),
        tilt("Độ nghiêng hông", c, d),
        vertical("Độ nghiêng thân", mid(a, b), mid(c, d)),
      );
    else
      rows.push(
        vertical("Góc tai – vai", a, b),
        vertical("Độ nghiêng thân", b, c),
      );
  }
  const [dy, dx] = s.spacing || [1, 1],
    unit = s.spacing ? " mm" : " px";
  s.marks.forEach((m, i) => {
    const p = m.points.map(([x, y]) => [x * dx, y * dy]);
    const [a, b, c, d] = p;
    const name = i + 1 + ". " + vi(m.name);
    if (m.name === "Cobb angle") {
      const diff = Math.abs(angle(a, b) - angle(c, d)) % 180;
      rows.push([
        name,
        fmt(Math.min(diff, 180 - diff)) + "°",
        "Góc nhỏ giữa hai đường mâm tận đã chọn.",
      ]);
    } else if (m.name === "Centerline") {
      const last = p.at(-1);
      const offsets = p.map(
        ([x, y]) =>
          x - a[0] - ((last[0] - a[0]) * (y - a[1])) / (last[1] - a[1]),
      );
      const peak = offsets.reduce((x, y) =>
        Math.abs(x) > Math.abs(y) ? x : y,
      );
      rows.push([
        name,
        fmt(Math.abs(peak)) + unit,
        "Độ lệch ngang lớn nhất so với đường nối hai đầu tại điểm " +
          (offsets.indexOf(peak) + 1) +
          ".",
      ]);
    } else if (m.name === "Area") {
      const area = p.reduce(
        (sum, [x, y], j) =>
          sum + x * p[(j + 1) % p.length][1] - y * p[(j + 1) % p.length][0],
        0,
      );
      rows.push([
        name,
        fmt(Math.abs(area) / 2) + unit + "²",
        "Diện tích vùng đã khoanh.",
      ]);
    } else
      rows.push([
        name,
        fmt(distance(a, b)) + unit,
        "Khoảng cách giữa hai mốc đã chọn.",
      ]);
  });
  return rows;
}
export function aspect(s) {
  return s.spacing ? s.spacing[0] / s.spacing[1] : 1;
}
export function paint(
  ctx,
  s,
  w,
  h,
  z = 1,
  x = 0,
  y = 0,
  overlay = true,
  preview = [],
) {
  const sx = Math.min(w / s.image.width, h / s.image.height / aspect(s)) * z,
    sy = sx * aspect(s);
  const left = (w - sx * s.image.width) / 2 + x,
    top = (h - sy * s.image.height) / 2 + y;
  const pos = ([a, b]) => [left + a * sx, top + b * sy];
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  ctx.clip();
  ctx.fillStyle = "#06121a";
  ctx.fillRect(0, 0, w, h);
  if (overlay)
    ctx.filter = "brightness(" + s.bright + "%) contrast(" + s.contrast + "%)";
  ctx.drawImage(s.image, left, top, s.image.width * sx, s.image.height * sy);
  ctx.filter = "none";
  function line(points, color = "#55f3d5", dash = false) {
    ctx.lineWidth = 2;
    ctx.strokeStyle = color;
    ctx.setLineDash(dash ? [6, 5] : []);
    ctx.beginPath();
    points.forEach((p) => ctx.lineTo(...pos(p)));
    ctx.stroke();
    ctx.setLineDash([]);
  }
  function dot(point, label) {
    const [a, b] = pos(point);
    ctx.beginPath();
    ctx.arc(a, b, 5, 0, Math.PI * 2);
    ctx.fillStyle = "#ffd363";
    ctx.fill();
    if (label) {
      ctx.font = "bold 15px Arial";
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#102331";
      ctx.strokeText(label, a + 7, b - 6);
      ctx.fillText(label, a + 7, b - 6);
    }
  }
  if (overlay) {
    if (s.auto) {
      const [a, b, c, d] = s.points;
      const upper = d ? mid(a, b) : b,
        lower = d ? mid(c, d) : c;
      line([lower, [lower[0], upper[1]]], "white", true);
      if (d) {
        for (const [u, v] of [
          [a, b],
          [c, d],
        ]) {
          line([u, [v[0], u[1]]], "white", true);
          line([u, v]);
          line([v, [v[0], u[1]]], "#ff9063");
        }
        line([upper, lower]);
      } else line([a, b, c]);
      s.points.forEach((p) => dot(p));
    }
    function drawMark(m, index) {
      const p = m.points;
      if (m.name === "Cobb angle") {
        line(p.slice(0, 2));
        line(p.slice(2));
      } else line(m.name === "Area" && index ? [...p, p[0]] : p);
      if (m.name === "Centerline" && p.length > 1) {
        const a = p[0],
          b = p.at(-1);
        line([a, b], "white", true);
        const ref = (v) => [
          a[0] + ((b[0] - a[0]) * (v[1] - a[1])) / (b[1] - a[1]),
          v[1],
        ];
        const gap = (v) => Math.abs(v[0] - ref(v)[0]);
        const peak = p.reduce((u, v) => (gap(u) > gap(v) ? u : v));
        line([peak, ref(peak)], "#ff9063");
      }
      p.forEach((v, j) => dot(v, j === 0 && index ? String(index) : ""));
    }
    s.marks.forEach((m, i) => drawMark(m, i + 1));
    if (preview.length) drawMark({ name: s.method, points: preview }, 0);
  }
  ctx.restore();
  return { pos, local: (a, b) => [(a - left) / sx, (b - top) / sy] };
}
