// Testdesign: entfernt die Emojis vor den Menüpunkten, die Symbole kommen aus design-neu.css.
if (!document.body.classList.contains('stream-mode')) {
  document.querySelectorAll('.app-menu > button[data-menu-action]').forEach((button) => {
    button.textContent = button.textContent.replace(/^[^\p{L}]+/u, '');
  });
}
