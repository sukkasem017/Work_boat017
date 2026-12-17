/* Student Space — Supabase-connected version.
   UI/markup is unchanged; only the data layer (auth, profile, documents, admin) talks to Supabase. */
const $ = id => document.getElementById(id);
const sb = window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_PUBLISHABLE_KEY);

const loginView = $('loginView'), appView = $('appView');
const MAX_FILE = 10 * 1024 * 1024; // keep in sync with the bucket limit
const ALLOWED = {
  'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx'
};
const QUOTA = 5 * 1024 ** 3;

let me = null, isAdmin = false, profile = null;
let docs = [], students = [], editingId = null; // editingId: null = add, otherwise student uuid

/* ---------- helpers ---------- */
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 2400); }
const initial = n => (String(n || '').replace(/^(นางสาว|นาย|นาง|น\.ส\.|ด\.ช\.|ด\.ญ\.|Mr\.?|Ms\.?|Mrs\.?)\s*/i, '').trim().charAt(0) || 'น');
function fmtSize(b) {
  b = Number(b) || 0;
  if (b >= 1024 ** 3) return (b / 1024 ** 3).toFixed(1) + ' GB';
  if (b >= 1024 ** 2) return (b / 1024 ** 2).toFixed(1) + ' MB';
  if (b >= 1024) return Math.round(b / 1024) + ' KB';
  return b + ' B';
}
const fmtDate = d => new Date(d).toLocaleDateString('th-TH', { day: '2-digit', month: 'short', year: 'numeric' });
const fmtTime = d => new Date(d).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', hour12: false });
function relDate(d) {
  const x = new Date(d), n = new Date(), day = 864e5;
  const diff = Math.floor((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(x.getFullYear(), x.getMonth(), x.getDate())) / day);
  if (diff === 0) return 'วันนี้ ' + fmtTime(d);
  if (diff === 1) return 'เมื่อวาน';
  return fmtDate(d);
}
function kind(mime) { return mime === 'application/pdf' ? 'pdf' : (mime || '').startsWith('image/') ? 'image' : 'other'; }
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
async function fnError(error) {
  try { const j = await error.context.json(); if (j && j.error) return j.error; } catch (_) {}
  return error.message || 'เกิดข้อผิดพลาด';
}
async function logActivity(action, description, documentId = null) {
  await sb.from('activity_logs').insert({ owner_id: me.id, action, description, document_id: documentId });
}

/* ---------- auth ---------- */
$('loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  const username = $('studentId').value.trim(), password = $('password').value;
  if (!username || !password) return;
  const btn = e.target.querySelector('button[type=submit]'); btn.disabled = true;
  try {
    const { data: email, error: lookupErr } = await sb.rpc('login_email', { p_username: username });
    if (lookupErr || !email) throw lookupErr || new Error('lookup');
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) { toast('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง'); return; }
    // enterApp is driven by getSession/onAuthStateChange below
  } catch (_) { toast('เชื่อมต่อระบบไม่สำเร็จ กรุณาลองใหม่'); }
  finally { btn.disabled = false; }
});

async function enterApp(user) {
  if (me && me.id === user.id && !appView.classList.contains('hidden')) return;
  me = user;
  const { data: role } = await sb.from('user_roles').select('role').eq('user_id', me.id).maybeSingle();
  isAdmin = role?.role === 'admin';
  const { data: p } = await sb.from('student_profiles').select('*').eq('id', me.id).maybeSingle();
  profile = p;

  loginView.classList.add('hidden'); appView.classList.remove('hidden');
  $('adminPanel').classList.toggle('hidden', !isAdmin);
  $('adminFileTools').classList.toggle('hidden', !isAdmin);
  $('welcomeName').textContent = isAdmin ? 'ผู้ดูแลระบบ' : (profile?.full_name || 'นักศึกษา');
  $('topTitle').textContent = isAdmin ? 'จัดการระบบ' : 'ภาพรวม';
  document.querySelector('.side-label').textContent = isAdmin ? 'เมนูผู้ดูแลระบบ' : 'เมนูหลัก';
  showPage('profile');
  renderProfile();
  toast(isAdmin ? 'เข้าสู่ระบบผู้ดูแลระบบแล้ว' : 'เข้าสู่ระบบเรียบร้อย');
  await Promise.all([loadDocs(), loadActivity(), isAdmin ? loadStudents() : Promise.resolve()]);
}
function leaveApp() {
  me = null; isAdmin = false; profile = null; docs = []; students = [];
  appView.classList.add('hidden'); loginView.classList.remove('hidden');
  $('password').value = '';
}
sb.auth.onAuthStateChange((event, session) => {
  if (event === 'SIGNED_OUT') leaveApp();
  else if (event === 'SIGNED_IN' && session) setTimeout(() => enterApp(session.user), 0); // avoid awaiting supabase calls inside the callback
});
sb.auth.getSession().then(({ data }) => { if (data.session) enterApp(data.session.user); });

$('togglePass').onclick = () => { const p = $('password'); p.type = p.type === 'password' ? 'text' : 'password'; $('togglePass').textContent = p.type === 'password' ? 'แสดง' : 'ซ่อน' };
$('forgot').onclick = e => { e.preventDefault(); toast('กรุณาติดต่อผู้ดูแลระบบเพื่อรีเซ็ตรหัสผ่าน') };
$('logoutBtn').onclick = async () => { await sb.auth.signOut(); };

/* ---------- navigation ---------- */
function showPage(page) {
  $('profilePage').classList.toggle('hidden', page !== 'profile');
  $('filesPage').classList.toggle('hidden', page !== 'files');
  document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.page === page));
  $('topTitle').textContent = page === 'profile' ? (isAdmin ? 'จัดการข้อมูลนักศึกษา' : 'ภาพรวม') : 'คลังเอกสาร';
}
document.querySelectorAll('.nav-item').forEach(b => b.onclick = () => showPage(b.dataset.page));

/* ---------- profile ---------- */
function renderProfile() {
  const p = profile;
  const name = p?.full_name || (isAdmin ? 'ผู้ดูแลระบบ' : 'นักศึกษา');
  const code = p?.student_code || (isAdmin ? (me.email || '').split('@')[0] : '-');
  ['profileName', 'infoName'].forEach(x => $(x).textContent = name);
  $('welcomeName').textContent = isAdmin ? 'ผู้ดูแลระบบ' : name;
  ['profileId', 'infoId'].forEach(x => $(x).textContent = code);
  $('infoLevel').textContent = p?.education_level ? (p.education_level === 'ปวส.' ? 'ประกาศนียบัตรวิชาชีพชั้นสูง (ปวส.)' : p.education_level) : '-';
  $('infoDept').textContent = p?.department || '-';
  $('infoYear').textContent = p?.year_level || '-';
  $('infoEmail').textContent = p?.email || '-';
  $('infoPhone').textContent = p?.phone || '-';
  $('infoSchool').textContent = p?.school || '-';
  $('profileAvatar').textContent = $('miniAvatar').textContent = initial(name);
}
$('editProfile').onclick = () => {
  if (!profile) { toast('บัญชีนี้ไม่มีข้อมูลส่วนตัวให้แก้ไข'); return; }
  $('editModal').classList.remove('hidden'); $('editName').value = profile.full_name; $('editId').value = profile.student_code;
};
$('closeModal').onclick = () => $('editModal').classList.add('hidden');
$('saveProfile').onclick = async () => {
  const n = $('editName').value.trim(), id = $('editId').value.trim();
  if (!n || !id) { toast('กรุณากรอกข้อมูลให้ครบ'); return; }
  const { data, error } = await sb.from('student_profiles').update({ full_name: n, student_code: id }).eq('id', me.id).select().single();
  if (error) { toast(error.code === '23505' ? 'รหัสนักศึกษานี้ถูกใช้งานแล้ว' : 'บันทึกไม่สำเร็จ'); return; }
  profile = data; renderProfile();
  $('editModal').classList.add('hidden'); toast('บันทึกข้อมูลแล้ว');
  await logActivity('profile_edit', 'ปรับปรุงข้อมูลส่วนตัว'); loadActivity();
};

/* ---------- activity ---------- */
const ACT = {
  upload: ['อัปโหลดเอกสาร', '↑', 'mint'], download: ['ดาวน์โหลดเอกสาร', '↓', 'lavender'],
  delete: ['ลบเอกสาร', '▣', 'peach'], profile_edit: ['แก้ไขข้อมูลส่วนตัว', '✎', 'lavender']
};
async function loadActivity() {
  const { data, error } = await sb.from('activity_logs').select('*').eq('owner_id', me.id).order('created_at', { ascending: false }).limit(30);
  if (error) return;
  const logs = data || [];
  $('statLogs').innerHTML = ''; $('statLogs').append(String(logs.length).padStart(2, '0') + ' ', el('em', null, 'รายการ'));

  const panel = $('activityPanel'); panel.querySelectorAll('.activity').forEach(n => n.remove());
  if (!logs.length) { const d = el('div', 'activity'); d.append(el('div', null, 'ยังไม่มีกิจกรรม')); panel.append(d); }
  logs.slice(0, 5).forEach(l => {
    const [title, icon, color] = ACT[l.action] || [l.action, '•', 'mint'];
    const row = el('div', 'activity'), body = el('div');
    body.append(el('b', null, title), el('small', null, l.description || ''));
    row.append(el('span', 'activity-icon ' + color, icon), body, el('time', null, relDate(l.created_at)));
    panel.append(row);
  });

  const hist = $('historyPanel'); hist.querySelectorAll('.history-row').forEach(n => n.remove());
  logs.filter(l => l.action !== 'profile_edit').slice(0, 10).forEach(l => {
    const [title, icon, color] = ACT[l.action] || [l.action, '•', 'mint'];
    const row = el('div', 'history-row'), body = el('div');
    const d = new Date(l.created_at);
    body.append(el('b', null, title + ' ' + (l.description || '')),
      el('small', null, d.toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' }) + ' · ' + fmtTime(l.created_at) + ' น.'));
    row.append(el('span', 'activity-icon ' + color, icon), body, el('span', 'history-done', 'สำเร็จ'));
    hist.append(row);
  });
}

/* ---------- documents ---------- */
async function loadDocs() {
  const { data, error } = await sb.from('student_documents').select('*').order('created_at', { ascending: false });
  if (error) { toast('โหลดรายการเอกสารไม่สำเร็จ'); return; }
  docs = data || []; renderDocs();
}
function renderDocs() {
  const body = $('fileRows'); body.innerHTML = '';
  docs.forEach(d => {
    const k = kind(d.mime_type), tr = el('tr'); tr.dataset.type = k;
    const ext = (d.file_name.split('.').pop() || '').toUpperCase().slice(0, 4);
    const c1 = el('td'); c1.append(el('span', 'file-icon ' + (k === 'other' ? 'doc' : k), k === 'pdf' ? 'PDF' : k === 'image' ? (ext === 'PNG' ? 'PNG' : 'JPG') : 'DOC'), el('b', null, d.file_name));
    const typeName = k === 'pdf' ? 'PDF Document' : k === 'image' ? 'Image' : 'Word Document';
    const st = el('td'); st.append(el('span', 'file-status', 'จัดเก็บแล้ว'));
    const act = el('td');
    const dl = el('button', 'mini-action', 'ดาวน์โหลด'), rm = el('button', 'mini-action danger', 'ลบ');
    dl.onclick = () => downloadDoc(d); rm.onclick = () => deleteDoc(d);
    act.append(dl, ' ', rm);
    tr.append(c1, el('td', null, typeName), el('td', null, fmtDate(d.created_at)), el('td', null, fmtSize(d.file_size)), st, act);
    body.append(tr);
  });
  $('statDocs').innerHTML = ''; $('statDocs').append(String(docs.length).padStart(2, '0') + ' ', el('em', null, 'ไฟล์'));
  const used = docs.reduce((s, d) => s + (Number(d.file_size) || 0), 0);
  $('storageNum').innerHTML = ''; $('storageNum').append(fmtSize(used) + ' ', el('span', null, '/ 5 GB'));
  $('storageBar').style.width = Math.max(1, Math.min(100, used / QUOTA * 100)) + '%';
  $('fileCount').textContent = `แสดงเอกสาร ${docs.length} รายการ`;
  applyFilters();
}
function applyFilters() {
  const f = document.querySelector('.tab.active')?.dataset.filter || 'all', q = $('searchFiles').value.toLowerCase();
  document.querySelectorAll('#fileRows tr').forEach(r =>
    r.style.display = ((f === 'all' || r.dataset.type === f) && r.textContent.toLowerCase().includes(q)) ? '' : 'none');
}
document.querySelectorAll('.tab').forEach(tab => tab.onclick = () => {
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active')); tab.classList.add('active'); applyFilters();
});
$('searchFiles').addEventListener('input', applyFilters);

const picker = document.createElement('input');
picker.type = 'file'; picker.hidden = true; picker.accept = '.pdf,.jpg,.jpeg,.png,.doc,.docx';
document.body.append(picker);
const openPicker = () => { picker.value = ''; picker.click(); };
$('uploadBtn').onclick = openPicker;
$('adminAddFile').onclick = () => { if (isAdmin) openPicker(); };
picker.onchange = async () => {
  const file = picker.files[0]; if (!file) return;
  if (!ALLOWED[file.type]) { toast('รองรับเฉพาะไฟล์ PDF, JPG, PNG, DOC, DOCX'); return; }
  if (file.size > MAX_FILE) { toast('ไฟล์ต้องมีขนาดไม่เกิน 10 MB'); return; }
  toast('กำลังอัปโหลด...');
  const path = `${me.id}/${crypto.randomUUID()}.${ALLOWED[file.type]}`; // never reuse the original name as the path
  const up = await sb.storage.from('student-files').upload(path, file, { contentType: file.type });
  if (up.error) { toast('อัปโหลดไม่สำเร็จ'); return; }
  const { data: row, error } = await sb.from('student_documents').insert({
    owner_id: me.id, file_name: file.name, storage_path: path, mime_type: file.type, file_size: file.size,
    document_category: kind(file.type)
  }).select().single();
  if (error) { await sb.storage.from('student-files').remove([path]); toast('บันทึกรายการเอกสารไม่สำเร็จ'); return; }
  await logActivity('upload', file.name, row.id);
  toast('อัปโหลดเอกสารแล้ว'); await Promise.all([loadDocs(), loadActivity()]);
};
async function downloadDoc(d) {
  const { data, error } = await sb.storage.from('student-files').createSignedUrl(d.storage_path, 60, { download: d.file_name });
  if (error) { toast('ดาวน์โหลดไม่สำเร็จ'); return; }
  const a = document.createElement('a'); a.href = data.signedUrl; a.rel = 'noopener'; document.body.append(a); a.click(); a.remove();
  await logActivity('download', d.file_name, d.id); loadActivity();
}
async function deleteDoc(d) {
  if (!confirm('ลบรายการเอกสารนี้?')) return;
  const r = await sb.storage.from('student-files').remove([d.storage_path]);
  if (r.error) { toast('ลบไฟล์ไม่สำเร็จ'); return; }
  const { error } = await sb.from('student_documents').delete().eq('id', d.id);
  if (error) { toast('ลบรายการไม่สำเร็จ'); return; }
  await logActivity('delete', d.file_name); toast('ลบเอกสารแล้ว');
  await Promise.all([loadDocs(), loadActivity()]);
}

/* ---------- admin: students ---------- */
async function loadStudents() {
  const { data, error } = await sb.from('student_profiles').select('*').neq('id', me.id).order('student_code');
  if (error) { toast('โหลดรายชื่อนักศึกษาไม่สำเร็จ'); return; }
  students = (data || []).map(s => ({
    id: s.id, code: s.student_code, name: s.full_name, dept: s.department || '',
    level: s.education_level || '', year: s.year_level || '', email: s.email || '', phone: s.phone || '', school: s.school || ''
  }));
  renderStudents();
}
function renderStudents() {
  const body = $('studentRows'); body.innerHTML = '';
  students.forEach(s => {
    const tr = el('tr');
    [s.code, s.name, s.dept].forEach(v => tr.append(el('td', null, v)));
    const status = el('td'); status.append(el('span', 'file-status', 'กำลังศึกษา')); tr.append(status);
    const actions = el('td'), edit = el('button', 'mini-action edit-student', 'แก้ไข'), del = el('button', 'mini-action danger delete-student', 'ลบ');
    edit.onclick = () => openStudentModal(s.id);
    del.onclick = async () => {
      if (!confirm('ยืนยันลบข้อมูลนักศึกษารายนี้หรือไม่?')) return;
      const { error } = await sb.functions.invoke('admin-students', { body: { action: 'delete', id: s.id } });
      if (error) { toast(await fnError(error)); return; }
      toast('ลบข้อมูลนักศึกษาแล้ว'); loadStudents();
    };
    actions.append(edit, ' ', del); tr.append(actions); body.append(tr);
  });
}
function openStudentModal(id) {
  editingId = id;
  $('adminModalTitle').textContent = id ? 'แก้ไขข้อมูลนักศึกษา' : 'เพิ่มข้อมูลนักศึกษา';
  const s = id ? students.find(x => x.id === id) : { code: '', name: '', dept: '', level: 'ปวส.', year: '', email: '', phone: '', school: 'วิทยาลัยเทคนิคนางรอง' };
  $('adminStudentCode').value = s.code; $('adminStudentName').value = s.name; $('adminStudentDept').value = s.dept;
  $('adminStudentLevel').value = s.level; $('adminStudentYear').value = s.year; $('adminStudentEmail').value = s.email;
  $('adminStudentPhone').value = s.phone; $('adminStudentSchool').value = s.school;
  $('adminModal').classList.remove('hidden');
}
$('addStudentBtn').onclick = () => openStudentModal(null);
$('closeAdminModal').onclick = () => $('adminModal').classList.add('hidden');
$('saveAdminStudent').onclick = async () => {
  const v = id => $(id).value.trim();
  const s = {
    code: v('adminStudentCode'), name: v('adminStudentName'), dept: v('adminStudentDept'),
    level: v('adminStudentLevel'), year: v('adminStudentYear'), email: v('adminStudentEmail'),
    phone: v('adminStudentPhone'), school: v('adminStudentSchool')
  };
  if (!s.code || !s.name || !s.dept) { toast('กรุณากรอกรหัส ชื่อ และสาขาวิชาให้ครบ'); return; }
  if (s.email && !/^\S+@\S+\.\S+$/.test(s.email)) { toast('รูปแบบอีเมลไม่ถูกต้อง'); return; }
  if (editingId) {
    const { error } = await sb.from('student_profiles').update({
      student_code: s.code, full_name: s.name, department: s.dept, education_level: s.level || null,
      year_level: s.year || null, email: s.email || null, phone: s.phone || null, school: s.school || null
    }).eq('id', editingId);
    if (error) { toast(error.code === '23505' ? 'รหัสนักศึกษานี้ถูกใช้งานแล้ว' : 'บันทึกไม่สำเร็จ'); return; }
  } else {
    const password = prompt('ตั้งรหัสผ่านเริ่มต้นให้นักศึกษา (อย่างน้อย 8 ตัวอักษร)');
    if (!password) return;
    const { error } = await sb.functions.invoke('admin-students', { body: { action: 'create', ...s, password } });
    if (error) { toast(await fnError(error)); return; }
  }
  $('adminModal').classList.add('hidden'); toast('บันทึกข้อมูลแล้ว'); loadStudents();
};
