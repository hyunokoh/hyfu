'use strict';
const $ = id => document.getElementById(id);
const repo = 'https://api.github.com/repos/hyunokoh/hyfu-pages';
const site = 'https://hyunokoh.github.io/hyfu/';
const kinds = { notice: '공지', activity: '활동', talks: '교섭', document: '자료실' };
const catalogPath = 'content/catalog.json';
const local = location.hostname === '127.0.0.1' && location.hash.startsWith('#session=');
const dialog = document.querySelector('dialog');
const newId = () => crypto.randomUUID().replaceAll('-', '');
let credential = '';
let items = [];
let source;
let current;
let attachment;
let dirty = false;
let pending;
let busy = false;
let releaseTimer;

async function api(path, method = 'GET', data) {
  const headers = { 'Content-Type': 'application/json' };
  if (local) headers['X-Session'] = credential;
  else headers.Authorization = 'Bearer ' + credential;
  const response = await fetch((local ? '/api' : repo) + path, {
    method, headers, body: JSON.stringify(data), cache: 'no-store', credentials: 'omit',
    redirect: 'error', referrerPolicy: 'no-referrer'
  });
  if (!response.ok) {
    if ([401, 403, 404].includes(response.status)) throw Error(local
      ? 'GitHub CLI 로그인 상태와 hyfu-pages 저장소 권한을 확인하세요.'
      : '토큰 만료일, hyfu-pages 저장소 선택 및 Contents 쓰기 권한을 확인하세요.');
    if ([409, 422].includes(response.status)) throw Error('원본이 변경되었거나 저장할 수 없습니다. 작성 내용을 따로 복사한 후 목록을 새로고침하세요.');
    throw Error('GitHub 연결 오류 (' + response.status + '). 목록에서 저장 여부를 확인하세요.');
  }
  return response.json();
}

async function snapshot() {
  const {commit} = await api('/branches/main');
  const file = await api('/contents/' + catalogPath + '?ref=' + commit.sha);
  if (file.encoding !== 'base64') throw Error('목록을 불러올 수 없습니다. 목록 크기를 확인하세요.');
  const bytes = Uint8Array.from(atob(file.content), ch => ch.charCodeAt(0));
  const catalog = JSON.parse(new TextDecoder().decode(bytes));
  items = catalog.items;
  source = {head: commit.sha, tree: commit.commit.tree.sha};
  edit(null);
  showRelease(catalog.revision);
}

async function login() {
  $('login-error').textContent = '';
  const connect = $('credentials').querySelector('button');
  connect.disabled = true;
  try {
    const info = await api('');
    if (info.private !== true || !info.permissions?.push) throw Error('비공개 저장소 쓰기 권한이 필요합니다.');
    await snapshot();
    $('login').hidden = true;
    $('logout').hidden = $('workspace').hidden = false;
  } catch (err) {
    $('login-error').textContent = err.message;
    credential = '';
  } finally { connect.disabled = false; }
}

$('credentials').addEventListener('submit', event => {
  event.preventDefault();
  credential = $('token').value.trim();
  $('token').value = '';
  login();
});
function discard() {
  return !dirty || confirm('저장하지 않은 내용이 사라집니다. 계속할까요?');
}
$('logout').onclick = async () => {
  if (!discard()) return;
  if (local) await api('/logout', 'POST').catch(() => {});
  credential = '';
  dirty = false;
  location.replace('https://hyunokoh.github.io/hyfu/admin/');
};
window.addEventListener('pagehide', () => { credential = ''; });
window.addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
window.addEventListener('beforeunload', e => {
  if (dirty || busy) { e.preventDefault(); e.returnValue = true; }
});
$('refresh').onclick = async () => {
  if (!discard()) return;
  $('refresh').disabled = true;
  try { await snapshot(); }
  catch (err) { $('status').textContent = err.message; }
  finally { $('refresh').disabled = false; }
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
  const documentOnly = $('kind').value === 'document';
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
  const url = $('url').value.trim();
  const file = $('file').files[0];
  try {
    if (!item.title || (!item.body && item.kind !== 'document')) throw Error('제목과 본문을 입력하세요.');
    if (url && item.kind !== 'document') {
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

function base64(file) {
  return new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = () => reject(Error('파일을 읽지 못했습니다.'));
    reader.readAsDataURL(file);
  });
}

// Write the catalog and its file together. Only the final, non-forced ref update publishes.
async function save({item, file, remove}) {
  const next = items.filter(other => other.id !== item.id);
  if (!remove) next.unshift(item);
  next.sort((a,b) => b.date.localeCompare(a.date));
  const revision = newId();
  const content = JSON.stringify({revision, items:next}, null, 2) + '\n';
  if (new Blob([content]).size > 1000000) throw Error('목록 파일이 1MB를 초과합니다. 이전 글을 정리하세요.');
  const latest = await api('/branches/main');
  if (latest.commit.sha !== source.head) throw Error('다른 변경이 있습니다. 작성한 내용을 복사한 뒤 목록을 새로고침하세요.');
  const tree = [{path:catalogPath, mode:'100644', type:'blob', content}];
  if (file) {
    const blob = await api('/git/blobs', 'POST', {encoding:'base64', content:await base64(file)});
    tree.push({path:'content/files/' + item.file, mode:'100644', type:'blob', sha:blob.sha});
  }
  if (current?.file && !next.some(other => other.file === current.file)) {
    tree.push({path:'content/files/' + current.file, mode:'100644', type:'blob', sha:null});
  }
  const snapshot = await api('/git/trees', 'POST', {base_tree:source.tree, tree});
  const commit = await api('/git/commits', 'POST', {
    message:(remove ? '게시 중단' : '게시 자료 저장') + ' · ' + kinds[item.kind],
    tree:snapshot.sha, parents:[source.head]
  });
  await api('/git/refs/heads/main', 'PATCH', {sha:commit.sha, force:false});
  source = {head:commit.sha, tree:snapshot.sha};
  items = next;
  $('search').value = '';
  edit(null);
  showRelease(revision, true);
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

if (window.top !== window.self) {
  document.body.replaceChildren();
} else if (local) {
  credential = location.hash.slice('#session='.length);
  history.replaceState(null, '', location.pathname);
  $('credentials').hidden = true;
  $('login').querySelector('p').textContent = '이 Mac의 GitHub 로그인으로 연결하고 있습니다.';
  login();
} else if (location.hostname === '127.0.0.1') {
  $('credentials').hidden = true;
  $('login').querySelector('p').textContent = '프로젝트 폴더에서 관리자.command를 다시 실행해 주세요.';
}
