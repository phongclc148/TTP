import { vi } from "./vi.js?v=4";
const deg = (r) => (r * 180) / Math.PI;
const fmt = (n) => n.toFixed(2);
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
// Work in physical coordinates (or aspect-corrected display coordinates).
function cobb([a, b, c, d]) {
  const dir = (u, v) => Math.atan2(v[1] - u[1], v[0] - u[0]);
  const start = dir(a, b);
  const diff = dir(c, d) - start;
  const sweep = Math.atan2(Math.sin(2 * diff), Math.cos(2 * diff)) / 2;
  return { start, sweep, degrees: deg(Math.abs(sweep)) };
}

function drawCobb(ctx, points, w, h, index) {
  const [a, b, c, d] = points;
  const { start, sweep, degrees } = cobb(points);
  const end = start + sweep;
  const along = ([x, y], angle, len) => [
    x + len * Math.cos(angle),
    y + len * Math.sin(angle),
  ];
  const cross = (u, v) => u[0] * v[1] - u[1] * v[0];
  const delta = (u, v) => [u[0] - v[0], u[1] - v[1]];
  const u = delta(b, a),
    v = delta(d, c);
  const t = cross(delta(c, a), v) / cross(u, v);
  let center = [a[0] + t * u[0], a[1] + t * u[1]];
  // Only bridge the gap between each measured segment and a nearby vertex.
  const limit = Math.min(80, Math.min(w, h) * 0.15);
  function gap(p, q) {
    const len = distance(p, q);
    if (Math.max(distance(p, center), distance(q, center)) <= len) return null;
    return distance(p, center) < distance(q, center) ? p : q;
  }
  const gaps = [gap(a, b), gap(c, d)].filter(Boolean);
  const inFrame = center.every(
    (n, i) => Number.isFinite(n) && n >= 48 && n <= [w, h][i] - 48,
  ) && gaps.every(p => distance(p, center) <= limit);
  ctx.save();
  ctx.shadowColor = "#06131d";
  ctx.shadowBlur = 3;
  function dashed(p, q) {
    ctx.strokeStyle = "#fff5c0";
    ctx.lineWidth = 1.8;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.moveTo(...p);
    ctx.lineTo(...q);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (inFrame) {
    for (const endpoint of gaps) dashed(endpoint, center);
  }
  const mid = start + sweep / 2;
  let flip =
    Math.cos(mid) * (w / 2 - center[0]) + Math.sin(mid) * (h / 2 - center[1]) <
    0
      ? Math.PI
      : 0;
  if (!inFrame) {
    // Translate the lines to a shared origin so an off-screen angle stays visible.
    const left = w - 158,
      top = 8 + (((index - 1) * 144) % Math.max(1, h - 148));
    ctx.fillStyle = "rgba(7,29,43,.93)";
    ctx.fillRect(left, top, 150, 139);
    center = [left + 75, top + 56];
    flip = 0;
    for (const theta of [start, end])
      dashed(center, along(center, theta, 46));
  }
  ctx.beginPath();
  ctx.strokeStyle = "#ffba47";
  ctx.lineWidth = 3;
  ctx.arc(...center, 32, start + flip, end + flip, sweep < 0);
  ctx.stroke();
  const label = index + ". Cobb " + fmt(degrees) + "°";
  ctx.font = "bold 15px Arial";
  const width = ctx.measureText(label).width + 16;
  const anchor = inFrame
    ? along(center, mid + flip, 45 + width / 2)
    : [center[0], center[1] + 65];
  const x = Math.max(3, Math.min(w - width - 3, anchor[0] - width / 2));
  const y = Math.max(3, Math.min(h - 29, anchor[1] - 12));
  ctx.fillStyle = "#102633";
  ctx.fillRect(x, y, width, 25);
  ctx.fillStyle = "#ffce70";
  ctx.fillText(label, x + 8, y + 18);
  ctx.restore();
}
export function results(s) {
  const rows = [];
  const [dy, dx] = s.spacing || [1, 1],
    unit = s.spacing ? " mm" : " px";
  s.marks.forEach((m, i) => {
    const p = m.points.map(([x, y]) => [x * dx, y * dy]);
    const [a, b, c, d] = p;
    const name = i + 1 + ". " + vi(m.name);
    if (m.name === "Cobb angle") {
      rows.push([
        name,
        fmt(cobb(p).degrees) + "°",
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
    function drawMark(m, index) {
      const p = m.points;
      if (m.name === "Cobb angle") {
        line(p.slice(0, 2));
        line(p.slice(2));
        if (index && s.showConstruction) drawCobb(ctx, p.map(pos), w, h, index);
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
