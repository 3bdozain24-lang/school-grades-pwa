const SUPABASE_URL = 'https://svgprixyrtpprmskazcm.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InN2Z3ByaXh5cnRwcHJtc2themNtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc2MTY3MDUsImV4cCI6MjExMzE5MjcwNX0.KzrTkr8Ydl_0fqDMxlTAnZOoFaSvQMCxVMl0AdWD-yY';
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

let currentUser = JSON.parse(localStorage.getItem('school_user') || 'null');
let activeAssignments = []; // الفصول والمواد المتاحة للمستخدم الحالي

// تهيئة التاريخ الافتراضي لليوم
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

// ==================== 2. تهيئة الواجهة حسب الصلاحية ====================
async function initApp() {
  if (!currentUser) return;
  document.getElementById('login-screen').classList.remove('active');
  document.getElementById('app-screen').classList.add('active');

  document.getElementById('user-greeting').textContent = `أهلاً، ${currentUser.full_name}`;
  document.getElementById('user-role-badge').textContent = currentUser.role === 'admin' ? 'مدير النظام (Admin)' : 'معلم';

  const nav = document.getElementById('main-nav');
  if (currentUser.role === 'admin') {
    nav.innerHTML = `
      <button class="active" onclick="switchTab('tab-grading', this)">📝 الرصد والغياب</button>
      <button onclick="switchTab('tab-reports', this)">📊 استخراج الشيتات</button>
      <button onclick="switchTab('tab-admin-setup', this)">🏫 الفصول والطلاب</button>
      <button onclick="switchTab('tab-teachers', this)">🔑 المدرسين والصلاحيات</button>
    `;
    await loadAdminData();
  } else {
    nav.innerHTML = `<button class="active" onclick="switchTab('tab-grading', this)">📝 فصولي وموادي</button>`;
  }

  await loadUserAssignments();
}

function switchTab(tabId, btn) {
  document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
  document.querySelectorAll('#main-nav button').forEach(b => b.classList.remove('active'));
  document.getElementById(tabId).classList.add('active');
  btn.classList.add('active');
}

// ==================== 3. تحميل الفصول والمواد المتاحة ====================
async function loadUserAssignments() {
  const select = document.getElementById('select-assignment');
  select.innerHTML = '';

  if (currentUser.role === 'admin') {
    // الأدمن يرى كل الفصول وكل المواد المرتبطة بنفس الصف
    const { data: classes } = await sb.from('classes').select('id, name, level_id, levels(name, stage)');
    const { data: subjects } = await sb.from('subjects').select('id, name, level_id');
    activeAssignments = [];
    (classes || []).forEach(c => {
      (subjects || []).filter(s => s.level_id === c.level_id).forEach(s => {
        activeAssignments.push({
          class_id: c.id,
          subject_id: s.id,
          label: `${c.levels.stage} - ${c.levels.name} | فصل (${c.name}) - مادة: ${s.name}`
        });
      });
    });
  } else {
    // المدرس يرى فقط ما صرح له به الأدمن
    const { data } = await sb
      .from('teacher_permissions')
      .select('class_id, subject_id, classes(name, levels(name, stage)), subjects(name)')
      .eq('teacher_id', currentUser.id);

    activeAssignments = (data || []).map(item => ({
      class_id: item.class_id,
      subject_id: item.subject_id,
      label: `${item.classes.levels.stage} - ${item.classes.levels.name} | فصل (${item.classes.name}) - مادة: ${item.subjects.name}`
    }));
  }

  if (activeAssignments.length === 0) {
    select.innerHTML = '<option value="">لا توجد فصول مخصصة لك حالياً</option>';
    return;
  }

  activeAssignments.forEach((a, idx) => {
    select.innerHTML += `<option value="${idx}">${a.label}</option>`;
  });

  loadClassStudentsAndData();
}

document.getElementById('select-assignment').addEventListener('change', loadClassStudentsAndData);
document.getElementById('select-month').addEventListener('change', loadClassStudentsAndData);
document.getElementById('attendance-date').addEventListener('change', loadClassStudentsAndData);

// التبديل بين رصد الدرجات وتسجيل الغياب
document.getElementById('btn-mode-scores').addEventListener('click', () => {
  document.getElementById('scores-panel').classList.remove('hidden');
  document.getElementById('attendance-panel').classList.add('hidden');
});
document.getElementById('btn-mode-attendance').addEventListener('click', () => {
  document.getElementById('attendance-panel').classList.remove('hidden');
  document.getElementById('scores-panel').classList.add('hidden');
});

// ==================== 4. عرض طلاب الفصل ورصد الدرجات والغياب ====================
async function loadClassStudentsAndData() {
  const idx = document.getElementById('select-assignment').value;
  if (idx === '' || !activeAssignments[idx]) return;

  const { class_id, subject_id } = activeAssignments[idx];
  const month = document.getElementById('select-month').value;
  const attDate = document.getElementById('attendance-date').value;

  const { data: students } = await sb.from('students').select('*').eq('class_id', class_id).order('full_name');
  const { data: scores } = await sb.from('year_scores').select('*').eq('subject_id', subject_id).eq('month_name', month);
  const { data: atts } = await sb.from('attendance_logs').select('*').eq('class_id', class_id).eq('subject_id', subject_id).eq('attendance_date', attDate);

  const scoreMap = Object.fromEntries((scores || []).map(s => [s.student_id, s]));
  const attMap = Object.fromEntries((atts || []).map(a => [a.student_id, a.status]));

  const scoresTbody = document.getElementById('scores-tbody');
  const attTbody = document.getElementById('attendance-tbody');
  scoresTbody.innerHTML = '';
  attTbody.innerHTML = '';

  (students || []).forEach((st, i) => {
    const sc = scoreMap[st.id] || { weekly_eval: 0, homework: 0, behavior: 0, monthly_exam: 0 };
    const total = Number(sc.weekly_eval) + Number(sc.homework) + Number(sc.behavior) + Number(sc.monthly_exam);

    scoresTbody.innerHTML += `
      <tr data-student-id="${st.id}">
        <td>${i + 1}</td>
        <td>${st.full_name}</td>
        <td><input type="number" step="0.5" class="score-inp weekly" value="${sc.weekly_eval}" oninput="calcRowTotal(this)" /></td>
        <td><input type="number" step="0.5" class="score-inp hw" value="${sc.homework}" oninput="calcRowTotal(this)" /></td>
        <td><input type="number" step="0.5" class="score-inp beh" value="${sc.behavior}" oninput="calcRowTotal(this)" /></td>
        <td><input type="number" step="0.5" class="score-inp exam" value="${sc.monthly_exam}" oninput="calcRowTotal(this)" /></td>
        <td class="row-total" style="font-weight:bold;color:#1e3a8a">${total}</td>
      </tr>
    `;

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
      </tr>
    `;
  });
}

function calcRowTotal(inp) {
  const tr = inp.closest('tr');
  const w = Number(tr.querySelector('.weekly').value || 0);
  const h = Number(tr.querySelector('.hw').value || 0);
  const b = Number(tr.querySelector('.beh').value || 0);
  const e = Number(tr.querySelector('.exam').value || 0);
  tr.querySelector('.row-total').textContent = w + h + b + e;
}

// حفظ جميع الدرجات دفعة واحدة
document.getElementById('save-all-scores').addEventListener('click', async () => {
  const idx = document.getElementById('select-assignment').value;
  if (idx === '') return;
  const { subject_id } = activeAssignments[idx];
  const month_name = document.getElementById('select-month').value;

  const rows = document.querySelectorAll('#scores-tbody tr');
  const payload = Array.from(rows).map(tr => ({
    student_id: tr.dataset.studentId,
    subject_id,
    month_name,
    weekly_eval: Number(tr.querySelector('.weekly').value || 0),
    homework: Number(tr.querySelector('.hw').value || 0),
    behavior: Number(tr.querySelector('.beh').value || 0),
    monthly_exam: Number(tr.querySelector('.exam').value || 0),
    updated_by: currentUser.id
  }));

  const { error } = await sb.from('year_scores').upsert(payload, { onConflict: 'student_id,subject_id,month_name' });
  alert(error ? 'حدث خطأ: ' + error.message : '✅ تم حفظ درجات أعمال السنة بنجاح!');
});

// حفظ الحضور والغياب دفعة واحدة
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
  alert(error ? 'حدث خطأ: ' + error.message : '✅ تم حفظ كشف الحضور والغياب بنجاح!');
});

// ==================== 5. وظائف الأدمن (الإعداد، الاستيراد، الصلاحيات، التقارير) ====================
async function loadAdminData() {
  const { data: levels } = await sb.from('levels').select('*').order('id');
  const { data: classes } = await sb.from('classes').select('*, levels(name, stage)').order('id');
  const { data: subjects } = await sb.from('subjects').select('*, levels(name)').order('id');
  const { data: teachers } = await sb.from('app_users').select('*').eq('role', 'teacher');
  const { data: perms } = await sb.from('teacher_permissions').select('id, app_users(full_name), classes(name, levels(name)), subjects(name)');

  const levelOptions = (levels || []).map(l => `<option value="${l.id}">${l.stage} - ${l.name}</option>`).join('');
  document.getElementById('setup-level-select').innerHTML = levelOptions;
  document.getElementById('rep-level').innerHTML = levelOptions;

  const classOptions = (classes || []).map(c => `<option value="${c.id}">${c.levels.stage} - ${c.levels.name} (${c.name})</option>`).join('');
  document.getElementById('student-class-select').innerHTML = classOptions;
  document.getElementById('perm-class').innerHTML = classOptions;
  document.getElementById('rep-class').innerHTML = classOptions;

  const subOptions = (subjects || []).map(s => `<option value="${s.id}">${s.name} (${s.levels.name})</option>`).join('');
  document.getElementById('perm-subject').innerHTML = subOptions;
  document.getElementById('rep-subject').innerHTML = subOptions;

  document.getElementById('perm-teacher').innerHTML = (teachers || []).map(t => `<option value="${t.id}">${t.full_name} (${t.username})</option>`).join('');

  document.getElementById('permissions-list').innerHTML = (perms || []).map(p => `
    <div class="perm-item">
      <span><b>${p.app_users.full_name}</b> ← ${p.classes.levels.name} (${p.classes.name}) - ${p.subjects.name}</span>
      <button class="btn btn-danger btn-sm" onclick="deletePerm(${p.id})">حذف</button>
    </div>
  `).join('');
}

document.getElementById('add-level-btn').addEventListener('click', async () => {
  const stage = document.getElementById('new-level-stage').value;
  const name = document.getElementById('new-level-name').value.trim();
  if (!name) return;
  await sb.from('levels').insert({ stage, name });
  document.getElementById('new-level-name').value = '';
  loadAdminData();
});

document.getElementById('add-class-btn').addEventListener('click', async () => {
  const level_id = document.getElementById('setup-level-select').value;
  const name = document.getElementById('new-class-name').value.trim();
  if (!name || !level_id) return;
  await sb.from('classes').insert({ level_id, name });
  document.getElementById('new-class-name').value = '';
  loadAdminData();
  loadUserAssignments();
});

document.getElementById('add-subject-btn').addEventListener('click', async () => {
  const level_id = document.getElementById('setup-level-select').value;
  const name = document.getElementById('new-subject-name').value.trim();
  if (!name || !level_id) return;
  await sb.from('subjects').insert({ level_id, name });
  document.getElementById('new-subject-name').value = '';
  loadAdminData();
  loadUserAssignments();
});

document.getElementById('add-student-btn').addEventListener('click', async () => {
  const class_id = document.getElementById('student-class-select').value;
  const student_code = document.getElementById('new-student-code').value.trim();
  const full_name = document.getElementById('new-student-name').value.trim();
  if (!full_name || !class_id) return;
  await sb.from('students').insert({ class_id, student_code, full_name });
  document.getElementById('new-student-name').value = '';
  alert('✅ تم تسجيل الطالب');
});

// استيراد الطلاب من ملف Excel
document.getElementById('import-students-btn').addEventListener('click', async () => {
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
});

// إضافة مدرس ومنحه صلاحية
document.getElementById('add-teacher-btn').addEventListener('click', async () => {
  const full_name = document.getElementById('teacher-fullname').value.trim();
  const username = document.getElementById('teacher-username').value.trim();
  const password = document.getElementById('teacher-password').value.trim();
  if (!full_name || !username || !password) return;
  const { error } = await sb.from('app_users').insert({ full_name, username, password, role: 'teacher' });
  if (error) return alert('خطأ: ' + error.message);
  alert('✅ تم إنشاء حساب المدرس');
  loadAdminData();
});

document.getElementById('assign-perm-btn').addEventListener('click', async () => {
  const teacher_id = document.getElementById('perm-teacher').value;
  const class_id = document.getElementById('perm-class').value;
  const subject_id = document.getElementById('perm-subject').value;
  const { error } = await sb.from('teacher_permissions').insert({ teacher_id, class_id, subject_id });
  if (error) return alert('الصلاحية مضافة مسبقاً أو حدث خطأ');
  loadAdminData();
});

async function deletePerm(id) {
  await sb.from('teacher_permissions').delete().eq('id', id);
  loadAdminData();
}

// ==================== 6. استخراج شيتات Excel للأدمن ====================
document.getElementById('export-scores-excel').addEventListener('click', async () => {
  const class_id = document.getElementById('rep-class').value;
  const subject_id = document.getElementById('rep-subject').value;
  const month = document.getElementById('rep-month').value;

  const { data: students } = await sb.from('students').select('*').eq('class_id', class_id).order('full_name');
  const { data: scores } = await sb.from('year_scores').select('*').eq('subject_id', subject_id).eq('month_name', month);
  const scoreMap = Object.fromEntries((scores || []).map(s => [s.student_id, s]));

  const sheetData = (students || []).map((st, idx) => {
    const sc = scoreMap[st.id] || {};
    return {
      'م': idx + 1,
      'كود الطالب': st.student_code || '',
      'اسم الطالب': st.full_name,
      'الشهر': month,
      'التقييم الأسبوعي': sc.weekly_eval || 0,
      'كراسة الواجب': sc.homework || 0,
      'السلوك والمواظبة': sc.behavior || 0,
      'اختبار الشهر': sc.monthly_exam || 0,
      'المجموع الكلي': sc.total_score || 0
    };
  });

  const ws = XLSX.utils.json_to_sheet(sheetData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'أعمال السنة');
  XLSX.writeFile(wb, `شيت_أعمال_السنة_${month}.xlsx`);
});

document.getElementById('export-attendance-excel').addEventListener('click', async () => {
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

// تشغيل التطبيق تلقائياً إذا كان المستخدم مسجلاً للدخول
if (currentUser) initApp();
