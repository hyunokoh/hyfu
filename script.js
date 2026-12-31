const english = document.documentElement.lang === 'en';
const toggle = document.querySelector('.menu-btn');
const nav = document.querySelector('#nav');

function setMenu(open) {
  toggle.setAttribute('aria-expanded', String(open));
  toggle.setAttribute('aria-label', english ? (open ? 'Close menu' : 'Open menu') : (open ? '메뉴 닫기' : '메뉴 열기'));
  nav.classList.toggle('open', open);
}

toggle.addEventListener('click', (event) => {
  const open = !nav.classList.contains('open');
  setMenu(open);
  if (open && event.detail === 0) nav.querySelector('a').focus();
});
document.addEventListener('click', (event) => {
  if (!toggle.contains(event.target)) setMenu(false);
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && nav.classList.contains('open')) {
    setMenu(false);
    toggle.focus();
  }
});
document.addEventListener('focusin', (event) => {
  if (!event.target.closest('.header')) setMenu(false);
});
window.matchMedia('(min-width: 1001px)').addEventListener('change', () => setMenu(false));

const filters = document.querySelector('.filters');
if (filters) setupNews();
function setupNews() {
  const posts = document.querySelectorAll('[data-kind]');
  const moreNews = document.createElement('button');
  moreNews.className = 'show-news';
  document.querySelector('.posts').after(moreNews);
  let limit = 5;
  function showPosts() {
    const category = filters.querySelector('[aria-pressed="true"]').dataset.filter;
    let count = 0;
    for (const post of posts) {
      const matches = category === 'all' || category === post.dataset.kind;
      post.hidden = !matches || ++count > limit;
      if (post.hidden) post.open = false;
    }
    moreNews.hidden = count <= limit;
    moreNews.textContent = '소식 더 보기 (' + (count - limit) + ')';
  }
  moreNews.addEventListener('click', () => {
    limit += 10;
    showPosts();
  });
  filters.hidden = false;
  showPosts();
  filters.addEventListener('click', (event) => {
    const selected = event.target.closest('button');
    if (!selected) return;
    for (const button of filters.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button === selected));
    }
    limit = 5;
    showPosts();
  });

  const expand = document.querySelector('.more');
  expand.hidden = false;
  function showAll() {
    filters.querySelector('[data-filter="all"]').click();
    limit = Infinity;
    showPosts();
  }
  expand.onclick = showAll;
}

const resourceFilter = document.querySelector('#resource-filter');
if (resourceFilter) {
  const files = Array.from(document.querySelectorAll('#resources [data-section]'));
  function filterDocuments() {
    for (const file of files) {
      file.hidden = resourceFilter.value !== 'all' && file.dataset.section !== resourceFilter.value;
    }
    document.querySelector('#no-documents').hidden = files.some(file => !file.hidden);
  }
  resourceFilter.hidden = false;
  resourceFilter.addEventListener('change', filterDocuments);
  for (const link of document.querySelectorAll('a[href="#resources"]')) {
    link.addEventListener('click', () => {
      resourceFilter.value = 'all';
      filterDocuments();
    });
  }
  filterDocuments();
}

function revealTarget() {
  const target = document.getElementById(location.hash.slice(1));
  if (!target?.matches('details')) return;
  if (target.hidden) document.querySelector('.more').click();
  target.open = true;
  target.scrollIntoView();
}
window.addEventListener('hashchange', revealTarget);
revealTarget();

function enableAddressCopy(container, button) {
  const address = container.querySelector('.address');
  const status = container.querySelector('[role="status"]');
  button.hidden = false;
  let timer;
  button.addEventListener('click', async () => {
    clearTimeout(timer);
    try {
      await navigator.clipboard.writeText(address.textContent);
      status.textContent = english ? 'Email address copied.' : '이메일 주소를 복사했습니다.';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(address);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      status.textContent = english ? 'Copy the selected address.' : '선택한 주소를 직접 복사해 주세요.';
    }
    timer = setTimeout(() => { status.textContent = ''; }, 3000);
  });
}

enableAddressCopy(document.querySelector('.contact-line'), document.querySelector('.copy'));

// Keep the original mailto links usable if the browser cannot show a dialog.
const mailDialog = document.querySelector('#mail-options');
if (mailDialog?.showModal) {
  enableAddressCopy(mailDialog, mailDialog.querySelector('#copy-address'));
  for (const link of document.querySelectorAll('main a[href^="mailto:"], footer a[href^="mailto:"]')) {
    link.setAttribute('aria-haspopup', 'dialog');
    link.setAttribute('aria-controls', mailDialog.id);
    link.addEventListener('click', (event) => {
      event.preventDefault();
      const mail = new URL(link.href);
      const subject = mail.searchParams.get('subject') || '사무국 문의';
      const gmail = new URL('https://mail.google.com/mail/?view=cm&fs=1');
      gmail.searchParams.set('to', mail.pathname);
      gmail.searchParams.set('su', subject);

      mailDialog.querySelector('#mail-title').textContent = subject.replace(/^교수노동조합 /, '');
      mailDialog.querySelector('.address').textContent = mail.pathname;
      mailDialog.querySelector('#gmail-link').href = gmail.href;
      mailDialog.querySelector('#app-link').href = link.href;
      mailDialog.querySelector('[role="status"]').textContent = '';
      mailDialog.showModal();
    });
  }
  mailDialog.querySelector('.mail-close').addEventListener('click', () => mailDialog.close());
  mailDialog.addEventListener('click', (event) => {
    if (event.target === mailDialog) mailDialog.close();
  });
}
