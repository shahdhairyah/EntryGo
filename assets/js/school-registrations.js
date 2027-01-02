import { esc, qrSvg, passUrl } from "./core.js";

const BUCKET = "entrygo-school-records";
const MAX_FILE = 6 * 1024 * 1024;
const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

export async function mountSchoolRegistrations({ root, sb, id, active, toast, copyText }) {
  let disposed = false, busy = false, loading = false, data = null, detail = null, uploaded = [];
  const alive = () => !disposed && active() && root.isConnected;
  const $ = selector => root.querySelector("#" + selector);
  const uuid = () => crypto.randomUUID();
  const rpc = async (name, args) => {
    const result = await sb.rpc(name, args);
    if (result.error) throw result.error;
    return result.data;
  };
  const note = (message, bad = false) => {
    const element = $("sgMessage");
    if (!element) return;
    element.textContent = message || "";
    element.hidden = !message;
    element.classList.toggle("is-error", bad);
  };
  const safeName = value => String(value || "file").normalize("NFKD")
    .replace(/[^a-zA-Z0-9._-]+/g, "-").slice(-90) || "file";

  async function upload(files, group, kind, record) {
    const paths = [];
    const metadata = [];
    for (const file of Array.from(files || [])) {
      if (!ALLOWED.has(file.type)) throw Error("Only JPG, PNG, WEBP or PDF files are accepted: " + file.name);
      if (file.size > MAX_FILE) throw Error("Files must be 6 MB or smaller: " + file.name);
      const path = id + "/" + group + "/" + kind + "/" + record + "/" + uuid() + "-" + safeName(file.name);
      const result = await sb.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
      if (result.error) throw Error("Upload failed: " + result.error.message);
      uploaded.push(path);
      paths.push(path);
      metadata.push({ name: file.name, path, mime_type: file.type, size: file.size });
    }
    return { paths, metadata };
  }

  const field = (label, key, value = "", type = "text", placeholder = "") => {
    const constraints = key === "entry_capacity"
      ? ' min="1" max="2000" step="1" inputmode="numeric" required'
      : key === "school_name" ? " required" : "";
    return '<label class="sg-field"><span>' + label + '</span><input class="input" type="' + type +
      '" data-field="' + key + '" value="' + esc(value) + '" placeholder="' + esc(placeholder) +
      '"' + constraints + '></label>';
  };
  const fileField = (label, photo = false, extra = "") =>
    '<label class="sg-file-field"><span>' + label + '</span><input type="file" ' +
    (photo ? 'accept="image/jpeg,image/png,image/webp" data-photo ' :
      'multiple accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf" data-files ') +
    extra + '></label>';
  const fields = card => Object.fromEntries(Array.from(card.querySelectorAll("[data-field]"))
    .map(element => [element.dataset.field, element.value.trim()]));

  const teacherRow = number =>
    '<article class="sg-person-card" data-teacher><header><b>Teacher / coordinator ' + number +
    '</b><button type="button" data-remove>Remove</button></header><div class="sg-field-grid">' +
    field("Full name", "full_name", "", "text", "Teacher name") +
    field("Email", "email", "", "email", "teacher@school.edu") +
    field("Contact", "phone", "", "tel", "+91…") +
    field("Designation", "designation", "", "text", "Teacher / principal") +
    field("Department", "department") + field("Teacher ID", "teacher_code") +
    '</div><div class="sg-upload-grid">' + fileField("Teacher photograph", true) +
    fileField("ID / supporting documents") + '</div></article>';

  async function teacherPayload(card, group) {
    const record = uuid();
    const values = fields(card);
    const photo = card.querySelector("[data-photo]")?.files?.[0];
    const photoUpload = photo ? await upload([photo], group, "teacher", record) : { metadata: [] };
    const documents = await upload(card.querySelector("[data-files]")?.files, group, "teacher", record);
    return {
      ...values, id: record, photo_path: photoUpload.metadata[0]?.path || null,
      files: documents.metadata
    };
  }

  function lock(value) {
    busy = value;
    root.querySelectorAll("button,input,select,textarea").forEach(element => {
      if (element.type !== "search") element.disabled = value;
    });
  }

  function render() {
    root.innerHTML =
      '<div class="sg-studio"><header class="sg-hero"><div>' +
      '<a class="sg-back" href="#/e/' + esc(id) + '">← Event workspace</a>' +
      '<p class="sg-eyebrow">ENTRYGO / PRIVATE INSTITUTIONAL ACCESS</p>' +
      '<h1>School registrations<span>.</span></h1>' +
      '<p>Register school delegations, manage coordinators and issue one QR pass for the entire group.</p>' +
      '</div><div class="sg-hero-side"><span class="sg-private-mark">PRIVATE TO EVENT TEAM</span>' +
      '<button type="button" class="orbit-btn" id="sgRefresh">↻ Refresh</button></div></header>' +
      '<p class="sg-message" id="sgMessage" role="status" hidden></p>' +
      '<section class="sg-metrics" id="sgMetrics"></section>' +
      '<section class="sg-panel sg-settings"><div><p class="sg-eyebrow">REGISTRATION CONTROL</p>' +
      '<h2>School approval mode</h2><p>New groups can be held for team review or approved automatically.</p></div>' +
      '<div class="sg-setting-actions"><select class="input" id="sgMode">' +
      '<option value="manual">Manual approval</option><option value="automatic">Automatic approval</option>' +
      '</select><button type="button" class="orbit-btn orbit-primary" id="sgSaveMode">Save setting</button></div></section>' +
      '<div class="sg-layout"><section class="sg-panel"><div class="sg-section-head"><div>' +
      '<p class="sg-eyebrow">NEW DELEGATION</p><h2>Register a school group</h2>' +
      '<p>Enter the expected group size. No individual attendee details are collected.</p></div></div>' +
      '<form id="sgForm" novalidate>' +
      '<section class="sg-form-section" id="sgSchoolSection"><h3>School details</h3><div class="sg-field-grid">' +
      field("School name *", "school_name", "", "text", "School / institution name") +
      field("School email", "school_email", "", "email", "office@school.edu") +
      field("School contact number", "school_phone", "", "tel", "+91…") +
      field("City", "city") + field("District", "district") +
      field("School address", "school_address", "", "text", "Full postal address") +
      field("Representative / coordinator", "representative_name") +
      field("Representative email", "representative_email", "", "email", "coordinator@school.edu") +
      field("Representative contact", "representative_phone", "", "tel", "+91…") +
      field("Group size / total entries *", "entry_capacity", "30", "number", "Total number of people") +
      '</div><label class="sg-field"><span>Notes / special requirements</span>' +
      '<textarea class="input" data-note rows="3" maxlength="2000"></textarea></label>' +
      '<div class="sg-upload-grid">' + fileField("School documents / permission letter", false, "data-school-files") +
      '</div></section>' +
      '<section class="sg-form-section"><div class="sg-section-head"><div><h3>Teachers and coordinators</h3>' +
      '<p>Optional. Add the responsible staff for this delegation.</p></div>' +
      '<button type="button" class="orbit-btn" id="sgAddTeacher">+ Add teacher</button></div>' +
      '<div id="sgTeachers">' + teacherRow(1) + '</div></section>' +
      '<div class="sg-submit-row"><div><b>Private group pass</b>' +
      '<small>One QR code admits the registered group in a single gate action.</small></div>' +
      '<button type="submit" class="orbit-btn orbit-primary">Create school registration ↗</button></div>' +
      '</form></section>' +
      '<aside class="sg-panel"><div class="sg-section-head"><div><p class="sg-eyebrow">EVENT DELEGATIONS</p>' +
      '<h2>Registered schools</h2><p>Search and review school groups.</p></div></div>' +
      '<input id="sgSearch" class="input sg-search" type="search" placeholder="Search school, city or status">' +
      '<div id="sgGroups" class="sg-group-list">Loading…</div></aside></div>' +
      '<section id="sgDetail" class="sg-panel sg-detail" hidden></section></div>';

    $("sgRefresh").addEventListener("click", () => refresh(true));
    $("sgSaveMode").addEventListener("click", saveMode);
    $("sgSearch").addEventListener("input", groupList);
    $("sgAddTeacher").addEventListener("click", () => addTeacherRow());
    $("sgTeachers").addEventListener("click", removeTeacherRow);
    $("sgForm").addEventListener("submit", createGroup);
    $("sgGroups").addEventListener("click", openClick);
    $("sgDetail").addEventListener("click", detailClick);
  }

  function addTeacherRow() {
    const host = $("sgTeachers");
    if (host.children.length >= 50) return note("A school group can have up to 50 teachers.", true);
    host.insertAdjacentHTML("beforeend", teacherRow(host.children.length + 1));
  }

  function removeTeacherRow(event) {
    if (!event.target.closest("[data-remove]")) return;
    const card = event.target.closest("[data-teacher]");
    if (card.parentElement.children.length === 1) return note("Keep at least one teacher row, or leave it blank.", true);
    card.remove();
  }

  async function createGroup(event) {
    event.preventDefault();
    if (busy || loading) return;
    const form = $("sgForm");
    const school = fields($("sgSchoolSection"));
    school.notes = form.querySelector("[data-note]")?.value.trim() || "";
    school.entry_capacity = Number(school.entry_capacity);
    const teachers = Array.from($("sgTeachers").querySelectorAll("[data-teacher]"));
    if (!school.school_name) return note("Enter the school name.", true);
    if (!Number.isInteger(school.entry_capacity) || school.entry_capacity < 1 || school.entry_capacity > 2000) {
      return note("Choose a group size from 1 to 2,000.", true);
    }
    const teacherCards = teachers.filter(card => fields(card).full_name);
    for (let i = 0; i < teacherCards.length; i++) {
      const values = fields(teacherCards[i]);
      if (values.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) {
        return note("Check the email address for teacher " + (i + 1) + ".", true);
      }
    }

    lock(true);
    uploaded = [];
    const group = uuid();
    try {
      note("Uploading school and coordinator documents…");
      const schoolFiles = await upload(form.querySelector("[data-school-files]")?.files, group, "school", group);
      school.files = schoolFiles.metadata;
      const teacherData = [];
      for (const card of teacherCards) teacherData.push(await teacherPayload(card, group));
      const saved = await rpc("gp_school_group_create", {
        p_event: id, p_group: group, p_school: school, p_teachers: teacherData, p_students: []
      });
      if (!saved?.id || !saved.group_token) throw Error("EntryGo did not confirm this school group.");
      note(saved.status === "approved" ? "School group approved and created." : "School group submitted for approval.");
      toast("School registration created");
      form.reset();
      $("sgTeachers").innerHTML = teacherRow(1);
      await refresh();
      await openGroup(saved.id);
    } catch (error) {
      if (uploaded.length) await sb.storage.from(BUCKET).remove(uploaded).catch(() => {});
      note(error.message || "Unable to create school group.", true);
    } finally {
      lock(false);
    }
  }

  async function saveMode() {
    if (busy) return;
    lock(true);
    try {
      const mode = $("sgMode").value;
      await rpc("gp_school_settings_set", { p_event: id, p_mode: mode });
      if (data) data.approval_mode = mode;
      note("New school registrations will use " + mode + " approval.");
      toast("Approval mode saved");
    } catch (error) {
      note(error.message || "Unable to save setting.", true);
    } finally {
      lock(false);
    }
  }

  function metrics() {
    const totals = data?.totals || {};
    const items = [
      ["SCHOOLS", totals.schools], ["TEACHERS", totals.teachers],
      ["GROUP ENTRIES", totals.entries], ["CHECKED IN", totals.checked_in]
    ];
    $("sgMetrics").innerHTML = items.map(([label, value]) =>
      '<article class="sg-metric"><span>' + label + '</span><strong>' +
      Number(value || 0).toLocaleString() + '</strong><small>' + label.toLowerCase() + '</small></article>'
    ).join("");
  }

  function groupList() {
    if (!data) return;
    const query = $("sgSearch").value.trim().toLowerCase();
    const groups = (data.groups || []).filter(group =>
      [group.school_name, group.city, group.district, group.status]
        .some(value => String(value || "").toLowerCase().includes(query))
    );
    $("sgGroups").innerHTML = groups.map(group =>
      '<article class="sg-group-card"><div class="sg-group-top"><span class="sg-status ' +
      esc(group.status) + '">' + esc(group.status) + '</span><small>' +
      new Date(group.created_at).toLocaleDateString() + '</small></div><h3>' +
      esc(group.school_name) + '</h3><p>' +
      esc([group.city, group.district].filter(Boolean).join(" · ")) +
      '</p><div class="sg-group-stats"><span><b>' + Number(group.entry_capacity || 0) +
      '</b> group entries</span><span><b>' + Number(group.checked_in_count || 0) +
      '</b> admitted</span><span><b>' + Number(group.teacher_count || 0) +
      '</b> staff</span></div><button type="button" class="orbit-btn" data-open="' +
      esc(group.id) + '">Open school record ↗</button></article>'
    ).join("") || '<div class="sg-empty">No school groups found.</div>';
  }

  function fileLinks(items = [], photo = null) {
    const links = [];
    if (photo) links.push({ name: "Photograph", path: photo });
    (items || []).forEach(item => links.push(item));
    if (!links.length) return "";
    return '<div class="sg-files">' + links.map(item =>
      '<button type="button" data-path="' + esc(item.path) + '" data-name="' +
      esc(item.name || "Attachment") + '">↗ ' + esc(item.name || "Attachment") + '</button>'
    ).join("") + '</div>';
  }

  function renderDetail() {
    const host = $("sgDetail");
    if (!detail) {
      host.hidden = true;
      return;
    }
    host.hidden = false;
    const group = detail.group;
    const teachers = detail.teachers || [];
    const capacity = Number(group.entry_capacity || 0);
    const admitted = Math.min(capacity, Number(detail.admitted_count || 0));
    const scan = detail.group_scan;
    const url = passUrl(group.group_token);
    host.innerHTML =
      '<header class="sg-detail-head"><div><p class="sg-eyebrow">SCHOOL GROUP / PRIVATE PASS</p>' +
      '<h2>' + esc(group.school_name) + '</h2><p>' +
      esc([group.city, group.district].filter(Boolean).join(" · ")) + ' · ' + esc(group.status) +
      '</p></div><div class="sg-detail-actions">' +
      '<button class="orbit-btn" data-copy="' + esc(url) + '">Copy group pass link</button></div></header>' +
      '<div class="sg-detail-grid"><article class="sg-info-card"><span>GROUP QR PASS</span>' +
      '<div class="sg-qr">' + qrSvg(url, { label: "Private school group QR" }) + '</div>' +
      '<small>One QR · ' + capacity + ' total entries</small><span class="sg-status ' +
      esc(group.status) + '">' + esc(group.status) + '</span></article>' +
      '<article class="sg-info-card sg-school-info"><span>SCHOOL INFORMATION</span><dl>' +
      [["School email", group.school_email], ["School contact", group.school_phone],
       ["Address", group.school_address], ["Coordinator", group.representative_name],
       ["Coordinator email", group.representative_email],
       ["Coordinator contact", group.representative_phone], ["Notes", group.notes]]
        .map(([label, value]) => '<div><dt>' + label + '</dt><dd>' + esc(value || "—") + '</dd></div>').join("") +
      '</dl>' + fileLinks(group.files) + '</article></div>' +
      '<section class="sg-admission-card"><div><p class="sg-eyebrow">GROUP ADMISSION</p>' +
      '<h3>' + admitted.toLocaleString() + ' / ' + capacity.toLocaleString() + ' entries admitted</h3>' +
      '<p>' + (admitted >= capacity ? "This school group has been admitted." :
        "The gate team can admit the entire remaining group with one QR scan.") + '</p>' +
      (scan?.scanned_at ? '<small>Admitted at ' + esc(new Date(scan.scanned_at).toLocaleString()) +
        ' · ' + esc(scan.gate || "Gate") + '</small>' : '') +
      '</div><span class="sg-admission-state ' + (admitted >= capacity ? "complete" : "waiting") + '">' +
      (admitted >= capacity ? "ADMITTED" : "AWAITING GATE") + '</span></section>' +
      '<div class="sg-section-head"><div><p class="sg-eyebrow">RESPONSIBLE STAFF</p><h3>Teachers & coordinators (' +
      teachers.length + ')</h3></div><button class="orbit-btn" data-add-teacher>+ Add teacher</button></div>' +
      '<div class="sg-record-grid">' + teachers.map(teacher =>
        '<article class="sg-record-card"><b>' + esc(teacher.full_name) + '</b><p>' +
        esc(teacher.designation || "Teacher") + ' · ' + esc(teacher.department || "") +
        '</p><small>' + esc(teacher.email || "") + ' · ' + esc(teacher.phone || "") +
        '</small>' + fileLinks(teacher.files, teacher.photo_path) + '</article>'
      ).join("") + '</div>' +
      '<footer class="sg-detail-footer">' +
      (group.status === "pending" ? '<button class="orbit-btn orbit-primary" data-approve>Approve school group</button>' : '') +
      (group.status === "approved" ? '<button class="orbit-btn sg-danger" data-reject>Reject / suspend group</button>' : '') +
      '<button class="orbit-btn" data-close>Close</button></footer>' +
      '<section id="sgAddRecord" class="sg-add-record" hidden></section>';
  }

  async function openGroup(groupId) {
    detail = await rpc("gp_school_group_detail", { p_event: id, p_group: groupId });
    if (alive()) {
      groupList();
      renderDetail();
    }
  }

  async function openClick(event) {
    const button = event.target.closest("[data-open]");
    if (!button) return;
    try {
      await openGroup(button.dataset.open);
    } catch (error) {
      note(error.message || "Unable to open school record.", true);
    }
  }

  async function detailClick(event) {
    const button = event.target.closest("button");
    if (!button || busy) return;
    if (button.hasAttribute("data-close")) {
      detail = null;
      renderDetail();
      return;
    }
    if (button.dataset.copy) {
      toast(await copyText(button.dataset.copy) ? "Group pass link copied" : "Copy failed");
      return;
    }
    if (button.dataset.path) {
      const result = await sb.storage.from(BUCKET).createSignedUrl(button.dataset.path, 300);
      if (result.error || !result.data?.signedUrl) {
        note(result.error?.message || "Unable to open document.", true);
        return;
      }
      window.open(result.data.signedUrl, "_blank", "noopener");
      return;
    }
    if (button.hasAttribute("data-approve") || button.hasAttribute("data-reject")) {
      const groupId = detail.group.id;
      const status = button.hasAttribute("data-approve") ? "approved" : "rejected";
      lock(true);
      try {
        await rpc("gp_school_group_status", { p_event: id, p_group: groupId, p_status: status });
        note("School group " + status + ".");
        toast("School group " + status);
        await refresh();
        await openGroup(groupId);
      } catch (error) {
        note(error.message || "Unable to update approval.", true);
      } finally {
        lock(false);
      }
      return;
    }
    if (button.hasAttribute("data-add-teacher")) addTeacher();
  }

  function addTeacher() {
    const host = $("sgAddRecord");
    host.hidden = false;
    host.innerHTML =
      '<div class="sg-section-head"><h3>Add teacher / coordinator</h3>' +
      '<button type="button" data-cancel>Close</button></div><form id="sgExtra">' +
      '<div class="sg-field-grid">' + field("Full name *", "full_name") +
      field("Email", "email", "", "email") + field("Contact", "phone", "", "tel") +
      field("Designation", "designation") + field("Department", "department") +
      field("Teacher ID", "teacher_code") + '</div><div class="sg-upload-grid">' +
      fileField("Teacher photograph", true) + fileField("Supporting documents") +
      '</div><button class="orbit-btn orbit-primary" type="submit">Save teacher</button></form>';
    host.querySelector("[data-cancel]").addEventListener("click", () => host.hidden = true);
    host.querySelector("#sgExtra").addEventListener("submit", saveTeacher);
  }

  async function saveTeacher(event) {
    event.preventDefault();
    if (busy || !detail) return;
    const form = event.currentTarget;
    const values = fields(form);
    if (!values.full_name) return note("Enter the teacher name.", true);
    if (values.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) {
      return note("Check the teacher email address.", true);
    }
    lock(true);
    uploaded = [];
    try {
      const record = uuid();
      const groupId = detail.group.id;
      const photo = form.querySelector("[data-photo]")?.files?.[0];
      const photoUpload = photo ? await upload([photo], groupId, "teacher", record) : { metadata: [] };
      const documents = await upload(form.querySelector("[data-files]")?.files, groupId, "teacher", record);
      const payload = {
        ...values, id: record, photo_path: photoUpload.metadata[0]?.path || null,
        files: documents.metadata
      };
      await rpc("gp_school_teacher_add", { p_event: id, p_group: groupId, p_teacher: payload });
      $("sgAddRecord").hidden = true;
      await refresh();
      await openGroup(groupId);
      note("Teacher added.");
    } catch (error) {
      if (uploaded.length) await sb.storage.from(BUCKET).remove(uploaded).catch(() => {});
      note(error.message || "Unable to add teacher.", true);
    } finally {
      lock(false);
    }
  }

  async function refresh(show = false) {
    if (loading || !alive()) return;
    loading = true;
    try {
      data = await rpc("gp_school_group_list", { p_event: id });
      if (!alive()) return;
      $("sgMode").value = data.approval_mode || "manual";
      metrics();
      groupList();
      if (show) note("School records refreshed.");
    } catch (error) {
      note(error.message || "Unable to load school records. Apply the school registration migration.", true);
    } finally {
      loading = false;
    }
  }

  render();
  await refresh();
  return () => { disposed = true; };
}