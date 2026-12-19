import { exportStudy, exportTable } from "./report.js?v=7";
import { vi, errorLabel } from "./vi.js?v=7";

import { results, paint } from "./geometry.js?v=7";
const $ = (id) => document.getElementById(id);
const status = (text) => ($("status").textContent = text);
const canvas = $("canvas");
let kind,
  records = [],
  s,
  zoom = 1,
  x = 0,
  y = 0,
  tool = "mark",
  draft = [],
  transform,
  drag,
  version = 0;
const base = "/TranTrungPhong20252311M";
const paths = { MRI: "mri", "X-ray": "x-quang" };
const stageTitle = {
  start: "Trang chủ",
  intake: "Chọn ảnh",
  workspace: "Đo trên ảnh",
  instructions: "Hướng dẫn sử dụng",
};
function go(path) {
  if (location.pathname === path) return;
  history.pushState({ previous: location.pathname }, "", path);
  route();
}
function route() {
  version++;
  const [slug, step] = location.pathname.slice(base.length + 1).split("/");
  const mode = Object.keys(paths).find((k) => paths[k] === slug);
  let screen = slug === "huong-dan" ? "instructions" : "start";
  let expired = false;
  if (mode) {
    if (mode !== kind) {
      kind = mode;
      records = [];
      s = null;
      draft = [];
      setupInputs();
    }
    screen = "intake";
    if (step === "do") {
      if (s && records.length) screen = "workspace";
      else {
        expired = true;
        history.replaceState(history.state, "", base + "/" + slug);
      }
    }
  }
  const title = (mode ? vi(mode) + " · " : "") + stageTitle[screen];
  document.title = title + " | TTP";
  $("crumb").textContent = title;
  $("home").hidden = screen === "start";
  $("manual").hidden = screen === "instructions";
  $("navrow").hidden = screen === "start";
  $("back").onclick = () => {
    const target = screen === "workspace" ? base + "/" + slug : base;
    if (
      history.state?.previous &&
      (screen === "instructions" || history.state.previous === target)
    )
      history.back();
    else go(target);
  };
  for (const name of Object.keys(stageTitle)) $(name).hidden = name !== screen;
  $("run").disabled = $("series").disabled = false;
  $("slots")
    .querySelectorAll("input")
    .forEach((el) => (el.disabled = false));
  $("resume").hidden = !s;
  status(
    expired
      ? "Hãy chọn lại ảnh để bắt đầu đo. Tải lại trang sẽ kết thúc phiên đo trước."
      : "",
  );
  if (screen === "workspace") draw();
  window.scrollTo(0, 0);
}
$("home").onclick = () => go(base);
$("manual").onclick = () => go(base + "/huong-dan");
$("resume").onclick = () => go(base + "/" + paths[kind] + "/do");
window.addEventListener("popstate", route);
for (const button of document.querySelectorAll("[data-kind]")) {
  button.onclick = () => go(base + "/" + paths[button.dataset.kind]);
}
function setupInputs() {
  $("seriesRow").hidden = kind !== "MRI";
  $("series").checked = false;
  $("kind").textContent = vi(kind).toUpperCase();
  $("heading").textContent = "Chọn phim " + vi(kind) + " cột sống";
  $("guide").textContent =
    "Chọn 1–8 phim đã ẩn danh, sau đó đánh dấu các mốc trên từng ảnh.";
  $("privacy").textContent =
    "DICOM đơn khung không nén, JPEG, PNG hoặc WebP · Tối đa 20 MB mỗi ảnh. Phim được xử lý tạm thời trên máy chủ.";
  $("slots").replaceChildren();
  {
    const label = kind;
    const box = document.createElement("label");
    box.innerHTML =
      "<b>" +
      vi(label) +
      '</b><span class="pick">Chọn tệp</span><input type="file" accept="image/jpeg,image/png,image/webp' +
      ",.dcm,.dicom,.ima" +
      '"><span></span>';
    const input = box.querySelector("input");
    input.multiple = true;
    $("series").onchange = () => {
      $("guide").textContent = $("series").checked
        ? "Chọn các lát cắt thuộc một chuỗi MRI."
        : "Chọn 1–8 phim riêng lẻ.";
      input.value = "";
      input.onchange();
    };
    box.lastChild.textContent = "Chưa chọn tệp";
    input.onchange = () => {
      s = null;
      records = [];
      $("resume").hidden = true;
      box.lastChild.textContent =
        Array.from(input.files, (f) => f.name).join(", ") || "Chưa chọn tệp";
      status("");
    };
    $("slots").append(box);
  }
}
async function medical(file) {
  const form = new FormData();
  form.set("kind", kind);
  form.set("image", file);
  const response = await fetch("/api/analyze", {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(105000),
  });
  const r = await response.json().catch(() => ({}));
  if (!response.ok || !r.pixels) throw Error(errorLabel(r.detail));
  const image = new Image();
  image.src = "data:image/png;base64," + r.pixels;
  await image.decode();
  delete r.pixels;
  return { ...r, image, points: [] };
}
$("run").onclick = async () => {
  const id = ++version;

  const inputs = Array.from($("slots").querySelectorAll("input"));
  const files = inputs.flatMap((el) => Array.from(el.files));
  const stack = kind === "MRI" && $("series").checked;
  if (stack && (files.length < 2 || files.length > 48))
    return status("Chọn 2–48 tệp DICOM.");
  if (!stack && (files.length < 1 || files.length > 8))
    return status("Hãy chọn từ 1 đến 8 ảnh.");
  const next = [];
  let pixels = 0;
  let label = "";
  $("run").disabled = true;
  [$("series"), ...inputs].forEach((input) => (input.disabled = true));
  try {
    for (const [i, file] of files.entries()) {
      if (id !== version) return;
      label = "Ảnh " + (i + 1);
      status("Đang kiểm tra " + vi(label) + "…");
      if (!file.size || file.size > 20 * 1e6)
        throw Error("Tệp trống hoặc vượt quá dung lượng cho phép.");
      const rec = await medical(file);
      if (id !== version) return;
      if (
        stack &&
        (!rec.series || (next.length && rec.series.key !== next[0].series.key))
      )
        throw Error("Chỉ chọn DICOM MRI có cùng mã chuỗi.");
      pixels += rec.image.width * rec.image.height;
      if (stack && pixels > 32000000)
        throw Error(
          "Tổng kích thước vượt 32 triệu pixel. Hãy chọn ít lát hơn.",
        );
      next.push({
        ...rec,
        stack,
        source: rec.image,
        native: rec.spacing,
        level: 5,
        filter: "clahe",
        label,
        marks: [],
        showConstruction: true,
        bright: 100,
        contrast: 100,
        kind,
      });
    }
    if (id !== version) return;
    if (stack) sortSlices(next);
    records = next;
    $("study").replaceChildren(
      ...records.map((r, i) => new Option(vi(r.label), i)),
    );
    select(0);
    go(base + "/" + paths[kind] + "/do");
  } catch (e) {
    if (id === version)
      status(
        "Chưa thể xử lý · " +
          vi(label) +
          " — " +
          (e.name === "Error"
            ? e.message
            : "Không thể đọc ảnh hoặc kết nối máy chủ. Hãy thử lại."),
      );
  } finally {
    [$("series"), ...inputs].forEach((input) => (input.disabled = false));
    if (id === version) $("run").disabled = false;
  }
};
$("replace").onclick = () => $("back").click();
function select(index) {
  s = records[index];
  $("study").value = index;
  $("slices").hidden = !s.stack;
  $("slice").max = records.length;
  $("slice").value = index + 1;
  $("sliceInfo").textContent =
    index + 1 + " / " + records.length + " · " + s.order;
  $("prev").disabled = index === 0;
  $("next").disabled = index === records.length - 1;
  $("filter").value = s.filter;
  $("strength").value = s.level;
  tip();
  $("loupe").hidden = true;
  $("feedback").textContent = "";
  showOriginal = false;
  draft = [];
  drag = null;
  $("state").textContent = vi(s.status);
  $("reason").textContent = vi(s.reason);
  const options =
    kind === "MRI"
      ? ["", "Sagittal", "Axial", "Coronal"]
      : ["", "Frontal", "Lateral"];
  $("view").replaceChildren(
    ...options.map((v) => new Option(vi(v) || "Chọn hướng chụp", v)),
  );
  $("view").value = s.view;
  $("bright").value = s.bright;
  $("contrast").value = s.contrast;
  methods();
  fit();
}
$("view").onchange = () => {
  s.view = $("view").value;
  draft = [];
  methods();
  const valid = new Set([...$("method").options].map((o) => o.value));
  s.marks = s.marks.filter((m) => valid.has(m.name));
  draw();
};
const help = {
  Scale:
    "Nhập độ dài thực rồi chọn hai đầu thước trong ảnh. Dùng thước cùng mặt phẳng với vùng đo.",
  Joint:
    "Chọn hai điểm trên mâm tận dưới của đốt trên, rồi hai điểm trên mâm tận trên của đốt dưới.",
  Distance: "Chọn hai đầu đoạn thẳng cần đo.",
  Area: "Chọn các đỉnh theo thứ tự, tránh để các cạnh cắt nhau. Bấm Hoàn tất để khép vùng.",
  "Disc height":
    "Chọn hai điểm đối diện trên hai mâm tận ở hai phía của cùng một đĩa đệm.",
  "Cobb angle":
    "Trên phim thẳng tư thế đứng, chọn 2 điểm trên mâm tận trên của đốt đầu và 2 điểm trên mâm tận dưới của đốt cuối đoạn cong.",
  Centerline: "Chọn ít nhất 3 tâm đốt sống từ trên xuống, rồi bấm Hoàn tất.",
};
function methods() {
  $("orientation").textContent = s.view
    ? ""
    : kind === "MRI"
      ? "Có thể đo ngay. Chọn hướng dọc để đo chiều cao đĩa đệm."
      : "Có thể đo ngay. Chọn hướng thẳng để đo góc Cobb.";
  const list = ["Distance", "Area"];
  if (s.view && s.view !== "Axial") {
    list.unshift("Centerline");
    list.push("Joint");
  }
  if (!s.native) list.push("Scale");
  if (kind === "MRI" && s.view === "Sagittal") list.unshift("Disc height");
  if (kind === "X-ray" && s.view === "Frontal") list.unshift("Cobb angle");
  $("method").replaceChildren(...list.map((v) => new Option(vi(v), v)));
  s.method = list[0];
  setTool("mark");
}
function setTool(name) {
  tool = name;
  draft = [];
  drag = null;
  for (const id of ["edit", "pan"])
    $(id).classList.toggle("selected", name === id);
  $("help").textContent =
    name === "edit"
      ? "Kéo các điểm vàng để chỉnh mốc. Bấm lại Chỉnh mốc để tiếp tục đo."
      : name === "pan"
        ? "Kéo để di chuyển ảnh. Bấm lại Kéo ảnh để tiếp tục đo."
        : help[s.method];
  draw();
}
$("method").onchange = () => {
  s.method = $("method").value;
  setTool("mark");
};
for (const name of ["pan", "edit"])
  $(name).onclick = () => setTool(tool === name ? "mark" : name);
function draw() {
  if (!s || $("workspace").hidden) return;
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    r = devicePixelRatio || 1;
  canvas.width = w * r;
  canvas.height = h * r;
  const ctx = canvas.getContext("2d");
  ctx.scale(r, r);
  const displayed = showOriginal
    ? { ...s, image: s.source, bright: 100, contrast: 100 }
    : s;
  transform = paint(ctx, displayed, w, h, zoom, x, y, true, draft);
  $("cobbRow").hidden = ![s.method, ...s.marks.map((m) => m.name)].some((n) =>
    ["Cobb angle", "Joint"].includes(n),
  );
  $("metadata").textContent = [
    ...Object.entries(s.info).map(([k, v]) => vi(k) + ": " + vi(v)),
    s.spacing
      ? s.spacing.map((v) => Number(v.toPrecision(5))).join(" × ") + " mm/px"
      : "Đơn vị đo theo pixel",
  ].join(" · ");
  $("scaleBox").hidden = s.method !== "Scale";
  $("uncalibrate").hidden = !s.manual;
  $("scaleInfo").textContent = s.manual
    ? "Thước chuẩn · " + s.spacing[0].toPrecision(5) + " mm/px"
    : "";
  $("active").textContent = showOriginal
    ? "Đang đối chiếu ảnh gốc"
    : s.modeName || "Chưa lọc";
  $("original").classList.toggle("selected", showOriginal);
  $("original").textContent = showOriginal
    ? "Quay lại ảnh xử lý"
    : "Xem ảnh gốc";
  $("apply").disabled = !!s.busy;
  $("snap").classList.toggle("selected", !!s.snap);
  $("snap").disabled = !!s.loadingEdges;
  $("snap").textContent = s.loadingEdges ? "Đang tìm biên…" : "Hút vào biên";
  graph();
  $("construction").checked = s.showConstruction;
  $("canvas").style.cursor =
    tool === "pan" ? "grab" : tool === "edit" ? "move" : "crosshair";
  $("zoom").textContent = Math.round(zoom * 100) + "%";
  $("edit").disabled = !s.marks.length;
  $("finish").disabled =
    draft.length < 3 || !["Area", "Centerline"].includes(s.method);
  const ready = measured();
  $("pdf").disabled =
    !!draft.length ||
    !ready.length ||
    ready.length > 8 ||
    records.some((a) => a.busy) ||
    (!s.stack && ready.length !== records.length);
  $("csv").hidden = !ready.length || !!draft.length;
  $("pdf").title = "Hoàn tất các điểm đo để tải báo cáo.";
  $("results").replaceChildren();
  for (const [name, val, desc] of results(s)) {
    const p = document.createElement("p"),
      b = document.createElement("b");
    b.textContent = name + " · " + val;
    p.append(b, desc);
    $("results").append(p);
  }
  $("progress").textContent = s.stack
    ? ready.length +
      " lát đã đo · PDF tối đa 8 lát, CSV gồm tất cả lát đã đo. Cuộn để chuyển lát, Shift + cuộn để thu phóng."
    : records.filter((a) => a.marks.length).length +
      " / " +
      records.length +
      " ảnh đã sẵn sàng. Hoàn thành các phép đo để tải báo cáo.";
}
function fit() {
  zoom = 1;
  x = y = 0;
  draw();
}
function change(k) {
  zoom = Math.max(1, Math.min(10, zoom * k));
  if (zoom === 1) x = y = 0;
  draw();
}
$("plus").onclick = () => change(1.25);
$("minus").onclick = () => change(0.8);
$("fit").onclick = fit;
canvas.onwheel = (e) => {
  e.preventDefault();
  if (s.stack && !e.shiftKey) return stepSlice(Math.sign(e.deltaY));
  change(e.deltaY < 0 ? 1.15 : 1 / 1.15);
};
for (const key of ["bright", "contrast"])
  $(key).oninput = () => {
    showOriginal = false;
    s[key] = +$(key).value;
    draw();
  };
$("undo").onclick = () => {
  (draft.length ? draft : s.marks).pop();
  if (!s.marks.length && tool === "edit") setTool("mark");
  draw();
};
$("reset").onclick = () => {
  draft = [];
  s.marks = [];
  setTool("mark");
};
$("finish").onclick = () => {
  if (s.method === "Scale") {
    const mm = +$("mm").value;
    if (!(mm > 0 && mm <= 10000)) {
      draft.pop();
      note(
        "Nhập độ dài chuẩn lớn hơn 0 và tối đa 10.000 mm, sau đó chọn lại điểm cuối.",
      );
      return;
    }
    const factor = mm / distance(...draft);
    s.manual = true;
    s.spacing = [factor, factor];
    draft = [];
    recompute();
    methods();
    return;
  }
  const mark = { name: s.method, points: draft };
  s.marks.push(mark);
  if (mark.name === "Centerline") requestCurve(s, mark);
  draft = [];
  draw();
};
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
canvas.onpointerdown = (e) => {
  const q = [e.offsetX, e.offsetY];
  canvas.setPointerCapture(e.pointerId);
  if (tool === "pan") {
    drag = { origin: [e.clientX - x, e.clientY - y] };
    return;
  }
  if (tool === "edit") {
    const pts = [...s.points, ...s.marks.flatMap((a) => a.points)];
    const p = pts.sort(
      (a, b) => distance(transform.pos(a), q) - distance(transform.pos(b), q),
    )[0];
    if (p && distance(transform.pos(p), q) < 24) drag = { p };
    return;
  }
  let p = transform.local(...q);
  if (p[0] < 0 || p[0] > s.image.width || p[1] < 0 || p[1] > s.image.height)
    return;
  if (s.snap && !["Centerline", "Scale"].includes(s.method)) p = snapPoint(p);
  if (draft.length && distance(p, draft.at(-1)) < 0.1) return;
  if (s.method === "Centerline" && draft.length >= 512)
    return note("Đã đạt giới hạn 512 mốc. Bấm Hoàn tất.");
  if (s.method === "Centerline" && draft.length && p[1] <= draft.at(-1)[1])
    return status("Hãy chọn các tâm đốt sống từ trên xuống.");
  status("");
  draft.push(p);
  if (
    draft.length ===
    { Joint: 4, Scale: 2, "Cobb angle": 4, Distance: 2, "Disc height": 2 }[
      s.method
    ]
  )
    $("finish").onclick();
  draw();
};
canvas.onpointermove = (e) => {
  magnify(e);
  if (!drag) return;
  if (drag.origin) {
    x = e.clientX - drag.origin[0];
    y = e.clientY - drag.origin[1];
  } else {
    const p = transform.local(e.offsetX, e.offsetY);
    if (p[0] < 0 || p[0] > s.image.width || p[1] < 0 || p[1] > s.image.height)
      return;
    for (const m of s.marks) {
      const i = m.points.indexOf(drag.p);
      if (i < 0) continue;
      if (
        m.name === "Centerline" &&
        ((i && p[1] <= m.points[i - 1][1]) ||
          (i < m.points.length - 1 && p[1] >= m.points[i + 1][1]))
      )
        return;
      if (m.points.some((a) => a !== drag.p && distance(a, p) < 0.1)) return;
      if (m.name === "Centerline") {
        m.fit = null;
        m.ticket = null;
        drag.curve = m;
      }
    }
    drag.p.splice(0, 2, ...p);
  }
  draw();
};
canvas.onlostpointercapture = () => {
  if (drag?.curve) requestCurve(s, drag.curve);
  drag = null;
};
canvas.onpointerleave = () => {
  $("loupe").hidden = true;
};
window.addEventListener("resize", draw);
$("construction").onchange = () => {
  s.showConstruction = $("construction").checked;
  draw();
};
let showOriginal = false;
const note = (text) => ($("feedback").textContent = text);
const measured = () => records.filter((a) => a.marks.length);
function sortSlices(list) {
  const signature = (r) =>
    JSON.stringify([
      r.image.width,
      r.image.height,
      r.spacing,
      r.series.orientation,
    ]);
  if (new Set(list.map(signature)).size !== 1)
    throw Error("Các lát khác kích thước, hướng hoặc bước ảnh.");
  for (const field of ["position", "number"]) {
    const values = list.map((r) => r.series[field]);
    if (values.every(Number.isFinite) && new Set(values).size === list.length) {
      list.sort((a, b) => a.series[field] - b.series[field]);
      list.forEach((r, i) => {
        r.label = "Lát " + (i + 1);
        r.order =
          field === "position" ? "Theo vị trí DICOM" : "Theo số thứ tự DICOM";
      });
      return;
    }
  }
  throw Error("Thiếu thứ tự lát hợp lệ hoặc có tệp trùng.");
}
function stepSlice(d) {
  const index = records.indexOf(s) + d;
  if (draft.length) {
    $("slice").value = records.indexOf(s) + 1;
    return note("Hoàn tất hoặc hoàn tác các điểm trước khi chuyển lát.");
  }
  if (index >= 0 && index < records.length) select(index);
}
$("prev").onclick = () => stepSlice(-1);
$("next").onclick = () => stepSlice(1);
$("slice").oninput = () =>
  stepSlice(+$("slice").value - 1 - records.indexOf(s));
$("study").onchange = () => {
  const i = +$("study").value;
  $("study").value = records.indexOf(s);
  stepSlice(i - records.indexOf(s));
};
$("pdf").onclick = () => exportStudy(measured(), paint, results);
$("csv").onclick = () => exportTable(measured(), results);
$("png").onclick = () => {
  const link = document.createElement("a");
  link.href = canvas.toDataURL();
  link.download = "TTP-khung-anh.png";
  link.click();
};
$("original").onclick = () => {
  showOriginal = !showOriginal;
  draw();
};
$("clearFilter").onclick = () => {
  s.job = null;
  s.busy = false;
  s.image = s.source;
  s.modeName = "";
  s.bright = s.contrast = 100;
  $("bright").value = $("contrast").value = 100;
  showOriginal = false;
  note("");
  draw();
};
const tips = {
  edges: "Mức cao chỉ giữ các biên mạnh. Đường biên có thể do nhiễu.",
  local: "Tách vùng sáng và tối theo lân cận, không phân loại mô.",
  gamma: "Mức 5 giữ nguyên, dưới 5 làm sáng, trên 5 làm tối.",
  detail: "Làm nổi các vùng sáng nhỏ hơn kích thước lân cận.",
  median: "Mức 1–5 dùng cửa sổ 3×3, mức 6–10 dùng 5×5.",
  sobel: "Làm nổi vùng chuyển sáng nhanh. Mức cao tăng cường độ nét biên.",
};
function tip() {
  s.filter = $("filter").value;
  s.level = +$("strength").value;
  $("power").hidden = ["invert", "equal"].includes(s.filter);
  $("amount").textContent = s.level;
  $("tip").textContent =
    tips[s.filter] ||
    "Áp dụng trên ảnh gốc 8 bit. Dùng Xem ảnh gốc để đối chiếu.";
}
$("filter").onchange = $("strength").oninput = tip;
function offscreen(r) {
  const c = document.createElement("canvas");
  c.width = r.source.width;
  c.height = r.source.height;
  return c;
}
async function filtered(r, mode, level) {
  const c = offscreen(r),
    ctx = c.getContext("2d"),
    { width, height } = c;
  ctx.drawImage(r.source, 0, 0);
  const img = ctx.getImageData(0, 0, width, height),
    gray = new Uint8Array(width * height);
  for (let i = 0; i < gray.length; i++) gray[i] = img.data[4 * i];
  const response = await fetch(
    "/api/filter?" + new URLSearchParams({ mode, width, height, level }),
    { method: "POST", body: gray, signal: AbortSignal.timeout(90000) },
  );
  if (!response.ok) throw Error();
  const output = new Uint8Array(await response.arrayBuffer());
  if (output.length !== gray.length) throw Error();
  return { output, c, ctx, img };
}
$("apply").onclick = async () => {
  const r = s,
    job = (r.job = Symbol()),
    { filter, level } = r;
  const label =
    $("filter").selectedOptions[0].textContent +
    ($("power").hidden ? "" : " · " + level);
  r.busy = true;
  note("Đang xử lý…");
  draw();
  try {
    const { output, c, ctx, img } = await filtered(r, filter, level);
    if (job !== r.job) return;
    for (let i = 0; i < output.length; i++)
      img.data[4 * i] = img.data[4 * i + 1] = img.data[4 * i + 2] = output[i];
    ctx.putImageData(img, 0, 0);
    r.image = c;
    r.modeName = label;
    if (r === s) {
      showOriginal = false;
      note("");
    }
  } catch {
    if (r === s && job === r.job)
      note("Chưa áp dụng được bộ lọc. Kiểm tra kết nối và thử lại.");
  } finally {
    if (job === r.job) {
      r.busy = false;
      if (s === r) draw();
    }
  }
};
$("snap").onclick = async () => {
  const r = s;
  if (r.snap) {
    r.snap = false;
    note("");
    draw();
    return;
  }
  r.loadingEdges = true;
  draw();
  try {
    if (!r.edges) r.edges = (await filtered(r, "edges", 4)).output;
    r.snap = true;
    if (s === r)
      note(
        "Hút biên khi đặt mốc mới. Tắt cho đường tâm và hiệu chuẩn. Có thể chỉnh tay.",
      );
  } catch {
    if (r === s) note("Không tải được bản đồ biên.");
  } finally {
    r.loadingEdges = false;
    if (s === r) draw();
  }
};
function snapPoint(p) {
  let best = p,
    gap = 14;
  const { width, height } = s.source;
  for (
    let i = Math.max(0, Math.floor(p[0]) - 12);
    i < Math.min(width, Math.ceil(p[0]) + 13);
    i++
  )
    for (
      let j = Math.max(0, Math.floor(p[1]) - 12);
      j < Math.min(height, Math.ceil(p[1]) + 13);
      j++
    ) {
      if (!s.edges[j * width + i]) continue;
      const q = [i + 0.5, j + 0.5],
        d = distance(transform.pos(q), transform.pos(p));
      if (d < gap && distance(q, p) <= 12) {
        gap = d;
        best = q;
      }
    }
  return best;
}
$("lens").onclick = () => {
  $("lens").classList.toggle("selected");
  $("loupe").hidden = true;
};
function magnify(e) {
  if (!$("lens").classList.contains("selected")) return;
  const l = $("loupe"),
    ctx = l.getContext("2d"),
    r = canvas.width / canvas.clientWidth;
  l.hidden = false;
  l.style.right = e.offsetX > canvas.clientWidth / 2 ? "auto" : "12px";
  l.style.left = e.offsetX > canvas.clientWidth / 2 ? "12px" : "auto";
  ctx.fillStyle = "#06121a";
  ctx.fillRect(0, 0, 160, 160);
  const scale = (3 * 160) / l.clientWidth;
  ctx.drawImage(
    canvas,
    80 - e.offsetX * scale,
    80 - e.offsetY * scale,
    (canvas.width * scale) / r,
    (canvas.height * scale) / r,
  );
  ctx.fillStyle = "#ffd363";
  ctx.fillRect(71, 80, 19, 1);
  ctx.fillRect(80, 71, 1, 19);
}
function recompute() {
  for (const m of s.marks) if (m.name === "Centerline") requestCurve(s, m);
  note("");
  draw();
}
$("uncalibrate").onclick = () => {
  s.manual = false;
  s.spacing = null;
  recompute();
};
async function requestCurve(r, m) {
  const ticket = (m.ticket = Symbol());
  m.fit = null;
  m.failed = false;
  try {
    const res = await fetch("/api/curve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ points: m.points, spacing: r.spacing }),
      signal: AbortSignal.timeout(60000),
    });
    if (!res.ok) throw Error();
    const fit = await res.json();
    if (ticket === m.ticket) m.fit = fit;
  } catch {
    if (ticket === m.ticket) m.failed = true;
  }
  if (r === s) draw();
}
function latest() {
  return s.marks.findLast((m) => m.name === "Centerline");
}
$("retry").onclick = () => requestCurve(s, latest());
function graph() {
  const m = latest();
  $("graph").hidden = !m;
  if (!m) return;
  $("retry").hidden = !m.failed;
  $("plot").hidden = $("chartSave").hidden = !m.fit;
  $("graphNote").textContent = m.failed
    ? "Không tạo được đồ thị. Kiểm tra kết nối hoặc vị trí các mốc."
    : !m.fit
      ? "Đang tính đường nội suy…"
      : "Phép đo " +
        (s.marks.indexOf(m) + 1) +
        " · Lệch lớn nhất tại mốc so với trục tím: " +
        m.fit.peak.toFixed(2) +
        " " +
        m.fit.unit +
        ". Đồ thị dùng trục hồi quy. Số đo bên cạnh phim dùng đường trắng nối hai đầu.";
  if (m.fit && (!m.fit.key || $("plot").dataset.key !== m.fit.key)) {
    m.fit.key = String(performance.now());
    $("plot").dataset.key = m.fit.key;
    $("chartSave").href = $("plot").src = "data:image/png;base64," + m.fit.plot;
  }
}
route();
