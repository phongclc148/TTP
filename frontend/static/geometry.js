import { vi } from "./vi.js?v=7";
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

function drawCobb(ctx, points, w, h, index, joint) {
  const [a, b, c, d] = points;
  const { start, sweep, degrees } = cobb(points);
  const middle = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  const shift = ([x, y], theta, r) => [
    x + r * Math.cos(theta),
    y + r * Math.sin(theta),
  ];
  const project = (p, q, t) =>
    (p[0] - q[0]) * Math.cos(t) + (p[1] - q[1]) * Math.sin(t);
  const axes = [
    [middle(a, b), start, distance(a, b) / 2],
    [middle(c, d), start + sweep, distance(c, d) / 2],
  ];
  const mid = start + sweep / 2;
  const origin = middle(axes[0][0], axes[1][0]);
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
  // Choose a nearby vertex. Project it onto each endplate for exact right angles.
  // Prefer the side facing the concavity, without forcing the endplates to meet.
  const side =
    sweep * project(axes[1][0], axes[0][0], mid + Math.PI / 2) > 0 ? -1 : 1;
  const extra = clamp((axes[0][2] + axes[1][2]) * 0.55, 32, 70);
  const offset =
    axes.reduce(
      (sum, [p, t, r]) => sum + side * (r + extra) - project(origin, p, t),
      0,
    ) /
    (2 * Math.cos(sweep / 2));
  let center = shift(origin, mid, clamp(offset, -145, 145));
  // Leave room for the arc when the two endplates already meet nearby.
  for (let i = 1; i <= 12; i++) {
    if (
      axes.every(
        ([p, t]) => Math.abs(project(center, p, t + Math.PI / 2)) >= 46,
      )
    )
      break;
    center = shift(origin, mid, clamp(offset, -145, 145) * (1 - i / 12));
  }
  const parallel = degrees < 0.005;
  ctx.save();
  ctx.shadowColor = "#06131d";
  ctx.shadowBlur = 2;
  function stroke(path, dashed = true) {
    ctx.strokeStyle = "#fff5c0";
    ctx.lineWidth = 1.6;
    ctx.setLineDash(dashed ? [6, 4] : []);
    ctx.beginPath();
    ctx.moveTo(...path[0]);
    for (const p of path.slice(1)) ctx.lineTo(...p);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  for (const [p, t, r] of axes) {
    const u = project(center, p, t);
    const foot = shift(p, t, u);
    const normal = t + Math.PI / 2;
    const v = project(center, foot, normal);
    // Keep the measured segment solid. Extend only to the perpendicular plus a small margin.
    for (const sign of [-1, 1]) {
      stroke([
        shift(p, t, sign * r),
        shift(p, t, sign * Math.max(r + 12, sign * u + 10)),
      ]);
    }
    const toward = normal + (v < 0 ? Math.PI : 0);
    if (Math.abs(v) > 1) {
      stroke([
        foot,
        shift(foot, toward, parallel ? Math.abs(v) : Math.abs(v) + 43),
      ]);
      if (Math.abs(v) > 17) {
        const edge = shift(foot, t, u >= 0 ? -8 : 8);
        stroke([edge, shift(edge, toward, 8), shift(foot, toward, 8)], false);
      }
    }
  }
  if (!parallel) {
    const begin =
      start + Math.PI / 2 + (Math.sin(mid + Math.PI / 2) > 0 ? Math.PI : 0);
    ctx.beginPath();
    ctx.strokeStyle = "#ffba47";
    ctx.lineWidth = 3;
    ctx.arc(...center, 30, begin, begin + sweep, sweep < 0);
    ctx.stroke();
  }
  const label =
    index + (joint ? ". Liên đốt " : ". Cobb ") + fmt(degrees) + "°";
  ctx.font = "bold 15px Arial";
  const width = ctx.measureText(label).width + 16;
  let anchor = shift(center, mid, side * (width / 2 + 24));
  if (anchor[0] < width / 2 + 3 || anchor[0] > w - width / 2 - 3)
    anchor = shift(center, mid, -side * (width / 2 + 24));
  const x = clamp(anchor[0] - width / 2, 3, w - width - 3);
  const y = clamp(anchor[1] - 12, 3, h - 29);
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
    if (["Joint", "Cobb angle"].includes(m.name)) {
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
      if (["Joint", "Cobb angle"].includes(m.name)) {
        line(p.slice(0, 2));
        line(p.slice(2));
        if (index && s.showConstruction)
          drawCobb(ctx, p.map(pos), w, h, index, m.name === "Joint");
      } else if (m.fit) {
        line(m.fit.path);
        line(m.fit.axis, "#d59cff", true);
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
