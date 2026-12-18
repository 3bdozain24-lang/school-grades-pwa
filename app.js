const SUPABASE_URL = 'https://svgprixyrtpprmskazcm.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InN2Z3ByaXh5cnRwcHJtc2themNtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc2MTY3MDUsImV4cCI6MjExMzE5MjcwNX0.KzrTkr8Ydl_0fqDMxlTAnZOoFaSvQMCxVMl0AdWD-yY';
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

let currentUser = JSON.parse(localStorage.getItem('school_user') || 'null');
let activeAssignments = [];
let allClassesCache = [];

// تعبئة قائمة الأسابيع (1 إلى 18) وتاريخ اليوم
const weekNames = [
  'الأسبوع الأول', 'الأسبوع الثاني', 'الأسبوع الثالث', 'الأسبوع الرابع',
  'الأسبوع الخامس', 'الأسبوع السادس', 'الأسبوع السابع', 'الأسبوع الثامن',
  'الأسبوع التاسع', 'الأسبوع العاشر', 'الأسبوع الحادي عشر', 'الأسبوع الثاني عشر',
  'الأسبوع الثالث عشر', 'الأسبوع الرابع عشر', 'الأسبوع الخامس عشر', 'الأسبوع السادس عشر',
  'الأسبوع السابع عشر', 'الأسبوع الثامن عشر'
];
const selWeek = document.getElementById('select-week');
const repWeek = document.getElementById('rep-week');
weekNames.forEach((w, idx) => {
  selWeek.innerHTML += `<option value="${idx + 1}">${w} (${idx + 1})</option>`;
  repWeek.innerHTML += `<option value="${idx + 1}">${w}</option>`;
});
document.getElementById('attendance-date').valueAsDate = new Date();

// ==================== 1. تسجيل الدخول والخروج ====================
document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const username = document.getElementById('login-username').value.trim();
  const password = document.getElementById('login-password').value.trim();
  const errEl = document.getElementById('login-error');
  errEl.textContent = '';

  const { data, error } = await sb
    .from('app_users')
    .select('*')
    .eq('username', username)
    .eq('password', password)
    .eq('is_active', true)
    .single();

  if (error || !data) {
    errEl.textContent = 'بيانات الدخول غير صحيحة أو الحساب موقوف';
    return;
  }

  currentUser = data;
  localStorage.setItem('school_user', JSON.stringify(data));
  initApp();
});

document.getElementById('logout-btn').addEventListener('click', () => {
  localStorage.removeItem('school_user');
  location.reload();
});

// ==================== 2. تهيئة الواجهة وعزل الصلاحيات ====================
async function initApp() {
  if (!currentUser) return;
  document.getElementById('login-screen').classList.remove('active');
  document.getElementById('app-screen').classList.add('active');

  document.getElementById('user-greeting').textContent = `أهلاً، ${currentUser.full_name}`;
  const isAdmin = currentUser.role === 'admin';
  document.getElementById('user-role-badge').textContent = isAdmin ? 'مدير النظام (Admin)' : 'حساب معلم (فصولي وموادي فقط)';

  const nav = document.getElementById('main-nav');
  if (isAdmin) {
    nav.innerHTML = `
      <button class="active" onclick="switchTab('tab-grading', this)">📝 الرصد والغياب</button>
      <button onclick="switchTab('tab-reports', this)">📊 استخراج الشيتات</button>
      <button onclick="switchTab('tab-admin-setup', this)">🏫 الفصول والطلاب</button>
      <button onclick="switchTab('tab-teachers', this)">🔑 المدرسين والصلاحيات</button>
    `;
    await loadAdminData();
  } else {
    // إخفاء وحذف تبويبات الأدمن تماماً من واجهة المدرس
    nav.innerHTML = `<button class="active" onclick="switchTab('tab-grading', this)">📝 رصد درجاتي والغياب</button>`;
    document.getElementById('tab-reports')?.remove();
    document.getElementById('tab-admin-setup')?.remove();
    document.getElementById('tab-teachers')?.remove();

    // تطبيق الصلاحيات المرنة للمدرس
    if (currentUser.can_grade === false) document.getElementById('btn-mode-scores')?.classList.add('hidden');
    if (currentUser.can_exams === false) document.getElementById('btn-mode-exams')?.classList.add('hidden');
    if (currentUser.can_attendance === false) document.getElementById('btn-mode-attendance')?.classList.add('hidden');
  }

  await loadUserAssignments();
}

window.switchTab = function(tabId, btn) {
  document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
  document.querySelectorAll('#main-nav button').forEach(b => b.classList.remove('active'));
  const target = document.getElementById(tabId);
  if (target) target.classList.add('active');
  if (btn) btn.classList.add('active');
};

// ==================== 3. تحميل الفصول والمواد حسب الدور ====================
async function loadUserAssignments() {
  const select = document.getElementById('select-assignment');
  select.innerHTML = '';

  if (currentUser.role === 'admin') {
    const { data: classes } = await sb.from('classes').select('id, name, level_id, levels(name, stage)');
    const { data: subjects } = await sb.from('subjects').select('id, name, level_id');
    activeAssignments = [];
    (classes || []).forEach(c => {
      (subjects || []).filter(s => s.level_id === c.level_id).forEach(s => {
        activeAssignments.push({
          class_id: c.id,
          subject_id: s.id,
          stage: c.levels.stage,
          label: `${c.levels.stage} - ${c.levels.name} | فصل (${c.name}) - مادة: ${s.name}`
        });
      });
    });
  } else {
    const { data } = await sb
      .from('teacher_permissions')
      .select('class_id, subject_id, classes(name, levels(name, stage)), subjects(name)')
      .eq('teacher_id', currentUser.id);

    activeAssignments = (data || []).map(item => ({
      class_id: item.class_id,
      subject_id: item.subject_id,
      stage: item.classes.levels.stage,
      label: `${item.classes.levels.stage} - ${item.classes.levels.name} | فصل (${item.classes.name}) - مادة: ${item.subjects.name}`
    }));
  }

  if (activeAssignments.length === 0) {
    select.innerHTML = '<option value="">لا توجد فصول مخصصة لك حالياً</option>';
    document.getElementById('scores-tbody').innerHTML = '';
    return;
  }

  activeAssignments.forEach((a, idx) => {
    select.innerHTML += `<option value="${idx}">${a.label}</option>`;
  });

  loadClassStudentsAndData();
}

document.getElementById('select-assignment').addEventListener('change', loadClassStudentsAndData);
document.getElementById('select-week').addEventListener('change', loadClassStudentsAndData);
document.getElementById('attendance-date').addEventListener('change', loadClassStudentsAndData);

function setSubPanel(panelId, btnId) {
  ['scores-panel', 'exams-panel', 'attendance-panel'].forEach(id => document.getElementById(id).classList.add('hidden'));
  ['btn-mode-scores', 'btn-mode-exams', 'btn-mode-attendance'].forEach(id => {
    const b = document.getElementById(id);
    b.classList.remove('btn-primary');
    b.classList.add('btn-outline');
  });
  document.getElementById(panelId).classList.remove('hidden');
  const activeBtn = document.getElementById(btnId);
  activeBtn.classList.remove('btn-outline');
  activeBtn.classList.add('btn-primary');
}
document.getElementById('btn-mode-scores').addEventListener('click', () => setSubPanel('scores-panel', 'btn-mode-scores'));
document.getElementById('btn-mode-exams').addEventListener('click', () => setSubPanel('exams-panel', 'btn-mode-exams'));
document.getElementById('btn-mode-attendance').addEventListener('click', () => setSubPanel('attendance-panel', 'btn-mode-attendance'));

// ==================== 4. عرض الطلاب ورصد الدرجات الأسبوعية ====================
async function loadClassStudentsAndData() {
  const idx = document.getElementById('select-assignment').value;
  if (idx === '' || !activeAssignments[idx]) return;

  const { class_id, subject_id, stage } = activeAssignments[idx];
  const weekNum = Number(document.getElementById('select-week').value);
  const attDate = document.getElementById('attendance-date').value;
  const isPrimary = stage === 'ابتدائي';

  document.getElementById('weekly-panel-title').textContent = `رصد درجات ${weekNames[weekNum - 1]}`;
  document.getElementById('stage-max-hint').textContent = isPrimary
    ? 'توزيع المرحلة الابتدائية: كراسة الواجب (5) + التقييم الأسبوعي (10) + واجب منزلي (5) + المواظبة (5) = المجموع (25)'
    : 'توزيع المرحلة الإعدادية: كراسة الواجب (10) + التقييم الأسبوعي (20) + المواظبة (10) = المجموع (40)';

  document.getElementById('scores-thead').innerHTML = isPrimary
    ? `<tr><th>م</th><th>اسم الطالب</th><th>ك الواجب (5)</th><th>ت أسبوعي (10)</th><th>واجب منزلي (5)</th><th>المواظبة (5)</th><th>المجموع (25)</th></tr>`
    : `<tr><th>م</th><th>اسم الطالب</th><th>ك الواجب (10)</th><th>ت أسبوعي (20)</th><th>المواظبة (10)</th><th>المجموع (40)</th></tr>`;

  const { data: students } = await sb.from('students').select('*').eq('class_id', class_id).order('full_name');
  const { data: scores } = await sb.from('year_scores').select('*').eq('subject_id', subject_id).eq('week_number', weekNum);
  const { data: exams } = await sb.from('monthly_exams').select('*').eq('subject_id', subject_id);
  const { data: atts } = await sb.from('attendance_logs').select('*').eq('class_id', class_id).eq('subject_id', subject_id).eq('attendance_date', attDate);

  const scoreMap = Object.fromEntries((scores || []).map(s => [s.student_id, s]));
  const examMap = Object.fromEntries((exams || []).map(e => [e.student_id, e]));
  const attMap = Object.fromEntries((atts || []).map(a => [a.student_id, a.status]));

  const scoresTbody = document.getElementById('scores-tbody');
  const examsTbody = document.getElementById('exams-tbody');
  const attTbody = document.getElementById('attendance-tbody');
  scoresTbody.innerHTML = '';
  examsTbody.innerHTML = '';
  attTbody.innerHTML = '';

  (students || []).forEach((st, i) => {
    const sc = scoreMap[st.id] || { homework_book: 0, weekly_eval: 0, home_assignment: 0, attendance_score: 0 };
    const total = Number(sc.homework_book) + Number(sc.weekly_eval) + (isPrimary ? Number(sc.home_assignment) : 0) + Number(sc.attendance_score);

    scoresTbody.innerHTML += isPrimary
      ? `<tr data-student-id="${st.id}">
          <td>${i + 1}</td>
          <td>${st.full_name}</td>
          <td><input type="number" step="0.5" max="5" class="score-inp hb" value="${sc.homework_book}" oninput="calcRowTotal(this, true)" /></td>
          <td><input type="number" step="0.5" max="10" class="score-inp we" value="${sc.weekly_eval}" oninput="calcRowTotal(this, true)" /></td>
          <td><input type="number" step="0.5" max="5" class="score-inp ha" value="${sc.home_assignment}" oninput="calcRowTotal(this, true)" /></td>
          <td><input type="number" step="0.5" max="5" class="score-inp at" value="${sc.attendance_score}" oninput="calcRowTotal(this, true)" /></td>
          <td class="row-total" style="font-weight:bold;color:#1e3a8a">${total}</td>
        </tr>`
      : `<tr data-student-id="${st.id}">
          <td>${i + 1}</td>
          <td>${st.full_name}</td>
          <td><input type="number" step="0.5" max="10" class="score-inp hb" value="${sc.homework_book}" oninput="calcRowTotal(this, false)" /></td>
          <td><input type="number" step="0.5" max="20" class="score-inp we" value="${sc.weekly_eval}" oninput="calcRowTotal(this, false)" /></td>
          <td><input type="number" step="0.5" max="10" class="score-inp at" value="${sc.attendance_score}" oninput="calcRowTotal(this, false)" /></td>
          <td class="row-total" style="font-weight:bold;color:#1e3a8a">${total}</td>
        </tr>`;

    const ex = examMap[st.id] || { exam_1: 0, exam_2: 0 };
    examsTbody.innerHTML += `
      <tr data-student-id="${st.id}">
        <td>${i + 1}</td>
        <td>${st.full_name}</td>
        <td><input type="number" step="0.5" max="15" class="score-inp ex1" value="${ex.exam_1}" oninput="calcExamTotal(this)" /></td>
        <td><input type="number" step="0.5" max="15" class="score-inp ex2" value="${ex.exam_2}" oninput="calcExamTotal(this)" /></td>
        <td class="ex-total" style="font-weight:bold;color:#15803d">${Number(ex.exam_1) + Number(ex.exam_2)}</td>
      </tr>`;

    const status = attMap[st.id] || 'حاضر';
    attTbody.innerHTML += `
      <tr data-student-id="${st.id}">
        <td>${i + 1}</td>
        <td>${st.full_name}</td>
        <td>
          <select class="att-select ${status === 'حاضر' ? 'att-present' : 'att-absent'}" onchange="this.className='att-select '+(this.value==='حاضر'?'att-present':'att-absent')">
            <option value="حاضر" ${status === 'حاضر' ? 'selected' : ''}>حاضر</option>
            <option value="غائب" ${status === 'غائب' ? 'selected' : ''}>غائب</option>
            <option value="بعذر" ${status === 'بعذر' ? 'selected' : ''}>بعذر</option>
          </select>
        </td>
      </tr>`;
  });
}

window.calcRowTotal = function(inp, isPrimary) {
  const tr = inp.closest('tr');
  const hb = Number(tr.querySelector('.hb').value || 0);
  const we = Number(tr.querySelector('.we').value || 0);
  const ha = isPrimary ? Number(tr.querySelector('.ha').value || 0) : 0;
  const at = Number(tr.querySelector('.at').value || 0);
  tr.querySelector('.row-total').textContent = hb + we + ha + at;
};

window.calcExamTotal = function(inp) {
  const tr = inp.closest('tr');
  const e1 = Number(tr.querySelector('.ex1').value || 0);
  const e2 = Number(tr.querySelector('.ex2').value || 0);
  tr.querySelector('.ex-total').textContent = e1 + e2;
};

// حفظ درجات الأسبوع
document.getElementById('save-all-scores').addEventListener('click', async () => {
  const idx = document.getElementById('select-assignment').value;
  if (idx === '') return;
  const { subject_id, stage } = activeAssignments[idx];
  const week_number = Number(document.getElementById('select-week').value);
  const isPrimary = stage === 'ابتدائي';

  const rows = document.querySelectorAll('#scores-tbody tr');
  const payload = Array.from(rows).map(tr => ({
    student_id: tr.dataset.studentId,
    subject_id,
    week_number,
    homework_book: Number(tr.querySelector('.hb').value || 0),
    weekly_eval: Number(tr.querySelector('.we').value || 0),
    home_assignment: isPrimary ? Number(tr.querySelector('.ha').value || 0) : 0,
    attendance_score: Number(tr.querySelector('.at').value || 0),
    updated_by: currentUser.id
  }));

  const { error } = await sb.from('year_scores').upsert(payload, { onConflict: 'student_id,subject_id,week_number' });
  alert(error ? 'خطأ: ' + error.message : `✅ تم حفظ درجات ${weekNames[week_number - 1]} بنجاح!`);
});

// حفظ اختبارات الشهور
document.getElementById('save-all-exams').addEventListener('click', async () => {
  const idx = document.getElementById('select-assignment').value;
  if (idx === '') return;
  const { subject_id } = activeAssignments[idx];

  const rows = document.querySelectorAll('#exams-tbody tr');
  const payload = Array.from(rows).map(tr => ({
    student_id: tr.dataset.studentId,
    subject_id,
    exam_1: Number(tr.querySelector('.ex1').value || 0),
    exam_2: Number(tr.querySelector('.ex2').value || 0),
    updated_by: currentUser.id
  }));

  const { error } = await sb.from('monthly_exams').upsert(payload, { onConflict: 'student_id,subject_id' });
  alert(error ? 'خطأ: ' + error.message : '✅ تم حفظ درجات اختبارات الشهور بنجاح!');
});

// حفظ الحضور والغياب
document.getElementById('save-all-attendance').addEventListener('click', async () => {
  const idx = document.getElementById('select-assignment').value;
  if (idx === '') return;
  const { class_id, subject_id } = activeAssignments[idx];
  const attendance_date = document.getElementById('attendance-date').value;

  const rows = document.querySelectorAll('#attendance-tbody tr');
  const payload = Array.from(rows).map(tr => ({
    student_id: tr.dataset.studentId,
    class_id,
    subject_id,
    attendance_date,
    status: tr.querySelector('.att-select').value,
    recorded_by: currentUser.id
  }));

  const { error } = await sb.from('attendance_logs').upsert(payload, { onConflict: 'student_id,subject_id,attendance_date' });
  alert(error ? 'خطأ: ' + error.message : '✅ تم حفظ كشف الحضور والغياب بنجاح!');
});

// ==================== 5. وظائف الأدمن والتعديلات الكاملة ====================
async function loadAdminData() {
  const { data: levels } = await sb.from('levels').select('*').order('id');
  const { data: classes } = await sb.from('classes').select('*, levels(name, stage)').order('id');
  const { data: subjects } = await sb.from('subjects').select('*, levels(name)').order('id');
  const { data: teachers } = await sb.from('app_users').select('*').eq('role', 'teacher').order('full_name');
  const { data: perms } = await sb.from('teacher_permissions').select('id, app_users(full_name), classes(name, levels(name)), subjects(name)');

  allClassesCache = classes || [];

  const levelOptions = (levels || []).map(l => `<option value="${l.id}">${l.stage} - ${l.name}</option>`).join('');
  document.getElementById('setup-level-select').innerHTML = levelOptions;
  document.getElementById('rep-level').innerHTML = levelOptions;

  const classOptions = allClassesCache.map(c => `<option value="${c.id}">${c.levels.stage} - ${c.levels.name} (${c.name})</option>`).join('');
  document.getElementById('student-class-select').innerHTML = classOptions;
  document.getElementById('perm-class').innerHTML = classOptions;
  document.getElementById('rep-class').innerHTML = classOptions;
  document.getElementById('manage-students-class-filter').innerHTML = classOptions;

  const subOptions = (subjects || []).map(s => `<option value="${s.id}">${s.name} (${s.levels.name})</option>`).join('');
  document.getElementById('perm-subject').innerHTML = subOptions;
  document.getElementById('rep-subject').innerHTML = subOptions;

  // قائمة إدارة المواد (تعديل / حذف)
  document.getElementById('subjects-manage-list').innerHTML = (subjects || []).map(s => `
    <div class="perm-item">
      <span>${s.name} (${s.levels?.name || ''})</span>
      <div style="display:flex; gap:5px;">
        <button class="btn btn-primary btn-sm" onclick="editSubject(${s.id}, '${s.name}')">تعديل</button>
        <button class="btn btn-danger btn-sm" onclick="deleteSubject(${s.id})">حذف</button>
      </div>
    </div>
  `).join('');

  document.getElementById('perm-teacher').innerHTML = (teachers || []).map(t => `<option value="${t.id}">${t.full_name} (${t.username})</option>`).join('');

  document.getElementById('permissions-list').innerHTML = (perms || []).map(p => `
    <div class="perm-item">
      <span><b>${p.app_users.full_name}</b> ← ${p.classes.levels.name} (${p.classes.name}) - ${p.subjects.name}</span>
      <button class="btn btn-danger btn-sm" onclick="deletePerm(${p.id})">سحب</button>
    </div>
  `).join('');

  document.getElementById('manage-teachers-tbody').innerHTML = (teachers || []).map(t => `
    <tr data-tid="${t.id}">
      <td><input type="text" class="t-name" value="${t.full_name}" style="min-width:130px;" /></td>
      <td><input type="text" class="t-user" value="${t.username}" style="min-width:95px;" /></td>
      <td><input type="text" class="t-pass" value="${t.password}" style="min-width:85px;" /></td>
      <td style="font-size:12px; white-space:nowrap;">
        <label><input type="checkbox" class="t-cg" ${t.can_grade !== false ? 'checked' : ''} style="width:auto;" /> أسبوعي</label>
        <label><input type="checkbox" class="t-ce" ${t.can_exams !== false ? 'checked' : ''} style="width:auto;" /> شهور</label>
        <label><input type="checkbox" class="t-ca" ${t.can_attendance !== false ? 'checked' : ''} style="width:auto;" /> غياب</label>
        <label><input type="checkbox" class="t-cx" ${t.can_export ? 'checked' : ''} style="width:auto;" /> تصدير</label>
      </td>
      <td>
        <select class="t-act" style="width:85px;">
          <option value="true" ${t.is_active ? 'selected' : ''}>مفعل</option>
          <option value="false" ${!t.is_active ? 'selected' : ''}>موقوف</option>
        </select>
      </td>
      <td><button class="btn btn-success btn-sm" onclick="saveTeacherEdit(this)">حفظ</button></td>
    </tr>
  `).join('');

  loadManageStudents();
}

document.getElementById('add-level-btn')?.addEventListener('click', async () => {
  const stage = document.getElementById('new-level-stage').value;
  const name = document.getElementById('new-level-name').value.trim();
  if (!name) return;
  await sb.from('levels').insert({ stage, name });
  document.getElementById('new-level-name').value = '';
  loadAdminData();
});

document.getElementById('add-class-btn')?.addEventListener('click', async () => {
  const level_id = document.getElementById('setup-level-select').value;
  const name = document.getElementById('new-class-name').value.trim();
  if (!name || !level_id) return;
  await sb.from('classes').insert({ level_id, name });
  document.getElementById('new-class-name').value = '';
  loadAdminData();
  loadUserAssignments();
});

document.getElementById('add-subject-btn')?.addEventListener('click', async () => {
  const level_id = document.getElementById('setup-level-select').value;
  const name = document.getElementById('new-subject-name').value.trim();
  if (!name || !level_id) return;
  await sb.from('subjects').insert({ level_id, name });
  document.getElementById('new-subject-name').value = '';
  loadAdminData();
  loadUserAssignments();
});

window.editSubject = async function(id, oldName) {
  const newName = prompt('أدخل الاسم الجديد للمادة:', oldName);
  if (!newName || !newName.trim()) return;
  await sb.from('subjects').update({ name: newName.trim() }).eq('id', id);
  loadAdminData();
  loadUserAssignments();
};

window.deleteSubject = async function(id) {
  if (!confirm('هل أنت متأكد من حذف هذه المادة؟')) return;
  await sb.from('subjects').delete().eq('id', id);
  loadAdminData();
  loadUserAssignments();
};

document.getElementById('add-student-btn')?.addEventListener('click', async () => {
  const class_id = document.getElementById('student-class-select').value;
  const student_code = document.getElementById('new-student-code').value.trim();
  const full_name = document.getElementById('new-student-name').value.trim();
  if (!full_name || !class_id) return;
  await sb.from('students').insert({ class_id, student_code, full_name });
  document.getElementById('new-student-name').value = '';
  alert('✅ تم تسجيل الطالب');
  loadManageStudents();
});

document.getElementById('import-students-btn')?.addEventListener('click', async () => {
  const file = document.getElementById('import-students-file').files[0];
  const class_id = document.getElementById('student-class-select').value;
  if (!file || !class_id) return alert('اختر الفصل وملف الإكسيل أولاً');

  const data = await file.arrayBuffer();
  const wb = XLSX.read(data);
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sheet);

  const studentsToInsert = rows
    .map(r => ({
      class_id,
      student_code: String(r['الكود'] || r['كود الطالب'] || ''),
      full_name: String(r['اسم الطالب'] || r['الاسم'] || Object.values(r)[0] || '').trim()
    }))
    .filter(s => s.full_name && s.full_name !== 'undefined');

  if (studentsToInsert.length === 0) return alert('لم يتم العثور على أسماء طلاب في الملف');
  const { error } = await sb.from('students').insert(studentsToInsert);
  alert(error ? error.message : `✅ تم استيراد ${studentsToInsert.length} طالب بنجاح!`);
  loadManageStudents();
});

document.getElementById('manage-students-class-filter')?.addEventListener('change', loadManageStudents);

async function loadManageStudents() {
  const class_id = document.getElementById('manage-students-class-filter')?.value;
  if (!class_id) return;

  const { data: students } = await sb.from('students').select('*').eq('class_id', class_id).order('full_name');
  const tbody = document.getElementById('manage-students-tbody');
  if (!tbody) return;

  tbody.innerHTML = (students || []).map((st, idx) => {
    const classOpts = allClassesCache.map(c =>
      `<option value="${c.id}" ${c.id === st.class_id ? 'selected' : ''}>${c.levels.stage} - ${c.levels.name} (${c.name})</option>`
    ).join('');

    return `
      <tr data-sid="${st.id}">
        <td>${idx + 1}</td>
        <td><input type="text" class="s-name" value="${st.full_name}" style="min-width:170px;" /></td>
        <td><input type="text" class="s-code" value="${st.student_code || ''}" style="width:90px;" /></td>
        <td><select class="s-class" style="min-width:180px;">${classOpts}</select></td>
        <td style="white-space:nowrap;">
          <button class="btn btn-success btn-sm" onclick="saveStudentEdit(this)">حفظ / نقل</button>
          <button class="btn btn-danger btn-sm" onclick="deleteStudent('${st.id}')">حذف</button>
        </td>
      </tr>`;
  }).join('');
}

window.saveStudentEdit = async function(btn) {
  const tr = btn.closest('tr');
  const id = tr.dataset.sid;
  const full_name = tr.querySelector('.s-name').value.trim();
  const student_code = tr.querySelector('.s-code').value.trim();
  const class_id = Number(tr.querySelector('.s-class').value);

  const { error } = await sb.from('students').update({ full_name, student_code, class_id }).eq('id', id);
  if (error) return alert('خطأ: ' + error.message);
  alert('✅ تم حفظ بيانات الطالب ونقله بنجاح!');
  loadManageStudents();
};

window.deleteStudent = async function(id) {
  if (!confirm('هل تريد حذف هذا الطالب؟')) return;
  await sb.from('students').delete().eq('id', id);
  loadManageStudents();
};

document.getElementById('add-teacher-btn')?.addEventListener('click', async () => {
  const full_name = document.getElementById('teacher-fullname').value.trim();
  const username = document.getElementById('teacher-username').value.trim();
  const password = document.getElementById('teacher-password').value.trim();
  const can_grade = document.getElementById('t-can-grade').checked;
  const can_exams = document.getElementById('t-can-exams').checked;
  const can_attendance = document.getElementById('t-can-att').checked;
  const can_export = document.getElementById('t-can-exp').checked;

  if (!full_name || !username || !password) return;
  const { error } = await sb.from('app_users').insert({
    full_name, username, password, role: 'teacher',
    can_grade, can_exams, can_attendance, can_export
  });
  if (error) return alert('خطأ: ' + error.message);
  alert('✅ تم إنشاء حساب المدرس بالصلاحيات المحددة');
  loadAdminData();
});

window.saveTeacherEdit = async function(btn) {
  const tr = btn.closest('tr');
  const id = tr.dataset.tid;
  const payload = {
    full_name: tr.querySelector('.t-name').value.trim(),
    username: tr.querySelector('.t-user').value.trim(),
    password: tr.querySelector('.t-pass').value.trim(),
    can_grade: tr.querySelector('.t-cg').checked,
    can_exams: tr.querySelector('.t-ce').checked,
    can_attendance: tr.querySelector('.t-ca').checked,
    can_export: tr.querySelector('.t-cx').checked,
    is_active: tr.querySelector('.t-act').value === 'true'
  };

  const { error } = await sb.from('app_users').update(payload).eq('id', id);
  if (error) return alert('خطأ: ' + error.message);
  alert('✅ تم تحديث بيانات وصلاحيات المدرس بنجاح!');
  loadAdminData();
};

document.getElementById('assign-perm-btn')?.addEventListener('click', async () => {
  const teacher_id = document.getElementById('perm-teacher').value;
  const class_id = document.getElementById('perm-class').value;
  const subject_id = document.getElementById('perm-subject').value;
  const { error } = await sb.from('teacher_permissions').insert({ teacher_id, class_id, subject_id });
  if (error) return alert('الصلاحية مضافة مسبقاً أو حدث خطأ');
  loadAdminData();
});

window.deletePerm = async function(id) {
  await sb.from('teacher_permissions').delete().eq('id', id);
  loadAdminData();
};

// ==================== 6. استخراج شيتات Excel الأسبوعية والتجميعية للأدمن ====================
document.getElementById('export-scores-excel')?.addEventListener('click', async () => {
  const class_id = document.getElementById('rep-class').value;
  const subject_id = document.getElementById('rep-subject').value;
  const weekFilter = document.getElementById('rep-week').value;

  const { data: students } = await sb.from('students').select('*').eq('class_id', class_id).order('full_name');
  let q = sb.from('year_scores').select('*').eq('subject_id', subject_id);
  if (weekFilter !== 'all') q = q.eq('week_number', Number(weekFilter));
  const { data: scores } = await q;
  const { data: exams } = await sb.from('monthly_exams').select('*').eq('subject_id', subject_id);
  const examMap = Object.fromEntries((exams || []).map(e => [e.student_id, e]));

  const sheetData = (students || []).map((st, idx) => {
    const stScores = (scores || []).filter(s => s.student_id === st.id);
    const ex = examMap[st.id] || { exam_1: 0, exam_2: 0 };

    if (weekFilter !== 'all') {
      const sc = stScores[0] || {};
      return {
        'م': idx + 1,
        'كود الطالب': st.student_code || '',
        'اسم الطالب': st.full_name,
        'الأسبوع': weekNames[Number(weekFilter) - 1],
        'كراسة الواجب': sc.homework_book || 0,
        'التقييم الأسبوعي': sc.weekly_eval || 0,
        'واجب منزلي': sc.home_assignment || 0,
        'المواظبة': sc.attendance_score || 0,
        'مجموع الأسبوع': sc.total_score || 0
      };
    } else {
      const count = stScores.length || 1;
      const avgWeekly = stScores.reduce((acc, cur) => acc + Number(cur.total_score || 0), 0) / count;
      const examsTotal = Number(ex.exam_1 || 0) + Number(ex.exam_2 || 0);
      return {
        'م': idx + 1,
        'كود الطالب': st.student_code || '',
        'اسم الطالب': st.full_name,
        'عدد الأسابيع المرصودة': stScores.length,
        'متوسط الأسابيع': Number(avgWeekly.toFixed(2)),
        'اختبار شهر 1': ex.exam_1 || 0,
        'اختبار شهر 2': ex.exam_2 || 0,
        'مجموع الشهور': examsTotal,
        'الإجمالي النهائي': Number((avgWeekly + examsTotal).toFixed(2))
      };
    }
  });

  const ws = XLSX.utils.json_to_sheet(sheetData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'أعمال السنة');
  XLSX.writeFile(wb, weekFilter === 'all' ? 'شيت_تجميع_أعمال_السنة.xlsx' : `شيت_الأسبوع_${weekFilter}.xlsx`);
});

document.getElementById('export-attendance-excel')?.addEventListener('click', async () => {
  const class_id = document.getElementById('rep-class').value;
  const subject_id = document.getElementById('rep-subject').value;
  const dateFilter = document.getElementById('rep-date').value;

  let query = sb.from('attendance_logs').select('attendance_date, status, students(full_name, student_code)').eq('class_id', class_id).eq('subject_id', subject_id);
  if (dateFilter) query = query.eq('attendance_date', dateFilter);

  const { data } = await query.order('attendance_date', { ascending: false });
  const sheetData = (data || []).map((row, idx) => ({
    'م': idx + 1,
    'التاريخ': row.attendance_date,
    'كود الطالب': row.students?.student_code || '',
    'اسم الطالب': row.students?.full_name || '',
    'الحالة': row.status
  }));

  const ws = XLSX.utils.json_to_sheet(sheetData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'الحضور والغياب');
  XLSX.writeFile(wb, `كشف_الحضور_والغياب.xlsx`);
});

if (currentUser) initApp();
