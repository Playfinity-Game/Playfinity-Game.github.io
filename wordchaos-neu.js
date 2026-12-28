// WordChaos: zeigt Striche im Wortfeld, solange nichts ausgewählt ist.
(() => {
  const el = document.getElementById('wc-current');
  if (!el) return;
  const update = () => el.classList.toggle('leer', !el.textContent.trim());
  new MutationObserver(update).observe(el, { childList: true, characterData: true, subtree: true });
  update();
})();

// WordChaos: zeigt über dem Rad, wer im Chat welches Wort geraten hat (grün = richtig, rot = falsch).
(() => {
  if (typeof WordChaosGame === 'undefined') return;
  const el = document.getElementById('wc-current');
  if (!el) return;
  const sperre = /ARSCH|FICK|FOTZ|HURE|NUTTE|SEX|PENIS|VAGINA|TITT|PORN|PISS|KACK|SCHEI|ANAL|DILDO|WICHS|NAZI|NEGER|SPAST|MONGO|SCHWUL|SCHLAMPE|MÖSE|MOESE|PUFF|GEIL|KOTZ|DEPP|IDIOT|TOD$/;
  let timer = null;
  const ende = () => { clearTimeout(timer); timer = null; el.classList.remove('chat-richtig', 'chat-falsch'); };
  // Sobald der Streamer selbst zieht oder ein neues Rätsel kommt, hat das Feld wieder seinen normalen Inhalt.
  const updateCurrent = WordChaosGame.updateCurrent;
  WordChaosGame.updateCurrent = function () { ende(); return updateCurrent.apply(this, arguments); };

  const bildbar = (wort, buchstaben) => {
    const rest = buchstaben.map(b => String(b).toUpperCase());
    return [...wort.toUpperCase()].every(z => { const i = rest.indexOf(z); if (i < 0) return false; rest.splice(i, 1); return true; });
  };
  const zeige = (name, wort, richtig) => {
    ende();
    const wer = document.createElement('span'), was = document.createElement('b');
    wer.className = 'chat-name';
    wer.textContent = name + ':';
    was.textContent = wort.toUpperCase() + (richtig ? ' ✓' : ' ✗');
    el.replaceChildren(wer, was);
    void el.offsetWidth; // Wackler neu starten
    el.classList.add(richtig ? 'chat-richtig' : 'chat-falsch');
    timer = setTimeout(() => WordChaosGame.updateCurrent(), 2200);
  };

  const handleChat = WordChaosGame.handleChat;
  WordChaosGame.handleChat = function (user, text) {
    const richtig = handleChat.apply(this, arguments);
    const roh = String(text || '').trim();
    const laenge = [...roh].length;
    if (!this.initialized || PlayfinityRouter.currentScreen !== 'wordchaos' || this.selected.length) return richtig;
    if (!richtig && (this.completed || laenge < 3 || laenge > 8 || !/^\p{L}+$/u.test(roh))) return richtig;
    const wort = String(this.normalize(roh));
    // Schon gefundene Wörter, Plaudern und unschöne Wörter werden nicht angezeigt.
    if (!richtig && (this.words.includes(wort) || !bildbar(wort, this.letters) || sperre.test(wort.toUpperCase()))) return richtig;
    const name = String(user?.name || user?.nickname || user?.username || 'LIVE-Zuschauer').slice(0, 40);
    zeige(name, wort, richtig);
    return richtig;
  };
})();
