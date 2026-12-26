// Testdesign: zeigt Striche im Wortfeld, solange nichts ausgewählt ist.
(() => {
  const el = document.getElementById('wc-current');
  if (!el) return;
  const update = () => el.classList.toggle('leer', !el.textContent.trim());
  new MutationObserver(update).observe(el, { childList: true, characterData: true, subtree: true });
  update();
})();
