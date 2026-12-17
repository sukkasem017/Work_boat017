const $=id=>document.getElementById(id);
const loginView=$('loginView'),appView=$('appView');
let isAdmin=false, studentRecords=[
 {code:'66309010001',name:'นายณัฐวุฒิ ใจดี',dept:'เทคโนโลยีสารสนเทศ'},
 {code:'66309010002',name:'นางสาวกานต์พิชชา ดีงาม',dept:'เทคโนโลยีธุรกิจดิจิทัล'}
], editingIndex=-1;
function toast(msg){const t=$('toast');t.textContent=msg;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),2400)}
$('loginForm').addEventListener('submit',e=>{
 e.preventDefault();const username=$('studentId').value.trim(),password=$('password').value.trim();
 if(!username||!password)return;
 isAdmin=(username==='admin123'&&password==='23456');
 loginView.classList.add('hidden');appView.classList.remove('hidden');
 $('adminPanel').classList.toggle('hidden',!isAdmin);
 $('adminFileTools').classList.toggle('hidden',!isAdmin);
 $('welcomeName').textContent=isAdmin?'ผู้ดูแลระบบ':'นักศึกษา';
 $('topTitle').textContent=isAdmin?'จัดการระบบ':'ภาพรวม';
 document.querySelector('.side-label').textContent=isAdmin?'เมนูผู้ดูแลระบบ':'เมนูหลัก';
 toast(isAdmin?'เข้าสู่ระบบผู้ดูแลระบบ (โหมดตัวอย่าง)':'เข้าสู่โหมดตัวอย่างเรียบร้อย');
 renderStudents();
});
$('togglePass').onclick=()=>{const p=$('password');p.type=p.type==='password'?'text':'password';$('togglePass').textContent=p.type==='password'?'แสดง':'ซ่อน'};
$('forgot').onclick=e=>{e.preventDefault();toast('ระบบตัวอย่าง: กรุณาติดต่อผู้ดูแลระบบ')};
$('logoutBtn').onclick=()=>{appView.classList.add('hidden');loginView.classList.remove('hidden');$('password').value='';isAdmin=false};
function showPage(page){$('profilePage').classList.toggle('hidden',page!=='profile');$('filesPage').classList.toggle('hidden',page!=='files');document.querySelectorAll('.nav-item').forEach(b=>b.classList.toggle('active',b.dataset.page===page));$('topTitle').textContent=page==='profile'?(isAdmin?'จัดการข้อมูลนักศึกษา':'ภาพรวม'):'คลังเอกสาร';}
document.querySelectorAll('.nav-item').forEach(b=>b.onclick=()=>showPage(b.dataset.page));
$('editProfile').onclick=()=>{$('editModal').classList.remove('hidden');$('editName').value=$('profileName').textContent;$('editId').value=$('profileId').textContent};
$('closeModal').onclick=()=>$('editModal').classList.add('hidden');
$('saveProfile').onclick=()=>{const n=$('editName').value.trim(),id=$('editId').value.trim();if(!n||!id){toast('กรุณากรอกข้อมูลให้ครบ');return}['welcomeName','profileName','infoName'].forEach(x=>$(x).textContent=n);['profileId','infoId'].forEach(x=>$(x).textContent=id);$('editModal').classList.add('hidden');toast('บันทึกข้อมูลตัวอย่างแล้ว (ไม่ถาวร)')};
$('uploadBtn').onclick=()=>toast('ปุ่มตัวอย่าง: เชื่อม Supabase Storage ในขั้นตอนพัฒนาต่อ');
document.querySelectorAll('.tab').forEach(tab=>tab.onclick=()=>{document.querySelectorAll('.tab').forEach(t=>t.classList.remove('active'));tab.classList.add('active');const f=tab.dataset.filter;document.querySelectorAll('#fileRows tr').forEach(r=>r.style.display=(f==='all'||r.dataset.type===f)?'':'none')});
$('searchFiles').addEventListener('input',e=>{const q=e.target.value.toLowerCase();document.querySelectorAll('#fileRows tr').forEach(r=>r.style.display=r.textContent.toLowerCase().includes(q)?'':'none')});
function renderStudents(){const body=$('studentRows');body.innerHTML='';studentRecords.forEach((s,i)=>{const tr=document.createElement('tr');[s.code,s.name,s.dept].forEach(v=>{const td=document.createElement('td');td.textContent=v;tr.appendChild(td)});const status=document.createElement('td');status.innerHTML='<span class="file-status">กำลังศึกษา</span>';tr.appendChild(status);const actions=document.createElement('td');actions.innerHTML='<button class="mini-action edit-student">แก้ไข</button> <button class="mini-action danger delete-student">ลบ</button>';actions.querySelector('.edit-student').onclick=()=>openStudentModal(i);actions.querySelector('.delete-student').onclick=()=>{if(confirm('ยืนยันลบข้อมูลนักศึกษารายนี้หรือไม่?')){studentRecords.splice(i,1);renderStudents();toast('ลบข้อมูลตัวอย่างแล้ว')}};tr.appendChild(actions);body.appendChild(tr)})}
function openStudentModal(i){editingIndex=i;$('adminModalTitle').textContent=i<0?'เพิ่มข้อมูลนักศึกษา':'แก้ไขข้อมูลนักศึกษา';const s=i<0?{code:'',name:'',dept:''}:studentRecords[i];$('adminStudentCode').value=s.code;$('adminStudentName').value=s.name;$('adminStudentDept').value=s.dept;$('adminModal').classList.remove('hidden')}
$('addStudentBtn').onclick=()=>openStudentModal(-1);
$('closeAdminModal').onclick=()=>$('adminModal').classList.add('hidden');
$('saveAdminStudent').onclick=()=>{const s={code:$('adminStudentCode').value.trim(),name:$('adminStudentName').value.trim(),dept:$('adminStudentDept').value.trim()};if(!s.code||!s.name||!s.dept){toast('กรุณากรอกข้อมูลให้ครบ');return}if(editingIndex<0)studentRecords.push(s);else studentRecords[editingIndex]=s;renderStudents();$('adminModal').classList.add('hidden');toast('บันทึกข้อมูลตัวอย่างแล้ว')};
$('adminAddFile').onclick=()=>{if(!isAdmin)return;const name=prompt('ชื่อเอกสารใหม่');if(!name)return;const tr=document.createElement('tr');tr.dataset.type='other';tr.innerHTML=`<td><span class="file-icon doc">FILE</span><b></b></td><td>เอกสาร</td><td>วันนี้</td><td>ไม่ระบุ</td><td><span class="file-status">รายการตัวอย่าง</span></td><td><button class="mini-action danger">ลบ</button></td>`;tr.querySelector('b').textContent=name;tr.querySelector('button').onclick=()=>{if(confirm('ลบรายการเอกสารนี้?'))tr.remove()};$('fileRows').appendChild(tr);toast('เพิ่มรายการเอกสารตัวอย่างแล้ว')};
