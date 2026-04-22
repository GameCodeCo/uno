/* =========================================================================
   UNO — Game logic
   ----------------------------------------------------------------------
   Strict scope (no +4, no stacking +2, wild auto-picks random color).
   Vanilla JS only. No libraries.

   Module pattern: one big IIFE with small, focused functions.
   Persistence: localStorage snapshot after every state change.
   ========================================================================= */

(function uno() {
  'use strict';

  /* =======================================================================
     1. CONSTANTS
     ======================================================================= */
  const COLORS = ['red', 'yellow', 'green', 'blue'];
  const COLOR_NAMES = {
    red: 'Rojo',
    yellow: 'Amarillo',
    green: 'Verde',
    blue: 'Azul',
  };

  // Glyphs by type
  const SYMBOL_GLYPH = {
    skip: '\u00D8',       // slashed O (looks like no-entry)
    reverse: '\u21BA',    // anticlockwise arrow
    draw2: '+2',
    wild: 'W',
  };

  // Human-readable names for announcements
  const SYMBOL_NAME = {
    skip: 'Salto',
    reverse: 'Reversa',
    draw2: '+2',
    wild: 'Comodín',
  };

  const PLAYERS = [
    { id: 'player', name: 'Vos', isAI: false, position: 'bottom' },
    { id: 'opp-left', name: 'IA Verde', isAI: true, position: 'left' },
    { id: 'opp-top', name: 'IA Azul', isAI: true, position: 'top' },
    { id: 'opp-right', name: 'IA Rojo', isAI: true, position: 'right' },
  ];

  const STORAGE_KEY = 'uno:game:v1';
  const AI_DELAY_MS = 700;
  const HAND_SIZE = 7;

  /* =======================================================================
     2. STATE
     ======================================================================= */
  /** @type {ReturnType<typeof createInitialState>} */
  let state = null;

  function createInitialState() {
    return {
      deck: [],             // draw pile (top = index 0)
      discard: [],          // discard pile (top = last index)
      hands: {              // per-player card arrays
        'player': [],
        'opp-left': [],
        'opp-top': [],
        'opp-right': [],
      },
      currentIndex: 0,      // 0 = player, then rotates
      direction: 1,         // +1 clockwise, -1 counter-clockwise
      activeColor: null,    // effective top color (from wild it may change)
      pendingDraw: 0,       // pending draws for next player (from +2)
      pendingSkip: false,   // whether next player loses turn (from skip / +2)
      winner: null,
      phase: 'intro',       // intro | playing | finished
      stats: {
        turns: 0,
        played: 0,
        specials: 0,
        drawn: 0,
      },
      selected: 0,          // index into player's hand for keyboard nav
      // ephemeral UI flags (not strictly state but handy to persist for restore)
    };
  }

  /* =======================================================================
     3. DOM REFS
     ======================================================================= */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const els = {
    body: document.body,
    intro: $('#intro'),
    startBtn: $('#start-button'),
    helpBtnIntro: $('#help-button-intro'),
    helpBtn: $('#help-button'),
    themeBtn: $('#theme-button'),
    newGameBtn: $('#new-game-button'),
    sayUnoBtn: $('#say-uno-button'),
    passBtn: $('#pass-button'),
    playAgainBtn: $('#play-again-button'),

    drawPile: $('#draw-pile'),
    drawCount: $('[data-draw-count]'),
    discardPile: $('#discard-pile'),

    turnLabel: $('#turn-label'),
    directionIndicator: $('#direction-indicator'),
    eventLog: $('#event-log'),
    srLive: $('#sr-live'),

    playerHand: $('#player-hand'),
    playerRoot: $('#player'),
    playerCount: $('#player .player__count'),
    opponents: {
      'opp-left': $('#opponent-left'),
      'opp-top': $('#opponent-top'),
      'opp-right': $('#opponent-right'),
    },

    toastStack: $('#toast-stack'),

    wildFlash: $('#wild-flash'),
    wildSwatch: $('[data-wild-swatch]'),
    wildName: $('[data-wild-name]'),

    resultModal: $('#result-modal'),
    resultTitle: $('#result-title'),
    resultSubtitle: $('#result-subtitle'),
    confettiCanvas: $('#confetti-canvas'),

    helpModal: $('#help-modal'),
  };

  /* =======================================================================
     4. BUILD DECK
     ----------------------------------------------------------------------
     Spec (104 cards):
       Per color (4 colors):
         1x 0
         2x of 1-9   (18)
         2x skip     (2)
         2x reverse  (2)
         2x draw2    (2)
         => 25 per color
       4x wild
       => 100 + 4 = 104
     ======================================================================= */
  function buildDeck() {
    const deck = [];
    let id = 0;
    const makeCard = (color, type, value = null) => ({
      id: `c${id++}`,
      color,           // 'red'|'yellow'|'green'|'blue'|null (for wild)
      type,            // 'number' | 'skip' | 'reverse' | 'draw2' | 'wild'
      value,           // number 0-9 for type 'number', else null
    });

    for (const color of COLORS) {
      deck.push(makeCard(color, 'number', 0));
      for (let n = 1; n <= 9; n++) {
        deck.push(makeCard(color, 'number', n));
        deck.push(makeCard(color, 'number', n));
      }
      deck.push(makeCard(color, 'skip'));
      deck.push(makeCard(color, 'skip'));
      deck.push(makeCard(color, 'reverse'));
      deck.push(makeCard(color, 'reverse'));
      deck.push(makeCard(color, 'draw2'));
      deck.push(makeCard(color, 'draw2'));
    }

    for (let i = 0; i < 4; i++) deck.push(makeCard(null, 'wild'));

    return deck;
  }

  /* =======================================================================
     5. UTILITIES
     ======================================================================= */
  function shuffle(array) {
    for (let i = array.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
  }

  function pickRandom(list) {
    return list[Math.floor(Math.random() * list.length)];
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function prefersReducedMotion() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function getPlayer(idx) {
    return PLAYERS[((idx % PLAYERS.length) + PLAYERS.length) % PLAYERS.length];
  }

  function nextIndex(from, direction = state.direction, steps = 1) {
    const n = PLAYERS.length;
    return ((from + direction * steps) % n + n) % n;
  }

  /** Top card on discard */
  function topCard() {
    return state.discard[state.discard.length - 1] ?? null;
  }

  /** Can a card legally be played on the current top? */
  function isPlayable(card) {
    const top = topCard();
    if (!top) return true;
    if (card.type === 'wild') return true;
    if (card.color === state.activeColor) return true;
    // Match number/symbol (only if both are same type)
    if (card.type === 'number' && top.type === 'number' && card.value === top.value) return true;
    if (card.type !== 'number' && card.type === top.type) return true;
    return false;
  }

  /* =======================================================================
     6. INIT / DEAL
     ======================================================================= */
  function startNewGame() {
    state = createInitialState();
    state.deck = shuffle(buildDeck());

    // Deal 7 to each player
    for (let i = 0; i < HAND_SIZE; i++) {
      for (const p of PLAYERS) {
        state.hands[p.id].push(state.deck.pop());
      }
    }

    // Flip first discard (re-draw if it lands as wild to simplify? spec says apply wild auto-random)
    let first = state.deck.pop();
    // We keep the first card even if action — the spec is explicit.
    state.discard.push(first);

    // Establish active color
    if (first.type === 'wild') {
      const color = pickRandom(COLORS);
      state.activeColor = color;
      first.wildColor = color; // stored so UI reflects it
    } else {
      state.activeColor = first.color;
    }

    state.currentIndex = 0; // human starts
    state.direction = 1;
    state.phase = 'playing';

    // Apply first card effect on starting player
    // (skip/reverse/+2 act as if previous player played it)
    applyStartingCardEffect(first);

    saveState();
    render();
    announceTurn();
    maybeRunAI();
  }

  function applyStartingCardEffect(first) {
    if (first.type === 'skip') {
      logEvent(`La primera carta es Salto. Perdés el turno inicial.`);
      state.currentIndex = nextIndex(state.currentIndex);
    } else if (first.type === 'reverse') {
      state.direction *= -1;
      logEvent('La primera carta es Reversa. Dirección invertida desde el arranque.');
    } else if (first.type === 'draw2') {
      logEvent('La primera carta es +2. Robás 2 y perdés el turno.');
      drawCards('player', 2);
      state.currentIndex = nextIndex(state.currentIndex);
    }
  }

  /* =======================================================================
     7. DRAW
     ======================================================================= */
  function drawCards(playerId, count, animate = false) {
    let drawn = [];
    for (let i = 0; i < count; i++) {
      if (state.deck.length === 0) reshuffleFromDiscard();
      if (state.deck.length === 0) break; // truly out (shouldn't happen)
      const card = state.deck.pop();
      state.hands[playerId].push(card);
      drawn.push(card);
    }
    if (playerId === 'player') state.stats.drawn += drawn.length;
    return drawn;
  }

  function reshuffleFromDiscard() {
    if (state.discard.length <= 1) return;
    const top = state.discard.pop();
    const toShuffle = state.discard;
    // Clear wildColor before reshuffle so they work generically
    for (const c of toShuffle) if (c.type === 'wild') delete c.wildColor;
    state.deck = shuffle(toShuffle);
    state.discard = [top];
    logEvent('Remezclando la pila de descarte en el mazo.');
  }

  /* =======================================================================
     8. PLAY A CARD
     ======================================================================= */
  function playCard(playerId, cardId, opts = {}) {
    const hand = state.hands[playerId];
    const idx = hand.findIndex((c) => c.id === cardId);
    if (idx === -1) return false;
    const card = hand[idx];
    if (!isPlayable(card)) return false;

    // For wild, pick random color (SPEC: auto-assigns random)
    if (card.type === 'wild') {
      const color = pickRandom(COLORS);
      card.wildColor = color;
      state.activeColor = color;
      showWildFlash(color);
    } else {
      state.activeColor = card.color;
    }

    hand.splice(idx, 1);
    state.discard.push(card);
    state.stats.played += 1;
    if (card.type !== 'number') state.stats.specials += 1;

    // Win check
    if (hand.length === 0) {
      state.winner = playerId;
      state.phase = 'finished';
      const who = playerId === 'player' ? 'Ganaste' : `Perdiste — ${playerName(playerId)} se quedo sin cartas`;
      logEvent(who);
      saveState();
      render();
      showResult(playerId === 'player');
      return true;
    }

    // UNO detection (exactly 1 card remaining)
    if (hand.length === 1) {
      toastUno(playerName(playerId));
    }

    // Apply effect to next player
    applyEffect(card);

    // Advance turn (unless pendingSkip already skipped)
    advanceTurn();

    saveState();
    render();
    announceTurn();

    if (!opts.suppressAI) maybeRunAI();
    return true;
  }

  function applyEffect(card) {
    const nextIdx = nextIndex(state.currentIndex);
    const nextId = PLAYERS[nextIdx].id;
    const nextName = PLAYERS[nextIdx].name;

    switch (card.type) {
      case 'skip':
        logEvent(`${playerName(playerByIndex())} jugó Salto — ${nextName} pierde el turno.`);
        state.pendingSkip = true;
        break;
      case 'reverse': {
        state.direction *= -1;
        flashDirection();
        logEvent(`${playerName(playerByIndex())} jugó Reversa — dirección invertida.`);
        break;
      }
      case 'draw2':
        logEvent(`${playerName(playerByIndex())} jugó +2 — ${nextName} roba 2 y pierde el turno.`);
        drawCards(nextId, 2);
        state.pendingSkip = true;
        break;
      case 'wild':
        logEvent(`${playerName(playerByIndex())} jugó Comodín — color nuevo: ${COLOR_NAMES[state.activeColor]}.`);
        break;
      default:
        // number: nothing
        break;
    }
  }

  /** Advance currentIndex taking pendingSkip into account */
  function advanceTurn() {
    if (state.pendingSkip) {
      state.currentIndex = nextIndex(state.currentIndex, state.direction, 2);
      state.pendingSkip = false;
    } else {
      state.currentIndex = nextIndex(state.currentIndex);
    }
    state.stats.turns += 1;
  }

  /** Current player index (who just acted) — it's whoever currentIndex pointed at BEFORE advanceTurn */
  // We need to know who played to announce; capture it in applyEffect before advance.
  // Simpler: applyEffect uses currentIndex which is still the actor, because we call applyEffect
  // before advanceTurn. Keeping it consistent.
  function playerByIndex() {
    return PLAYERS[state.currentIndex].id;
  }
  function playerName(id) {
    return PLAYERS.find((p) => p.id === id)?.name ?? id;
  }

  /* =======================================================================
     9. HUMAN ACTIONS
     ======================================================================= */
  function humanPlay(cardId) {
    if (state.phase !== 'playing') return;
    if (playerByIndex() !== 'player') return;
    const hand = state.hands['player'];
    const card = hand.find((c) => c.id === cardId);
    if (!card || !isPlayable(card)) {
      announce(`Esa carta no se puede jugar ahora`);
      return;
    }
    // Animate then commit (animation is visual only; state is committed immediately)
    animatePlay(card, 'player').then(() => {
      playCard('player', cardId);
    });
  }

  function humanDraw() {
    if (state.phase !== 'playing') return;
    if (playerByIndex() !== 'player') return;

    els.drawPile?.classList.add('is-pressed');
    setTimeout(() => els.drawPile?.classList.remove('is-pressed'), 260);

    const [drawn] = drawCards('player', 1);
    if (!drawn) return;

    logEvent('Robaste una carta.');
    saveState();
    render();

    // If playable, offer to play automatically after a beat
    if (isPlayable(drawn)) {
      announce(`Robaste ${describeCard(drawn)}. Tiralo!`);
      // Keep human in control — do not auto-pass; they can click or pass
      // Selection focuses on the drawn card for convenience
      const idx = state.hands['player'].findIndex((c) => c.id === drawn.id);
      if (idx !== -1) {
        state.selected = idx;
        render();
      }
      return;
    }

    // Not playable -> pass turn
    announce(`Robaste y no se puede tirar. Pasa el turno.`);
    // Advance without playing
    state.currentIndex = nextIndex(state.currentIndex);
    state.stats.turns += 1;
    saveState();
    render();
    announceTurn();
    maybeRunAI();
  }

  /* =======================================================================
     10. AI
     ----------------------------------------------------------------------
     Heuristic:
       - Play a non-wild card if possible; among them prefer specials:
         +2 > skip > reverse > number (highest value first)
       - Only play wild if no other playable card
       - If nothing playable, draw 1. If drawn is playable, play it.
     ======================================================================= */
  function pickAICard(hand) {
    const playable = hand.filter(isPlayable);
    if (playable.length === 0) return null;

    const priority = (c) => {
      if (c.type === 'draw2') return 40;
      if (c.type === 'skip') return 30;
      if (c.type === 'reverse') return 20;
      if (c.type === 'number') return 10 + (c.value ?? 0);
      if (c.type === 'wild') return 0; // last resort
      return 0;
    };

    // Prefer non-wild matches first
    const nonWild = playable.filter((c) => c.type !== 'wild');
    const pool = nonWild.length > 0 ? nonWild : playable;

    pool.sort((a, b) => priority(b) - priority(a));
    return pool[0];
  }

  async function maybeRunAI() {
    while (state.phase === 'playing' && playerByIndex() !== 'player') {
      await wait(AI_DELAY_MS);
      // Re-check phase (user may have started new game mid-wait)
      if (state.phase !== 'playing') return;
      aiTakeTurn();
    }
  }

  function aiTakeTurn() {
    const id = playerByIndex();
    const hand = state.hands[id];
    const pick = pickAICard(hand);
    if (pick) {
      // Animate then commit — we use a lightweight animation by re-rendering
      playCard(id, pick.id, { suppressAI: true });
      return;
    }
    // Otherwise, draw 1
    const [drawn] = drawCards(id, 1);
    logEvent(`${playerName(id)} roba una carta.`);
    if (drawn && isPlayable(drawn)) {
      playCard(id, drawn.id, { suppressAI: true });
      return;
    }
    // Pass
    state.currentIndex = nextIndex(state.currentIndex);
    state.stats.turns += 1;
    saveState();
    render();
    announceTurn();
  }

  /* =======================================================================
     11. RENDER
     ======================================================================= */
  function render() {
    if (!state) return;

    renderPlayerHand();
    renderOpponents();
    renderDiscard();
    renderDrawPile();
    renderTurn();
    renderDirection();
    renderUnoBadges();
    updateButtons();
  }

  function renderPlayerHand() {
    const hand = state.hands['player'] ?? [];
    els.playerHand.innerHTML = '';
    if (state.selected >= hand.length) state.selected = Math.max(0, hand.length - 1);

    hand.forEach((card, idx) => {
      const li = document.createElement('li');
      li.appendChild(buildCardEl(card, {
        isPlayer: true,
        isPlayable: isPlayable(card) && playerByIndex() === 'player',
        isFocused: idx === state.selected && playerByIndex() === 'player',
        onClick: () => humanPlay(card.id),
      }));
      els.playerHand.appendChild(li);
    });

    els.playerCount.textContent = `${hand.length} carta${hand.length === 1 ? '' : 's'}`;
  }

  function renderOpponents() {
    for (const [pid, rootEl] of Object.entries(els.opponents)) {
      const hand = state.hands[pid] ?? [];
      const handEl = rootEl.querySelector('[data-hand]');
      const countEl = rootEl.querySelector('[data-count]');

      handEl.innerHTML = '';
      // Show up to 7 mini backs (more than that clutters)
      const visible = Math.min(hand.length, 7);
      for (let i = 0; i < visible; i++) {
        const li = document.createElement('li');
        const back = document.createElement('span');
        back.className = 'card card--back card--mini';
        back.setAttribute('aria-hidden', 'true');
        const logo = document.createElement('span');
        logo.className = 'card__back-logo';
        logo.textContent = 'UNO';
        back.appendChild(logo);
        li.appendChild(back);
        handEl.appendChild(li);
      }

      countEl.textContent = `${hand.length} carta${hand.length === 1 ? '' : 's'}`;

      // Active ring
      rootEl.classList.toggle('opponent--active', playerByIndex() === pid);
    }

    els.playerRoot.classList.toggle('player--active', playerByIndex() === 'player');
  }

  function renderDiscard() {
    const top = topCard();
    if (!top) return;

    // Keep the color ring and label, replace the card element
    const existing = els.discardPile.querySelector('.card:not(.pile__color-ring)');
    if (existing && !existing.classList.contains('pile__color-ring')) {
      existing.remove();
    }

    const color = top.type === 'wild' ? (top.wildColor ?? state.activeColor) : top.color;
    els.discardPile.dataset.color = color ?? 'red';

    const card = buildCardEl(top, { faceUp: true, wildColor: top.wildColor });
    card.classList.add('card--landing');
    // Insert before the label (label is last text node)
    els.discardPile.insertBefore(card, els.discardPile.querySelector('.pile__label'));
  }

  function renderDrawPile() {
    els.drawCount.textContent = String(state.deck.length);
  }

  function renderTurn() {
    const id = playerByIndex();
    els.turnLabel.textContent = id === 'player' ? 'Tu turno' : `Turno de ${playerName(id)}`;
  }

  function renderDirection() {
    els.directionIndicator.textContent = state.direction === 1 ? '\u21BB' : '\u21BA';
    els.directionIndicator.setAttribute('aria-label', state.direction === 1 ? 'Horario' : 'Antihorario');
  }

  function renderUnoBadges() {
    for (const p of PLAYERS) {
      const isUno = state.hands[p.id].length === 1;
      const root = p.id === 'player' ? els.playerRoot : els.opponents[p.id];
      if (p.id === 'player') {
        root.classList.toggle('player--uno', isUno);
      } else {
        root.classList.toggle('opponent--uno', isUno);
      }
    }
  }

  function updateButtons() {
    const myTurn = playerByIndex() === 'player' && state.phase === 'playing';
    els.passBtn.disabled = !myTurn;
    els.drawPile.disabled = !myTurn;
    els.sayUnoBtn.disabled = !(state.hands['player'].length === 1);
  }

  /* =======================================================================
     12. CARD ELEMENT BUILDER
     ======================================================================= */
  function buildCardEl(card, options = {}) {
    const {
      isPlayer = false,
      isPlayable: playable = false,
      isFocused = false,
      onClick = null,
      faceUp = true,
      wildColor = null,
    } = options;

    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'card';

    // Color class
    const effectiveColor = card.type === 'wild'
      ? 'wild'
      : card.color;
    el.classList.add(`card--${effectiveColor}`);

    // If it's a wild on the discard pile and has a picked color, reflect it via the ring (already handled via dataset)
    // Keep the card visual as the 4-color splash so it's recognizable as a wild.

    // Glyph content
    const glyphVal = card.type === 'number'
      ? String(card.value)
      : SYMBOL_GLYPH[card.type];

    // Corners
    const tl = document.createElement('span');
    tl.className = 'card__corner card__corner--tl';
    tl.textContent = glyphVal;
    const br = document.createElement('span');
    br.className = 'card__corner card__corner--br';
    br.textContent = glyphVal;

    // Central oval + glyph
    const oval = document.createElement('span');
    oval.className = 'card__oval';
    const glyph = document.createElement('span');
    glyph.className = 'card__glyph';
    glyph.textContent = glyphVal;
    oval.appendChild(glyph);

    el.appendChild(tl);
    el.appendChild(oval);
    el.appendChild(br);

    // Accessibility
    el.setAttribute('aria-label', describeCard(card));
    if (isPlayer) {
      el.setAttribute('role', 'option');
      el.setAttribute('aria-selected', isFocused ? 'true' : 'false');
    }

    if (!isPlayer) {
      el.setAttribute('tabindex', '-1');
    }

    // Interactivity
    if (isPlayer) {
      if (playable) {
        el.classList.add('card--playable');
      } else if (playerByIndex() === 'player') {
        el.classList.add('card--unplayable');
      }
      if (isFocused) el.classList.add('card--focus');

      if (onClick) {
        el.addEventListener('click', () => onClick());
      }
    }

    if (!faceUp) {
      el.classList.add('card--back');
    }

    return el;
  }

  function describeCard(card) {
    if (card.type === 'wild') {
      const c = card.wildColor ? ` (color ${COLOR_NAMES[card.wildColor]})` : '';
      return `Carta comodín${c}`;
    }
    const colorName = COLOR_NAMES[card.color] ?? '';
    if (card.type === 'number') return `Carta ${colorName} ${card.value}`;
    return `Carta ${colorName} ${SYMBOL_NAME[card.type]}`;
  }

  /* =======================================================================
     13. ANIMATIONS (card play / draw flashes)
     ======================================================================= */
  function animatePlay(card, playerId) {
    // For now we rely on the landing animation on the discard side for visual feedback.
    // For the player, we add a brief "playing" class to the source element.
    if (prefersReducedMotion()) return Promise.resolve();

    const cardEls = $$('#player-hand .card');
    const srcEl = cardEls.find((el) => el.getAttribute('aria-label') === describeCard(card));
    if (!srcEl) return Promise.resolve();

    return new Promise((resolve) => {
      srcEl.classList.add('card--playing');
      srcEl.addEventListener('animationend', () => resolve(), { once: true });
      // Safety timeout
      setTimeout(resolve, 400);
    });
  }

  function flashDirection() {
    els.directionIndicator.classList.add('flipping');
    setTimeout(() => els.directionIndicator.classList.remove('flipping'), 500);
  }

  function showWildFlash(color) {
    const colorMap = {
      red: 'var(--uno-red)',
      yellow: 'var(--uno-yellow)',
      green: 'var(--uno-green)',
      blue: 'var(--uno-blue)',
    };
    els.wildSwatch.style.background = colorMap[color];
    els.wildName.textContent = COLOR_NAMES[color];
    els.wildFlash.dataset.active = 'true';
    setTimeout(() => {
      els.wildFlash.dataset.active = 'false';
    }, 1100);
  }

  /* =======================================================================
     14. TOASTS / LOG / SR
     ======================================================================= */
  function toast(msg, variant = 'info') {
    const el = document.createElement('div');
    el.className = `toast toast--${variant}`;
    el.textContent = msg;
    els.toastStack.appendChild(el);
    setTimeout(() => el.remove(), 3000);
  }

  function toastUno(who) {
    const el = document.createElement('div');
    el.className = 'toast toast--uno';
    el.textContent = `¡UNO! ${who === 'Vos' ? 'Te queda una sola.' : `${who} canta UNO.`}`;
    els.toastStack.appendChild(el);
    setTimeout(() => el.remove(), 3000);
  }

  function logEvent(msg) {
    const p = document.createElement('p');
    p.className = 'center__log-item';
    p.textContent = msg;
    els.eventLog.appendChild(p);
    // Keep only last 4
    while (els.eventLog.children.length > 4) {
      els.eventLog.firstChild?.remove();
    }
    announce(msg);
  }

  function announce(msg) {
    els.srLive.textContent = msg;
  }

  function announceTurn() {
    const id = playerByIndex();
    announce(id === 'player' ? 'Tu turno' : `Turno de ${playerName(id)}`);
  }

  /* =======================================================================
     15. RESULT MODAL + CONFETTI
     ======================================================================= */
  function showResult(won) {
    els.resultTitle.textContent = won ? '¡Ganaste!' : '¡Perdiste!';
    els.resultSubtitle.textContent = won
      ? 'Dejaste sin cartas a toda la mesa.'
      : `${playerName(state.winner)} se quedo sin cartas primero.`;

    // Populate stats
    for (const [key, value] of Object.entries(state.stats)) {
      const node = els.resultModal.querySelector(`[data-stat="${key}"]`);
      if (node) node.textContent = String(value);
    }

    openModal(els.resultModal);

    if (won && !prefersReducedMotion()) {
      startConfetti();
    }
  }

  /* --- Confetti (lightweight canvas burst) --- */
  let confettiRAF = null;
  function startConfetti() {
    const canvas = els.confettiCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const resize = () => {
      canvas.width = canvas.offsetWidth;
      canvas.height = canvas.offsetHeight;
    };
    resize();
    window.addEventListener('resize', resize, { once: true });

    const particles = [];
    const colors = ['#ef4444', '#eab308', '#10b981', '#3b82f6', '#ffffff', '#f59e0b'];
    for (let i = 0; i < 140; i++) {
      particles.push({
        x: canvas.width / 2,
        y: canvas.height / 2,
        vx: (Math.random() - 0.5) * 10,
        vy: (Math.random() * -10) - 2,
        g: 0.2 + Math.random() * 0.18,
        size: 4 + Math.random() * 6,
        color: colors[Math.floor(Math.random() * colors.length)],
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 0.2,
        life: 0,
      });
    }

    const tick = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let alive = 0;
      for (const p of particles) {
        p.vy += p.g;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vrot;
        p.life += 1;
        if (p.y < canvas.height + 20 && p.life < 260) alive += 1;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.5);
        ctx.restore();
      }
      if (alive > 0) confettiRAF = requestAnimationFrame(tick);
      else ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
    confettiRAF = requestAnimationFrame(tick);
  }

  function stopConfetti() {
    if (confettiRAF) cancelAnimationFrame(confettiRAF);
    confettiRAF = null;
    const ctx = els.confettiCanvas.getContext('2d');
    ctx.clearRect(0, 0, els.confettiCanvas.width, els.confettiCanvas.height);
  }

  /* =======================================================================
     16. MODALS
     ======================================================================= */
  function openModal(modalEl) {
    modalEl.hidden = false;
    const focusable = modalEl.querySelector('.btn');
    focusable?.focus();
    document.addEventListener('keydown', trapEscape);
  }
  function closeModal(modalEl) {
    modalEl.hidden = true;
    document.removeEventListener('keydown', trapEscape);
    stopConfetti();
  }
  function trapEscape(e) {
    if (e.key === 'Escape') {
      [els.resultModal, els.helpModal].forEach((m) => { if (!m.hidden) closeModal(m); });
    }
  }

  /* =======================================================================
     17. PERSISTENCE
     ======================================================================= */
  function saveState() {
    try {
      const snapshot = clone(state);
      snapshot.selected = 0;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    } catch (e) { /* storage disabled / full */ }
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      // Basic sanity checks
      if (!parsed || !parsed.deck || !parsed.hands) return null;
      return parsed;
    } catch (e) {
      return null;
    }
  }

  function clearState() {
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
  }

  /* =======================================================================
     18. EVENT BINDINGS
     ======================================================================= */
  function bindEvents() {
    els.startBtn?.addEventListener('click', () => {
      els.body.dataset.phase = 'playing';
      startNewGame();
    });
    els.helpBtnIntro?.addEventListener('click', () => openModal(els.helpModal));
    els.helpBtn?.addEventListener('click', () => openModal(els.helpModal));

    els.themeBtn?.addEventListener('click', () => {
      const current = els.body.classList.contains('theme-dark') ? 'dark' : 'light';
      const next = current === 'dark' ? 'light' : 'dark';
      els.body.classList.remove('theme-dark', 'theme-light');
      els.body.classList.add(`theme-${next}`);
      try { localStorage.setItem('uno:theme', next); } catch (e) {}
    });

    els.newGameBtn?.addEventListener('click', () => {
      clearState();
      els.body.dataset.phase = 'playing';
      closeModal(els.resultModal);
      startNewGame();
    });
    els.playAgainBtn?.addEventListener('click', () => {
      clearState();
      closeModal(els.resultModal);
      startNewGame();
    });

    $$('[data-close-modal]').forEach((el) => {
      el.addEventListener('click', (e) => {
        const modal = el.closest('.modal');
        if (modal) closeModal(modal);
      });
    });

    els.drawPile?.addEventListener('click', humanDraw);
    els.passBtn?.addEventListener('click', humanDraw);
    els.sayUnoBtn?.addEventListener('click', () => {
      if (state.hands['player'].length === 1) {
        toastUno('Vos');
      }
    });

    document.addEventListener('keydown', onKey);
  }

  function onKey(e) {
    // Only during play
    if (state?.phase !== 'playing') {
      if (e.key.toLowerCase() === 'n') els.newGameBtn.click();
      return;
    }

    const hand = state.hands['player'];
    const myTurn = playerByIndex() === 'player';

    switch (e.key) {
      case 'ArrowLeft':
      case 'ArrowRight': {
        if (!myTurn || hand.length === 0) return;
        e.preventDefault();
        const step = e.key === 'ArrowRight' ? 1 : -1;
        state.selected = (state.selected + step + hand.length) % hand.length;
        render();
        break;
      }
      case 'Enter':
      case ' ': {
        if (!myTurn || hand.length === 0) return;
        e.preventDefault();
        const card = hand[state.selected];
        if (card && isPlayable(card)) humanPlay(card.id);
        else announce('Esa carta no se puede jugar');
        break;
      }
      case 'd':
      case 'D':
        if (myTurn) humanDraw();
        break;
      case 'n':
      case 'N':
        els.newGameBtn.click();
        break;
      default:
        break;
    }
  }

  /* =======================================================================
     19. RESTORE FROM STORAGE
     ======================================================================= */
  function tryRestore() {
    const saved = loadState();
    if (!saved) return false;
    if (saved.phase !== 'playing') return false;

    state = saved;
    // If an AI was about to play, cede to the player for safety
    if (playerByIndex() !== 'player') {
      // Find nearest player turn — simplest: spin direction forward until we hit player OR max 4 steps
      // But cleanest UX: just give it to the human.
      state.currentIndex = 0;
    }
    state.pendingSkip = false;
    els.body.dataset.phase = 'playing';
    render();
    announceTurn();
    return true;
  }

  /* =======================================================================
     20. BOOT
     ======================================================================= */
  function restoreTheme() {
    try {
      const t = localStorage.getItem('uno:theme');
      if (t === 'light') {
        els.body.classList.remove('theme-dark');
        els.body.classList.add('theme-light');
      }
    } catch (e) {}
  }

  function boot() {
    restoreTheme();
    bindEvents();

    // Try restoring a game in progress
    if (tryRestore()) {
      // Fine — game is restored and visible. Intro is hidden via data-phase.
      return;
    }

    // Otherwise stay in intro; game starts on click.
  }

  // DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  /* =======================================================================
     21. DEV SELF-TEST (runs only via ?test=1)
     ----------------------------------------------------------------------
     A few quick invariants to validate in the console during development.
     ======================================================================= */
  if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('test') === '1') {
    const d = buildDeck();
    console.group('[UNO dev tests]');
    console.log('Deck size:', d.length, '(expect 104)');
    const byType = d.reduce((acc, c) => { acc[c.type] = (acc[c.type] ?? 0) + 1; return acc; }, {});
    console.log('By type:', byType);
    const byColor = d.reduce((acc, c) => { acc[c.color ?? 'wild'] = (acc[c.color ?? 'wild'] ?? 0) + 1; return acc; }, {});
    console.log('By color:', byColor);
    const zeros = d.filter((c) => c.type === 'number' && c.value === 0).length;
    console.log('Zeros total:', zeros, '(expect 4, one per color)');
    console.groupEnd();
  }
})();
