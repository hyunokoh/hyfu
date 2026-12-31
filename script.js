const toggle = document.querySelector('.menu-btn');
const nav = document.querySelector('#nav');

function setMenu(open) {
  toggle.setAttribute('aria-expanded', String(open));
  toggle.setAttribute('aria-label', open ? '메뉴 닫기' : '메뉴 열기');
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
const posts = document.querySelectorAll('[data-kind]');
filters.hidden = false;
filters.addEventListener('click', (event) => {
  const selected = event.target.closest('button');
  if (!selected) return;
  const category = selected.dataset.filter;
  for (const button of filters.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button === selected));
  }
  for (const post of posts) {
    post.hidden = category !== 'all' && category !== post.dataset.kind;
    if (post.hidden) post.open = false;
  }
});

const copy = document.querySelector('.copy');
if (navigator.clipboard?.writeText) {
  copy.hidden = false;
  const address = copy.previousElementSibling;
  const status = copy.nextElementSibling;
  let timer;
  copy.addEventListener('click', async () => {
    clearTimeout(timer);
    try {
      await navigator.clipboard.writeText(address.textContent);
      status.textContent = '이메일 주소를 복사했습니다.';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(address);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      status.textContent = '선택한 주소를 직접 복사해 주세요.';
    }
    timer = setTimeout(() => { status.textContent = ''; }, 3000);
  });
}
