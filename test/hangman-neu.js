// Testseite Hangman: Logofarben-Verlauf und 4 Animationen beim 10. Fehlversuch (der Reihe nach).
(() => {
  const svg = document.querySelector('#screen-hangmann .hangmann-svg');
  const stage = document.getElementById('hangmann-stage');
  if (!svg || !stage || typeof HangmannGame === 'undefined') return;
  svg.insertAdjacentHTML('afterbegin',
    '<defs><linearGradient id="pf-verlauf" gradientUnits="userSpaceOnUse" x1="28" y1="0" x2="195" y2="0"><stop offset="0" stop-color="#3ee6e0"/><stop offset="1" stop-color="#b49cff"/></linearGradient></defs>');
  svg.insertAdjacentHTML('beforeend',
    '<g class="pf-extra pf-ghost"><path d="M188 92V70a19 19 0 0 1 38 0v22l-6-6-7 7-6-7-6 7-7-7z" fill="#eaf6ff"/><circle cx="200" cy="68" r="3" fill="#10182e"/><circle cx="214" cy="68" r="3" fill="#10182e"/><ellipse cx="207" cy="42" rx="13" ry="4" fill="none" stroke="#ffd95a" stroke-width="3"/><path d="M226 76q12-4 10-16" fill="none" stroke="#eaf6ff" stroke-width="5" stroke-linecap="round"/></g>' +
    '<g class="pf-extra pf-stars" fill="#ffd95a" font-size="18"><text x="126" y="40">★</text><text x="154" y="28">✦</text><text x="184" y="42">★</text></g>' +
    '<g class="pf-extra pf-tongue"><path d="M155 68h10v6a5 5 0 0 1-10 0z" fill="#ff6fa5"/></g>' +
    '<g class="pf-extra pf-balloons" stroke="#9fb4d8" stroke-width="1.5"><path fill="none" d="M160 40L130 6M160 40V-6M160 40L190 6"/><ellipse cx="128" cy="-10" rx="16" ry="20" fill="#3ee6e0" stroke="none"/><ellipse cx="160" cy="-24" rx="16" ry="20" fill="#b49cff" stroke="none"/><ellipse cx="192" cy="-10" rx="16" ry="20" fill="#ff7ab8" stroke="none"/></g>');

  const arten = ['geist', 'seil', 'flucht', 'ballon'];
  let naechste = 0;
  const zuruecksetzen = () => stage.classList.remove(...arten.map(a => 'pf-' + a));
  const finish = HangmannGame.finish;
  HangmannGame.finish = function (won) {
    const ergebnis = finish.apply(this, arguments);
    zuruecksetzen();
    if (!won) { stage.classList.add('pf-' + arten[naechste]); naechste = (naechste + 1) % arten.length; }
    return ergebnis;
  };
  const newRound = HangmannGame.newRound;
  HangmannGame.newRound = function () { zuruecksetzen(); return newRound.apply(this, arguments); };
})();
