import { vi, errorLabel } from "./vi.js";
import { photo } from "./pose.js";
import { results, paint } from "./geometry.js";
const $ = (id) => document.getElementById(id);
const status = (text) => ($("status").textContent = text);
const canvas = $("canvas"),
  views = ["Front", "Back", "Side"];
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
const paths = { MRI: "mri", "X-ray": "x-quang", Camera: "tu-the" };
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
  $("run").disabled = false;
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
  const phone = kind === "Camera";
  $("kind").textContent = phone ? "ẢNH TƯ THẾ" : vi(kind).toUpperCase();
  $("heading").textContent = phone
    ? "Chọn đủ ba góc chụp"
    : "Chọn phim " + vi(kind) + " cột sống";
  $("guide").textContent = phone
    ? "Đứng thẳng, mặc quần áo vừa người. Giữ máy ngang, lấy trọn đầu, vai và hông. Chụp cả ba ảnh ở cùng khoảng cách."
    : "Chọn từ 1 đến 8 ảnh cột sống đã ẩn danh. Ở bước tiếp theo, hãy xác nhận hướng chụp và đánh dấu các mốc trên từng ảnh.";
  $("privacy").textContent = phone
    ? "Ảnh được xử lý ngay trên trình duyệt. JPEG, PNG hoặc WebP · Tối đa 12 MB mỗi ảnh."
    : "Ảnh được gửi đến máy chủ để xử lý tạm thời. DICOM đơn khung không nén, JPEG, PNG hoặc WebP · Tối đa 20 MB mỗi ảnh.";
  $("slots").replaceChildren();
  for (const label of phone ? views : [kind]) {
    const box = document.createElement("label");
    box.innerHTML =
      "<b>" +
      vi(label) +
      '</b><span class="pick">Chọn tệp</span><input type="file" accept="image/jpeg,image/png,image/webp' +
      (phone ? "" : ",.dcm,.dicom,.ima") +
      '"><span></span>';
    const input = box.querySelector("input");
    input.multiple = !phone;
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
  const camera = kind === "Camera";
  const inputs = Array.from($("slots").querySelectorAll("input"));
  const files = inputs.flatMap((el) => Array.from(el.files));
  if (camera ? files.length !== 3 : files.length < 1 || files.length > 8)
    return status(
      camera
        ? "Hãy chọn đủ 3 ảnh chính diện, sau lưng và nhìn nghiêng."
        : "Hãy chọn từ 1 đến 8 ảnh.",
    );
  const next = [];
  let label = "";
  $("run").disabled = true;
  inputs.forEach((input) => (input.disabled = true));
  try {
    for (const [i, file] of files.entries()) {
      if (id !== version) return;
      label = camera ? views[i] : "Ảnh " + (i + 1);
      status("Đang kiểm tra " + vi(label) + "…");
      if (!file.size || file.size > (camera ? 12 : 20) * 1e6)
        throw Error("Tệp trống hoặc vượt quá dung lượng cho phép.");
      const rec = camera ? await photo(file, label) : await medical(file);
      if (
        camera &&
        next.some(
          (a) =>
            a.fingerprint.reduce(
              (sum, v, j) => sum + Math.abs(v - rec.fingerprint[j]),
              0,
            ) /
              576 <
            3,
        )
      )
        throw Error(
          "Ảnh trùng hoặc gần giống nhau. Hãy chọn ba góc chụp khác nhau.",
        );
      next.push({
        ...rec,
        label,
        marks: [],
        bright: 100,
        contrast: 100,
        confirmed: false,
        kind,
      });
    }
    if (id !== version) return;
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
    inputs.forEach((input) => (input.disabled = false));
    if (id === version) $("run").disabled = false;
  }
};
$("replace").onclick = () => $("back").click();
$("study").onchange = () => select(+$("study").value);
function select(index) {
  s = records[index];
  draft = [];
  drag = null;
  $("state").textContent = vi(s.status);
  $("reason").textContent = vi(s.reason);
  $("metadata").textContent = [
    ...Object.entries(s.info).map(([k, v]) => vi(k) + ": " + vi(v)),
    s.spacing ? s.spacing.join(" × ") + " mm/px" : "Đơn vị đo theo pixel",
  ].join(" · ");
  const options = s.auto
    ? [s.view]
    : kind === "MRI"
      ? ["", "Sagittal", "Axial", "Coronal"]
      : ["", "Frontal", "Lateral"];
  $("view").replaceChildren(
    ...options.map((v) => new Option(vi(v) || "Chọn hướng chụp", v)),
  );
  $("view").value = s.view;
  $("view").disabled = !!s.auto;
  $("confirmText").textContent = s.auto
    ? "Tôi đã kiểm tra góc chụp và các điểm mốc."
    : "Tôi xác nhận ảnh có cột sống, đúng loại phim và hướng chụp.";
  $("bright").value = s.bright;
  $("contrast").value = s.contrast;
  $("confirm").checked = s.confirmed;
  methods();
  fit();
}
$("view").onchange = () => {
  s.view = $("view").value;
  s.marks = [];
  draft = [];
  s.confirmed = false;
  $("confirm").checked = false;
  methods();
};
$("confirm").onchange = () => {
  s.confirmed = $("confirm").checked;
  status("");
  draw();
};
const help = {
  Distance: "Chọn hai đầu đoạn thẳng cần đo.",
  Area: "Chọn các đỉnh theo thứ tự, tránh để các cạnh cắt nhau. Bấm Hoàn tất để khép vùng.",
  "Disc height":
    "Chọn hai điểm đối diện trên hai mâm tận ở hai phía của cùng một đĩa đệm.",
  "Cobb angle":
    "Trên phim thẳng tư thế đứng, chọn 2 điểm trên mâm tận trên của đốt đầu và 2 điểm trên mâm tận dưới của đốt cuối đoạn cong.",
  Centerline: "Chọn ít nhất 3 tâm đốt sống từ trên xuống, rồi bấm Hoàn tất.",
};
function methods() {
  const list = ["Distance", "Area"];
  if (!s.auto && s.view !== "Axial") list.unshift("Centerline");
  if (kind === "MRI" && s.view === "Sagittal") list.unshift("Disc height");
  if (kind === "X-ray" && s.view === "Frontal") list.unshift("Cobb angle");
  $("method").replaceChildren(...list.map((v) => new Option(vi(v), v)));
  s.method = list[0];
  setTool(s.auto ? "edit" : "mark");
}
function setTool(name) {
  tool = name;
  draft = [];
  drag = null;
  for (const id of ["edit", "pan"])
    $(id).classList.toggle("selected", name === id);
  $("help").textContent =
    name === "edit"
      ? "Kéo các điểm vàng để chỉnh mốc. Bấm Vẽ để tiếp tục đo."
      : name === "pan"
        ? "Kéo để di chuyển ảnh. Bấm Vẽ để trở về chế độ đo."
        : help[s.method];
  draw();
}
$("method").onchange = () => {
  s.method = $("method").value;
  setTool("mark");
};
$("mark").onclick = () => setTool("mark");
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
  transform = paint(ctx, s, w, h, zoom, x, y, true, draft);
  $("zoom").textContent = Math.round(zoom * 100) + "%";
  $("confirm").disabled = !s.view;
  $("tools").disabled = !s.confirmed;
  $("edit").disabled = !s.auto && !s.marks.length;
  $("finish").disabled =
    draft.length < 3 || !["Area", "Centerline"].includes(s.method);
  $("pdf").disabled =
    !!draft.length ||
    records.some((a) => !a.confirmed || (!a.auto && !a.marks.length));
  $("pdf").title =
    "Xác nhận tất cả các ảnh và hoàn thành phép đo trên từng phim.";
  $("results").replaceChildren();
  if (s.confirmed)
    for (const [name, val, desc] of results(s)) {
      const p = document.createElement("p"),
        b = document.createElement("b");
      b.textContent = name + " · " + val;
      p.append(b, desc);
      $("results").append(p);
    }
  $("progress").textContent =
    records.filter((a) => a.confirmed && (a.auto || a.marks.length)).length +
    " / " +
    records.length +
    " ảnh đã sẵn sàng. Xác nhận từng ảnh và hoàn thành các phép đo để tải báo cáo.";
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
  change(e.deltaY < 0 ? 1.15 : 1 / 1.15);
};
for (const key of ["bright", "contrast"])
  $(key).oninput = () => {
    s[key] = +$(key).value;
    draw();
  };
$("undo").onclick = () => {
  (draft.length ? draft : s.marks).pop();
  if (!s.auto && !s.marks.length && tool === "edit") setTool("mark");
  draw();
};
$("reset").onclick = () => {
  draft = [];
  s.marks = [];
  setTool("mark");
};
$("finish").onclick = () => {
  s.marks.push({ name: s.method, points: draft });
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
  if (!s.confirmed) return status("Hãy xác nhận hướng chụp trước khi đo.");
  const p = transform.local(...q);
  if (p[0] < 0 || p[0] > s.image.width || p[1] < 0 || p[1] > s.image.height)
    return;
  if (draft.length && distance(p, draft.at(-1)) < 0.1) return;
  if (s.method === "Centerline" && draft.length && p[1] <= draft.at(-1)[1])
    return status("Hãy chọn các tâm đốt sống từ trên xuống.");
  status("");
  draft.push(p);
  if (
    draft.length ===
    { "Cobb angle": 4, Distance: 2, "Disc height": 2 }[s.method]
  )
    $("finish").onclick();
  draw();
};
canvas.onpointermove = (e) => {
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
    }
    drag.p.splice(0, 2, ...p);
    if (s.auto) {
      s.corrected = true;
      s.confirmed = false;
      $("confirm").checked = false;
    }
  }
  draw();
};
canvas.onlostpointercapture = () => (drag = null);
window.addEventListener("resize", draw);
$("pdf").onclick = () => window.exportStudy(records, paint, results);

route();
