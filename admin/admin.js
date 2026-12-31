'use strict';
const $ = id => document.getElementById(id);
const server = 'https://hyfu-admin.ssrhd-journal.workers.dev';
const site = new URL('../', location.href).href;
const kinds = { notice:'공지', activity:'활동', talks:'교섭', press:'보도자료', document:'자료실', finance:'회계 공개' };
const roles = {owner:'소유자', admin:'관리자', editor:'게시 담당자'};
const dialog = document.querySelector('dialog');
const isDocument = kind => ['document','finance'].includes(kind);
const newId = () => crypto.randomUUID().replaceAll('-', '');
let credential = '';
let items = [];
let source = {};
let actor, access, current, attachment, pending, releaseTimer;
let dirty = false;
let busy = false;

function lock(message) {
  credential = '';
  $('login').hidden = false;
  $('workspace').hidden = true;
  $('logout').hidden = !actor;
  $('login-error').textContent = message;
  dialog.close();
  window.scrollTo(0,0);
}
async function api(path, data) {
  const headers = {};
  if (credential) headers.Authorization = 'Bearer ' + credential;
  if (data) headers['X-Revision'] = source.head;
  if (data && !(data instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    data = JSON.stringify(data);
  }
  let response;
  try {
    response = await fetch(server + path, {
      method:data ? 'POST' : 'GET', headers, body:data, cache:'no-store', credentials:'omit',
      redirect:'error', referrerPolicy:'no-referrer'
    });
  } catch { throw Error('게시 서버에 연결하지 못했습니다. 네트워크 상태를 확인하세요.'); }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = result.error || '요청을 처리하지 못했습니다. 잠시 뒤 다시 시도하세요.';
    if ([401,403].includes(response.status)) lock(message);
    throw Error(message);
  }
  return result;
}

function renderMembers() {
  $('people-toggle').hidden = !access;
  const list = $('members');
  list.replaceChildren();
  if (!access) {
    $('people').hidden = true;
    $('people-toggle').setAttribute('aria-expanded', 'false');
    return;
  }
  for (const {email, role} of [{email:access.owner,role:'owner'}, ...access.members]) {
    const row = document.createElement('div');
    row.className = 'member';
    const address = document.createElement('b');
    address.textContent = email + (email === actor ? ' (나)' : '');
    row.append(address, roles[role]);
    if (email !== actor && role !== 'owner') {
      for (const next of [role === 'admin' ? 'editor' : 'admin','remove']) {
        const button = document.createElement('button');
        button.textContent = next === 'remove' ? '삭제' : roles[next] + '로 변경';
        button.onclick = () => changeMember(email,next);
        row.append(button);
      }
    }
    list.append(row);
  }
}
$('people-toggle').onclick = () => {
  $('people').hidden = !$('people').hidden;
  $('people-toggle').setAttribute('aria-expanded',String(!$('people').hidden));
};
async function changeMember(email,role) {
  if (busy) return;
  const message = $('member-status');
  message.textContent = '';
  if (role === 'remove' ? !confirm(email + ' 계정의 로그인 권한을 삭제할까요?') :
    !confirm(email + ' 계정에 ' + roles[role] + ' 권한을 부여할까요?' +
      (role === 'admin' ? ' 다른 계정을 추가하거나 삭제할 수 있습니다.' : ''))) return;
  busy = $('people').inert = true;
  message.textContent = '비공개 명단을 저장하고 있습니다.';
  try {
    const result = await api('/members',{email,role});
    access = result.access;
    source.head = result.head;
    renderMembers();
    $('grant').reset();
    message.textContent = '명단을 저장했습니다. 변경한 권한은 다음 요청부터 적용됩니다.';
  } catch (err) { message.textContent = err.message; }
  finally { busy = $('people').inert = false; }
}
$('grant').onsubmit = event => {
  event.preventDefault();
  const email = $('email').value.trim().toLowerCase();
  if (access.owner === email || access.members.some(m => m.email === email)) {
    $('member-status').textContent = '이미 등록된 이메일입니다. 위 목록에서 권한을 변경하세요.';
    return;
  }
  changeMember(email,$('role').value);
};
async function snapshot(resume = false) {
  const result = await api('/session');
  if (resume && actor && actor !== result.actor) throw Error('작성 중인 글이 있습니다. 이전 계정으로 로그인하거나 로그아웃해 주세요.');
  actor = result.actor;
  $('workflow').hidden = result.role !== 'owner';
  access = result.access;
  $('who').textContent = actor + ' · ' + roles[result.role];
  $('member-status').textContent = '';
  renderMembers();
  if (resume && dirty) {
    $('status').textContent = source.head === result.head ? '다시 로그인했습니다. 작성을 이어가세요.' :
      '작성 중 원본이 변경됐습니다. 작성한 내용을 복사한 뒤 새로고침하세요.';
    return;
  }
  source = {head:result.head};
  items = result.catalog.items;
  edit(null);
  showRelease(result.catalog.revision);
}

async function login(response) {
  if (busy) return;
  busy = true;
  $('login-error').textContent = '등록된 계정을 확인하고 있습니다.';
  try {
    credential = response.credential;
    await snapshot(true);
    $('login').hidden = true;
    $('logout').hidden = $('workspace').hidden = false;
  } catch (err) { lock(err.message); }
  finally { busy = false; }
}
async function start() {
  try {
    const {clientId} = await api('/config');
    const sdk = document.createElement('script');
    sdk.src = 'https://accounts.google.com/gsi/client';
    await new Promise((resolve,reject) => {
      sdk.onload = resolve;
      sdk.onerror = () => reject(Error('Google 로그인 모듈을 불러올 수 없습니다. 브라우저 설정을 확인하세요.'));
      document.head.append(sdk);
    });
    google.accounts.id.initialize({client_id:clientId, callback:login, auto_select:false});
    google.accounts.id.renderButton($('google-button'), {
      theme:'outline', size:'large', text:'signin_with', locale:'ko', width:Math.min(360,$('google-button').clientWidth)
    });
    $('login-error').textContent = '';
  } catch (err) { lock(err.message); }
}
function discard() {
  return !dirty || confirm('저장하지 않은 내용이 사라집니다. 계속할까요?');
}
$('logout').onclick = async () => {
  if (!discard()) return;
  if (busy) return;
  window.google?.accounts.id.disableAutoSelect();
  credential = '';
  dirty = false;
  location.reload();
};
window.addEventListener('pagehide', () => { credential = ''; });
window.addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
window.addEventListener('beforeunload', e => {
  if (dirty || busy) { e.preventDefault(); e.returnValue = true; }
});
$('refresh').onclick = async () => {
  if (busy || !discard()) return;
  busy = $('workspace').inert = $('refresh').disabled = true;
  try { await snapshot(); }
  catch (err) { $('status').textContent = err.message; }
  finally { busy = $('workspace').inert = $('refresh').disabled = false; }
};

function showRelease(revision, saved = false) {
  clearTimeout(releaseTimer);
  const status = $('status');
  const start = Date.now();
  source.revision = revision;
  status.textContent = saved ? '비공개 원본에 저장했습니다. 공개 홈페이지에 배포 중입니다.' : '';
  async function check() {
    if (!credential || source.revision !== revision) return;
    let live;
    try {
      const response = await fetch(site + 'release.json?t=' + Date.now(), {cache: 'no-store', credentials: 'omit'});
      if (response.ok) live = (await response.json()).revision;
    } catch { /* A deployment or network change may temporarily interrupt polling. */ }
    if (source.revision !== revision) return;
    if (live === revision) {
      status.textContent = saved ? '공개 홈페이지에 반영되었습니다.' : '';
    } else if (Date.now() - start > 180000) {
      status.textContent = '공개 반영을 아직 확인하지 못했습니다. 배포 기록을 확인하고 목록을 새로고침하세요.';
    } else {
      status.textContent = '비공개 원본을 저장했습니다. 공개 홈페이지 반영을 확인 중입니다.';
      releaseTimer = setTimeout(check, 10000);
    }
  }
  releaseTimer = setTimeout(check, saved ? 12000 : 0);
}

function renderList() {
  const query = $('search').value.trim().toLowerCase();
  const list = $('list');
  list.replaceChildren();
  const filtered = items.filter(item => (item.title + ' ' + (item.filename || '')).toLowerCase().includes(query));
  $('count').textContent = filtered.length;
  for (const item of filtered) {
    const button = document.createElement('button');
    button.type = 'button';
    const meta = document.createElement('small');
    const category = document.createElement('b');
    category.textContent = kinds[item.kind];
    meta.append(category, item.date.replaceAll('-', '.') + (item.file ? ' · 파일 첨부' : ''));
    button.append(meta, item.title);
    button.setAttribute('aria-current', String(current?.id === item.id));
    button.onclick = () => { if (discard()) { edit(item); $('title').focus(); } };
    list.append(button);
  }
  if (!filtered.length) list.textContent = query ? '검색 결과가 없습니다.' : '게시물이 없습니다.';
}
$('search').oninput = renderList;
function updateFields() {
  const documentOnly = isDocument($('kind').value);
  $('section-field').hidden = $('kind').value !== 'document';
  $('link').hidden = documentOnly;
  $('body-label').textContent = documentOnly ? '자료 설명 (선택)' : '본문';
  $('body').required = !documentOnly;
  $('file-label').textContent = documentOnly ? '자료 파일' : '첨부파일 (선택)';
  $('file').required = documentOnly && !attachment;
  $('saved-file').hidden = !attachment;
  $('saved-file').querySelector('span').textContent = attachment ? '기존 파일 · ' + attachment.filename : '';
}
function edit(item) {
  current = item;
  attachment = item?.file ? item : null;
  $('editor').reset();
  $('form-title').textContent = item ? '게시물 수정' : '새 게시물';
  $('remove').hidden = $('new').hidden = !item;
  $('kind').value = item?.kind || 'notice';
  $('section').value = item?.section || 'general';
  $('date').value = item?.date || new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Seoul'}).format(new Date());
  for (const key of ['title','body','url','label']) $(key).value = item?.[key] || '';
  $('link').open = !!item?.url;
  dirty = false;
  updateFields();
  renderList();
}
$('kind').onchange = updateFields;
$('new').onclick = () => { if (discard()) edit(null); };
$('editor').oninput = () => { dirty = true; };
$('detach').onclick = () => { attachment = null; dirty = true; updateFields(); };

async function checkFile(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  if (!file.name.includes('.') || file.name.length > 180 || /[\\/\x00-\x1f]/.test(file.name)) throw Error('파일 이름을 확인하세요. 최대 180자입니다.');
  if (!file.size || file.size > 20 * 1024 * 1024) throw Error('비어 있지 않은 20MB 이하의 파일을 선택하세요.');
  const head = Array.from(new Uint8Array(await file.slice(0,8).arrayBuffer()), b => b.toString(16).padStart(2, '0')).join('');
  const magic = {pdf:'255044462d', hwp:'d0cf11e0a1b11ae1', png:'89504e470d0a1a0a', jpeg:'ffd8ff', jpg:'ffd8ff',
    hwpx:'504b0304', docx:'504b0304', xlsx:'504b0304', pptx:'504b0304'};
  if (!Object.hasOwn(magic, ext) || !head.startsWith(magic[ext])) throw Error('파일 확장자와 실제 문서 형식을 확인하세요.');
  return ext;
}

$('editor').onsubmit = async event => {
  event.preventDefault();
  const item = {id:current?.id || newId(), kind:$('kind').value, date:$('date').value,
    title:$('title').value.trim(), body:$('body').value.trim()};
  if (item.kind === 'document') item.section = $('section').value;
  const url = $('url').value.trim();
  const file = $('file').files[0];
  try {
    if (!item.title || (!item.body && !isDocument(item.kind))) throw Error('제목과 본문을 입력하세요.');
    if (url && !isDocument(item.kind)) {
      if (!/^#[a-z][\w-]*$/.test(url) && (!/^https:\/\/[^\s\\]+$/.test(url) || !URL.canParse(url))) throw Error('링크에 https://로 시작하는 주소나 페이지 내 링크를 입력하세요.');
      item.url = url;
      item.label = $('label').value.trim() || '자세히 보기';
    }
    if (file) {
      item.file = newId() + '.' + await checkFile(file);
      item.filename = file.name;
    } else if (attachment) {
      item.file = attachment.file;
      item.filename = attachment.filename;
    }
    review(item, file);
  } catch (err) { alert(err.message); }
};
$('remove').onclick = () => review(current, null, true);

function review(item, file, remove = false) {
  pending = {item, file, remove};
  $('review-title').textContent = remove ? '게시를 중단할까요?' : '공개 전 확인';
  $('preview-meta').textContent = kinds[item.kind] + ' · ' + item.date;
  $('preview-title').textContent = item.title;
  $('preview-body').textContent = item.body + (item.url ? '\n' + item.label + ' · ' + item.url : '');
  $('preview-file').textContent = item.file ? '첨부 · ' + item.filename : '';
  $('warning').textContent = remove
    ? '현재 홈페이지에서 내립니다. 이미 공개된 파일과 글은 GitHub 커밋 기록에 남습니다.'
    : '저장 즉시 본문과 첨부파일이 공개 저장소에 배포됩니다. 개인정보나 내부 자료가 없는지 확인하세요. 공개 후에는 게시를 중단해도 기록이 남습니다.';
  $('confirm').textContent = remove ? '게시 중단' : '저장하고 공개';
  $('save-error').textContent = '';
  dialog.showModal();
}
$('cancel').onclick = () => dialog.close();
dialog.oncancel = e => { if (busy) e.preventDefault(); };

async function save({item, file, remove}) {
  const data = new FormData();
  data.set('data',JSON.stringify({action:remove ? 'remove' : current ? 'update' : 'create', item}));
  if (file) data.set('file',file);
  const {head,catalog} = await api('/publish',data);
  source = {head};
  items = catalog.items;
  $('search').value = '';
  edit(null);
  showRelease(catalog.revision,true);
}
$('confirm').onclick = async () => {
  if (busy) return;
  busy = $('cancel').disabled = $('confirm').disabled = true;
  const label = $('confirm').textContent;
  $('confirm').textContent = '저장 중…';
  $('save-error').textContent = '';
  try {
    await save(pending);
    dialog.close();
    pending = null;
    window.scrollTo(0,0);
  } catch (err) { $('save-error').textContent = err.message; }
  finally {
    busy = $('cancel').disabled = $('confirm').disabled = false;
    $('confirm').textContent = label;
  }
};

if (window.top !== window.self) document.body.replaceChildren();
else start();
