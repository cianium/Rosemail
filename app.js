'use strict';

(() => {
  const content = window.ROSES_CONTENT;
  if (!content) {
    console.error('فایل content.js بارگذاری نشده است.');
    return;
  }

  const byId = (id) => document.getElementById(id);
  const stages = {
    cover: byId('coverStage'),
    letter: byId('letterStage'),
    invite: byId('inviteStage'),
    final: byId('finalStage')
  };
  const media = byId('music');
  const musicButton = byId('musicBtn');
  const musicLabel = byId('musicLabel');
  const envelope = byId('openEnvelope');
  const decline = byId('declineBtn');
  const reply = byId('inviteReply');
  const draft = byId('smsDraft');
  const message = content.smsText.replace('{date}', content.date).replace('{time}', content.time);

  let currentStage = 'cover';
  let opening = false;
  let attempts = 0;
  // Enter and leave the bottom row on the left, away from the SMS link.
  const route = ['start', 'left', 'right', 'middle', 'left'];

  function setCopy(container, paragraphs) {
    container.replaceChildren();
    for (const paragraph of paragraphs) {
      const el = document.createElement('p');
      el.textContent = paragraph;
      container.appendChild(el);
    }
  }

  function applyContent() {
    byId('letterTitle').textContent = content.letterTitle;
    setCopy(byId('letterBody'), content.letterParagraphs);
    byId('dateDisplay').textContent = content.date;
    byId('timeDisplay').textContent = content.time;
    draft.textContent = message;
    byId('smsNumber').textContent = content.smsRecipient;
    const smsLink = makeSmsLink();
    byId('acceptBtn').href = smsLink;
    byId('retryBtn').href = smsLink;
  }

  function showStage(target) {
    if (!stages[target]) return;
    currentStage = target;
    document.body.dataset.stage = target;
    if (target === 'cover') document.body.classList.remove('is-opening-letter');
    for (const [name, section] of Object.entries(stages)) {
      const active = name === target;
      section.classList.toggle('is-active', active);
      section.inert = !active;
      section.setAttribute('aria-hidden', String(!active));
    }
    const activeProgress = target === 'cover' ? 'letter' : target;
    document.querySelectorAll('[data-progress]').forEach((item) => {
      item.classList.toggle('is-current', item.dataset.progress === activeProgress);
    });
    byId('stepNumber').textContent = target === 'invite' ? '02 / 03' : target === 'final' ? '03 / 03' : '01 / 03';
    window.scrollTo({ top: 0, behavior: 'instant' });
    const focus = target === 'letter' ? byId('letterCard') :
      target === 'invite' ? byId('inviteTitle') :
      target === 'final' ? byId('finalTitle') : byId('openEnvelope');
    if (!focus.matches('button, input, select, textarea, a[href]') && !focus.hasAttribute('tabindex')) {
      focus.setAttribute('tabindex', '-1');
    }
    focus.focus({ preventScroll: true });
  }

  function updateMusicButton() {
    const isPlaying = !media.paused;
    musicButton.setAttribute('aria-pressed', String(isPlaying));
    musicButton.setAttribute('aria-label', isPlaying ? 'توقف موسیقی' : 'پخش موسیقی');
    musicLabel.textContent = isPlaying ? 'توقف' : 'موسیقی';
  }

  async function startMusic() {
    try { await media.play(); }
    catch { updateMusicButton(); }
  }

  function openLetter() {
    if (opening || currentStage !== 'cover') return;
    opening = true;
    envelope.disabled = true;
    envelope.classList.add('is-opening');
    document.body.classList.add('is-opening-letter');
    // A user interaction is necessary for playback on mobile browsers.
    if (media.paused) void startMusic();
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.setTimeout(() => {
      showStage('letter');
      byId('letterCard').scrollTop = 0;
      opening = false;
    }, reducedMotion ? 25 : 1050);
  }

  function makeSmsLink() {
    const recipient = String(content.smsRecipient).trim();
    const address = /^\+?[0-9]{6,15}$/.test(recipient) ? recipient : '';
    // iPadOS may request a desktop user agent.
    const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const separator = appleMobile ? '&' : '?';
    return `sms:${address}${separator}body=${encodeURIComponent(message)}`;
  }

  function showInvitation() {
    attempts = 0;
    decline.dataset.position = route[0];
    reply.textContent = content.invitation;
    showStage('invite');
  }

  function tease() {
    reply.textContent = content.replies[attempts % content.replies.length];
    attempts += 1;
    decline.dataset.position = route[attempts % route.length];
  }

  async function copyDraft() {
    const status = byId('copyStatus');
    try {
      await navigator.clipboard.writeText(message);
      status.textContent = 'متن پیام کپی شد.';
    } catch {
      const selection = window.getSelection();
      selection.selectAllChildren(draft);
      status.textContent = 'متن رو انتخاب کردم. گزینهٔ کپی رو بزن.';
    }
  }

  function showCover() {
    envelope.classList.remove('is-opening');
    envelope.disabled = false;
    showStage('cover');
  }

  media.addEventListener('play', updateMusicButton);
  media.addEventListener('pause', updateMusicButton);
  media.addEventListener('ended', updateMusicButton);
  musicButton.addEventListener('click', () => { if (media.paused) void startMusic(); else media.pause(); });
  envelope.addEventListener('click', openLetter);
  byId('letterBack').addEventListener('click', showCover);
  byId('letterNext').addEventListener('click', showInvitation);
  byId('inviteBack').addEventListener('click', () => showStage('letter'));
  decline.addEventListener('click', tease);
  byId('acceptBtn').addEventListener('click', () => {
    // Keep the native link activation synchronous. Leave a fallback on return.
    byId('copyStatus').textContent = '';
    window.setTimeout(() => showStage('final'), 0);
  });
  byId('copyBtn').addEventListener('click', copyDraft);
  byId('finalBack').addEventListener('click', showInvitation);
  byId('restartBtn').addEventListener('click', showCover);

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const backgroundVideo = document.querySelector('.backdrop__video');
    if (typeof backgroundVideo?.pause === 'function') backgroundVideo.pause();
  }

  applyContent();
  updateMusicButton();
})();
