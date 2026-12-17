'use strict';
const $ = id => document.getElementById(id);
const HOLD_MS = 500, MOVE_SLOP = 6, EDGE_ZONE = 36, SCROLL_STEP = 6;
const SINGLE_SESSION_HOSTS = new Set(['mc.kurogames.com']);
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

let state = {}, editing = null, railSignature = '', lastNotice = '';
let singleSessionTouched = false;
let feedbackActionHandler = null;
let press = null, drag = null, suppressClick = false, pendingState = null, refocusGameId = null;
let pendingShortcut = null, shortcutBusy = false;
let dataConfirmAction = null, dataConfirmStage = 0, dataConfirmBusy = false;
let customColorTimer = 0;

function applyTheme(theme) {
  if (!theme || typeof theme !== 'object') return;
  window.hub?.applyTheme?.(theme);
  const custom = theme.settings?.custom;
  if (typeof custom === 'string') document.documentElement.style.setProperty('--custom-preview', custom);
}

if (window.hub?.initialTheme) applyTheme(window.hub.initialTheme);

async function command(name, payload, options = {}) {
  const result = await window.hub.command(name, payload);
  if (!result.ok) {
    if (!options.silent) notify(result.error);
    throw new Error(result.error);
  }
  return result.data;
}

function button(text, action) {
  const b = document.createElement('button');
  b.textContent = text;
  b.onclick = () => action().catch(() => {});
  return b;
}

async function openDialog(id) {
  await command('overlay', true);
  if (!$(id).open) $(id).showModal();
}

async function closeDialog(id) {
  $(id).close();
  if (!document.querySelector('dialog[open]')) await command('overlay', false);
}

function notify(message, action = null) {
  $('feedback-message').textContent = message;
  const btn = $('feedback-action');
  feedbackActionHandler = action?.onClick || null;
  if (action && action.label) {
    btn.textContent = action.label;
    btn.hidden = false;
  } else {
    btn.hidden = true;
  }
  openDialog('feedback').catch(() => {});
}

function autoSingleSessionFor(rawUrl) {
  try { return SINGLE_SESSION_HOSTS.has(new URL(String(rawUrl).trim()).hostname.toLowerCase()); }
  catch { return false; }
}

function setIconImage(img, iconUrl) {
  img.src = iconUrl || 'assets/cloud.svg';
  img.classList.toggle('fallback', !iconUrl);
  img.onerror = () => {
    if (!img.classList.contains('fallback')) {
      img.classList.add('fallback');
      img.src = 'assets/cloud.svg';
    }
  };
}

function syncEditorIcon(game) {
  if (!game) return;
  setIconImage($('icon-preview'), game.icon);
  const isCustom = game.iconSource === 'custom';
  $('restore-icon').disabled = !isCustom;
  $('icon-hint').textContent = isCustom
    ? '当前使用自定义图标，官网不会自动覆盖。'
    : '当前使用自动获取的官网图标。';
}

function cancelPress() {
  if (!press) return;
  clearTimeout(press.timer);
  press = null;
}

function stopAutoScroll() {
  if (drag && drag.scrollRaf) {
    cancelAnimationFrame(drag.scrollRaf);
    drag.scrollRaf = 0;
  }
}

function updateDragPosition() {
  if (!drag) return;
  const nav = $('games');
  const navRect = nav.getBoundingClientRect();
  const minCenter = navRect.top + 8;
  const maxCenter = navRect.bottom - 8;
  const targetCenterY = Math.max(minCenter, Math.min(maxCenter, drag.lastClientY - drag.pointerOffsetY));

  const items = [...nav.querySelectorAll('.game-item')];
  let index = items.indexOf(drag.el);
  if (index < 0) return;

  let targetIndex = index;
  while (targetIndex > 0) {
    const prev = items[targetIndex - 1];
    const prevCenter = navRect.top + (prev.offsetTop - nav.scrollTop) + prev.offsetHeight / 2;
    if (targetCenterY < prevCenter) targetIndex--;
    else break;
  }
  while (targetIndex < items.length - 1) {
    const next = items[targetIndex + 1];
    const nextCenter = navRect.top + (next.offsetTop - nav.scrollTop) + next.offsetHeight / 2;
    if (targetCenterY > nextCenter) targetIndex++;
    else break;
  }

  if (targetIndex !== index) {
    const beforeTop = new Map();
    for (const item of items) {
      if (item !== drag.el) beforeTop.set(item, item.getBoundingClientRect().top);
    }
    const refNode = targetIndex < index ? items[targetIndex] : items[targetIndex].nextSibling;
    nav.insertBefore(drag.el, refNode);
    if (!reducedMotion.matches) {
      for (const [item, oldTop] of beforeTop) {
        const delta = oldTop - item.getBoundingClientRect().top;
        if (Math.abs(delta) > 0.5) {
          item.animate(
            [{ transform: `translateY(${delta}px)` }, { transform: 'translateY(0)' }],
            { duration: 150, easing: 'cubic-bezier(0.2, 0, 0, 1)' }
          );
        }
      }
    }
  }

  const naturalCenterY = navRect.top + (drag.el.offsetTop - nav.scrollTop) + drag.el.offsetHeight / 2;
  const dy = targetCenterY - naturalCenterY;
  drag.el.style.transform = `translateY(${dy}px) scale(1.06)`;
}

function ensureAutoScroll() {
  if (!drag || drag.scrollRaf) return;
  const step = () => {
    if (!drag) return;
    const nav = $('games');
    const rect = nav.getBoundingClientRect();
    let delta = 0;
    if (nav.scrollHeight > nav.clientHeight) {
      if (drag.lastClientY < rect.top + EDGE_ZONE && nav.scrollTop > 0) delta = -SCROLL_STEP;
      else if (drag.lastClientY > rect.bottom - EDGE_ZONE && nav.scrollTop + nav.clientHeight < nav.scrollHeight) delta = SCROLL_STEP;
    }
    if (delta !== 0) {
      nav.scrollTop += delta;
      updateDragPosition();
      drag.scrollRaf = requestAnimationFrame(step);
    } else {
      drag.scrollRaf = 0;
    }
  };
  drag.scrollRaf = requestAnimationFrame(step);
}

function startDrag(p) {
  press = null;
  if (!p || !p.el.isConnected) return;
  const nav = $('games');
  const items = [...nav.querySelectorAll('.game-item')];
  if (items.length < 2) return;
  try { p.el.setPointerCapture(p.pointerId); } catch {}
  const rect = p.el.getBoundingClientRect();
  drag = {
    id: p.id,
    el: p.el,
    pointerId: p.pointerId,
    pointerOffsetY: p.startY - (rect.top + rect.height / 2),
    lastClientY: p.startY,
    initialIds: items.map(el => el.dataset.id),
    scrollRaf: 0
  };
  nav.classList.add('is-reordering');
  p.el.classList.add('is-dragging');
  $('title').textContent = '拖动调整顺序 · 松手保存 · Esc 取消';
  updateDragPosition();
}

function restoreDomOrder(ids) {
  const nav = $('games');
  const byId = new Map([...nav.querySelectorAll('.game-item')].map(el => [el.dataset.id, el]));
  for (const id of ids) {
    const el = byId.get(id);
    if (el) nav.append(el);
  }
}

function finishDrag(commit) {
  if (!drag) return;
  stopAutoScroll();
  const active = drag;
  drag = null;
  try { active.el.releasePointerCapture(active.pointerId); } catch {}
  active.el.style.transform = '';
  active.el.classList.remove('is-dragging');
  $('games').classList.remove('is-reordering');
  $('title').textContent = state.gameWindow ? state.name : 'CloudGameHub';
  suppressClick = true;
  setTimeout(() => { suppressClick = false; }, 120);

  const finalIds = [...$('games').querySelectorAll('.game-item')].map(el => el.dataset.id);
  const changed = commit && finalIds.some((id, idx) => id !== active.initialIds[idx]);
  if (!commit) {
    restoreDomOrder(active.initialIds);
    if (pendingState) { const s = pendingState; pendingState = null; render(s); }
    return;
  }
  if (changed) {
    pendingState = null;
    command('reorder', { ids: finalIds }).catch(() => { restoreDomOrder(active.initialIds); });
  } else if (pendingState) {
    const s = pendingState; pendingState = null; render(s);
  }
}

function bindRailItem(b, game) {
  b.dataset.id = game.id;
  b.title = game.name;
  b.setAttribute('aria-label', game.name);
  b.setAttribute('aria-pressed', String(game.id === state.selected));
  b.onclick = () => {
    if (suppressClick || drag) return;
    command('select', game.id).catch(() => {});
  };
  b.addEventListener('contextmenu', e => {
    e.preventDefault();
    if (drag) return;
    openRailMenu(game, e.clientX, e.clientY).catch(() => {});
  });
  b.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (drag || (state.games?.length || 0) < 2) return;
    cancelPress();
    press = {
      id: game.id,
      el: b,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      timer: null
    };
    press.timer = setTimeout(() => startDrag(press), HOLD_MS);
  });
}

window.addEventListener('pointermove', e => {
  if (press && e.pointerId === press.pointerId) {
    if (Math.hypot(e.clientX - press.startX, e.clientY - press.startY) > MOVE_SLOP) cancelPress();
    return;
  }
  if (drag && e.pointerId === drag.pointerId) {
    drag.lastClientY = e.clientY;
    updateDragPosition();
    ensureAutoScroll();
  }
});

window.addEventListener('pointerup', e => {
  if (press && e.pointerId === press.pointerId) cancelPress();
  if (drag && e.pointerId === drag.pointerId) finishDrag(true);
});

window.addEventListener('pointercancel', e => {
  if (press && e.pointerId === press.pointerId) cancelPress();
  if (drag && e.pointerId === drag.pointerId) finishDrag(false);
});

window.addEventListener('blur', () => {
  cancelPress();
  if (drag) finishDrag(false);
});

window.addEventListener('keydown', e => {
  if (e.key === 'Escape' && (drag || press)) {
    e.preventDefault();
    cancelPress();
    if (drag) finishDrag(false);
  }
});

$('games').addEventListener('keydown', e => {
  if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
  const item = document.activeElement?.closest?.('.game-item');
  if (!item || drag) return;
  const ids = (state.games || []).map(g => g.id);
  const idx = ids.indexOf(item.dataset.id);
  const next = e.key === 'ArrowUp' ? idx - 1 : idx + 1;
  if (idx < 0 || next < 0 || next >= ids.length) return;
  e.preventDefault();
  [ids[idx], ids[next]] = [ids[next], ids[idx]];
  refocusGameId = item.dataset.id;
  command('reorder', { ids }).catch(() => { refocusGameId = null; });
});

$('games').addEventListener('keydown', e => {
  if (e.key !== 'ContextMenu' && !(e.shiftKey && e.key === 'F10')) return;
  const item = document.activeElement?.closest?.('.game-item');
  if (!item || drag) return;
  const game = (state.games || []).find(g => g.id === item.dataset.id);
  if (!game) return;
  e.preventDefault();
  const rect = item.getBoundingClientRect();
  openRailMenu(game, Math.round(rect.right), Math.round(rect.top + rect.height / 2)).catch(() => {});
});

async function openRailMenu(game, x, y) {
  if (drag || !state.games?.some(g => g.id === game.id)) return;
  const item = $('games').querySelector(`.game-item[data-id="${game.id}"]`);
  item?.classList.add('context-target');
  try {
    const result = await command('openRailMenu', { gameId: game.id, x: Math.round(x), y: Math.round(y) });
    if (result?.action === 'createShortcut') await openShortcutDialog(game.id, result.target);
  } catch (error) {
    // command() has already shown the error through the existing feedback dialog.
  } finally {
    item?.classList.remove('context-target');
  }
}

async function openShortcutDialog(gameId, target) {
  const game = (state.games || []).find(g => g.id === gameId);
  if (!game) return;
  pendingShortcut = { gameId, target };
  $('shortcut-title').textContent = target === 'startMenu' ? '创建开始菜单快捷方式' : '创建桌面快捷方式';
  $('shortcut-game').textContent = game.name;
  const locate = document.querySelector('input[name="shortcut-mode"][value="locate"]');
  if (locate) locate.checked = true;
  $('shortcut-error').textContent = '';
  $('shortcut-submit').disabled = false;
  await openDialog('shortcut-dialog');
}

function syncMuteButton(btn, muted, audible, scopeLabel) {
  if (!btn) return;
  const isMuted = Boolean(muted);
  const isAudible = !isMuted && Boolean(audible);
  btn.classList.toggle('is-muted', isMuted);
  btn.classList.toggle('is-audible', isAudible);
  btn.setAttribute('aria-pressed', String(isMuted));
  const label = isMuted
    ? `取消静音${scopeLabel}`
    : (isAudible ? `静音${scopeLabel}（正在出声）` : `静音${scopeLabel}`);
  btn.title = label;
  btn.setAttribute('aria-label', label);
  const use = btn.querySelector('use');
  if (use) use.setAttribute('href', isMuted ? '#i-mute' : '#i-volume');
}

function appendRailBadge(buttonEl, game) {
  if (!game.crashed && !game.muted && !game.audible) return;
  const badge = document.createElement('span');
  badge.className = 'rail-badge';
  if (game.crashed) {
    badge.dataset.state = 'error';
    badge.textContent = '!';
  } else {
    badge.dataset.state = game.muted ? 'muted' : 'audible';
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', game.muted ? '#i-mute' : '#i-volume');
    svg.append(use);
    badge.append(svg);
  }
  buttonEl.append(badge);
  const tag = game.crashed ? '网页进程已退出' : (game.muted ? '已静音' : '正在出声');
  buttonEl.title = `${game.name} · ${tag}`;
  buttonEl.setAttribute('aria-label', `${game.name}（${tag}）`);
}

function render(s) {
  if (drag) { pendingState = s; return; }
  state = s;
  if (s.theme) applyTheme(s.theme);
  document.body.classList.toggle('is-game', !!s.gameWindow);
  document.body.classList.toggle('is-fullscreen', !!(s.gameWindow && s.fullscreen));
  for (const e of document.querySelectorAll('.launcher-only')) e.hidden = !!s.gameWindow;
  for (const e of document.querySelectorAll('.game-only')) e.hidden = !s.gameWindow;
  $('launcher').hidden = !!s.gameWindow;
  if (s.gameWindow) {
    $('title').textContent = s.name;
    syncMuteButton($('mute-host'), s.muted, s.audible, '此游戏');
    const crashed = Boolean(s.crashed);
    $('crash-recovery').hidden = !crashed;
    if (crashed) {
      $('crash-title').textContent = `${s.name} 网页进程意外退出`;
      const reasonText = s.crashReason ? `（原因：${s.crashReason}）` : '';
      $('crash-detail').textContent = `官方网页渲染进程已停止响应${reasonText}，可点击下方按钮在当前窗口原地重新载入；本机登录状态仍保留。`;
    }
    return;
  }
  $('crash-recovery').hidden = true;
  $('title').textContent = 'CloudGameHub';

  const signature = JSON.stringify([s.selected, s.games]);
  if (railSignature !== signature) {
    railSignature = signature;
    $('games').replaceChildren();
    for (const game of s.games) {
      const b = document.createElement('button');
      b.className = 'game-item' + (game.id === s.selected ? ' active' : '');
      const icon = document.createElement('img');
      icon.alt = '';
      icon.draggable = false;
      setIconImage(icon, game.icon);
      b.append(icon);
      bindRailItem(b, game);
      appendRailBadge(b, game);
      $('games').append(b);
    }
    if (refocusGameId) {
      const target = $('games').querySelector(`.game-item[data-id="${refocusGameId}"]`);
      if (target) target.focus();
      refocusGameId = null;
    }
  }

  const g = s.games.find(game => game.id === s.selected);
  const runningWindow = g ? s.windows.find(w => w.gameId === g.id) : null;
  const showRunningPlaceholder = Boolean(g && !s.hasDraft && runningWindow);
  const showClosedPlaceholder = Boolean(g && !s.hasDraft && !runningWindow);
  const showCrashedPlaceholder = Boolean(g && s.hasDraft && s.crashed);

  $('empty').hidden = !!g;
  $('placeholder').hidden = !(showRunningPlaceholder || showClosedPlaceholder || showCrashedPlaceholder);
  if (showRunningPlaceholder || showClosedPlaceholder || showCrashedPlaceholder) {
    setIconImage($('placeholder-icon'), g.icon);
    $('placeholder-name').textContent = g.name;
    if (showCrashedPlaceholder) {
      $('placeholder-status').textContent = '网页进程意外退出';
      const reasonText = s.crashReason ? `（原因：${s.crashReason}）` : '';
      $('placeholder-detail').textContent = `当前官方网页渲染进程已停止响应${reasonText}，点击下方按钮可原地重新载入；本机登录状态已保留。`;
    } else {
      $('placeholder-status').textContent = showRunningPlaceholder ? '已在独立窗口中运行' : '游戏窗口已关闭';
      $('placeholder-detail').textContent = showRunningPlaceholder
        ? (g.exclusiveSession
          ? '单会话模式已暂停启动器内预览，避免同一账号互相顶号。'
          : '游戏正在独立窗口中运行，启动器没有重复加载页面。')
        : '点击下方按钮重新载入官网，本机登录状态已保留。';
    }
    $('placeholder-focus').hidden = !showRunningPlaceholder;
    $('placeholder-stop-load').hidden = !showRunningPlaceholder;
    $('placeholder-load').hidden = !showClosedPlaceholder;
    $('placeholder-recover').hidden = !showCrashedPlaceholder;
    $('placeholder-tip').textContent = showRunningPlaceholder && s.notice && s.notice.startsWith('当前网页已在独立窗口中运行')
      ? s.notice
      : '';
  } else {
    $('placeholder-tip').textContent = '';
  }

  $('launch').disabled = !g || showClosedPlaceholder || showCrashedPlaceholder;
  $('retry').disabled = !g || showRunningPlaceholder || showClosedPlaceholder;
  for (const id of ['external', 'mute', 'retry', 'edit', 'page-indicator']) $(id).hidden = !g;
  syncMuteButton($('mute'), s.muted, s.audible, '当前游戏');

  const status = s.pageStatus || '正在加载官网…';
  $('page-indicator').title = status;
  $('page-indicator').dataset.status = status.includes('失败') || status.includes('退出')
    ? 'error'
    : status.includes('正在') ? 'loading' : 'ready';

  $('full').checked = s.settings.fullscreen;
  $('windowed').checked = !s.settings.fullscreen;
  const themeSettings = s.theme?.settings || s.settings.theme;
  if (themeSettings) {
    for (const radio of document.querySelectorAll('input[name="theme-mode"]')) {
      radio.checked = radio.value === themeSettings.mode;
    }
    for (const swatch of document.querySelectorAll('.swatch[data-accent]')) {
      const selectedAccent = swatch.dataset.accent === themeSettings.accent;
      swatch.classList.toggle('active', selectedAccent);
      if (swatch.tagName === 'BUTTON') swatch.setAttribute('aria-pressed', String(selectedAccent));
    }
    const picker = $('theme-custom');
    if (picker && document.activeElement !== picker && typeof themeSettings.custom === 'string') {
      picker.value = themeSettings.custom;
    }
  }
  $('shortcut-section').hidden = !s.canCreateShortcut;
  $('data-root').textContent = s.dataPath || '';
  $('data-root').title = s.dataPath || '';
  $('version').textContent = `CloudGameHub ${s.version}`;

  $('windows').hidden = s.windows.length === 0;
  $('window-count').textContent = s.windows.length;
  $('windows').title = `已打开窗口 · ${s.windows.length}`;
  $('running').replaceChildren();
  for (const w of s.windows) {
    const row = document.createElement('div');
    row.className = 'run-row';
    const name = document.createElement('span');
    const stateTag = w.crashed ? ' · 已崩溃' : (w.muted ? ' · 已静音' : (w.audible ? ' · 正在出声' : ''));
    name.textContent = `${w.name}${stateTag}`;
    const muteBtn = button(w.muted ? '取消静音' : '静音', () => command('toggleMute', w.gameId));
    if (w.muted) muteBtn.classList.add('is-muted');
    row.append(
      name,
      muteBtn,
      button('切回', () => command('focusWindow', w.id)),
      button('关闭', () => command('closeWindow', w.id))
    );
    $('running').append(row);
  }
  if (!s.windows.length) {
    const empty = document.createElement('p');
    empty.textContent = '暂无游戏窗口';
    $('running').append(empty);
  }

  if (editing && $('editor').open) {
    const editedGame = s.games.find(item => item.id === editing);
    if (editedGame) syncEditorIcon(editedGame);
  }

  if (s.notice !== lastNotice) {
    lastNotice = s.notice;
    if (s.notice && !s.notice.startsWith('当前网页')) notify(s.notice);
  }
}

async function editor(game = null) {
  editing = game?.id || null;
  $('name').value = game?.name || '';
  $('url').value = game?.url || '';
  $('remove').hidden = !game;
  $('icon-field').hidden = !game;
  $('new-icon-hint').hidden = !!game;
  if (game) syncEditorIcon(game);
  singleSessionTouched = Boolean(game && typeof game.singleSession === 'boolean');
  $('single-session').checked = game ? Boolean(game.exclusiveSession) : false;
  $('form-error').textContent = '';
  $('editor-title').textContent = game ? '编辑游戏' : '导入游戏';
  await openDialog('editor');
  $('name').focus();
}

for (const id of ['add', 'first-add']) $(id).onclick = () => editor().catch(() => {});
$('edit').onclick = () => editor(state.games.find(g => g.id === state.selected)).catch(() => {});
$('settings').onclick = () => openDialog('preferences').catch(() => {});
$('windows').onclick = () => openDialog('window-list').catch(() => {});
for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => closeDialog(b.dataset.close).catch(() => {});
for (const d of document.querySelectorAll('dialog')) {
  d.addEventListener('cancel', event => {
    event.preventDefault();
    if (d.id === 'data-confirm' && dataConfirmBusy) return;
    closeDialog(d.id).catch(() => {});
  });
}

$('single-session').onchange = () => { singleSessionTouched = true; };
$('url').oninput = () => {
  if (!singleSessionTouched) $('single-session').checked = autoSingleSessionFor($('url').value);
};

$('pick-icon').onclick = async () => {
  if (!editing) return;
  $('form-error').textContent = '';
  try {
    const picked = await command('pickIcon', { id: editing }, { silent: true });
    if (picked && !picked.canceled && picked.data) {
      await command('setIcon', { id: editing, icon: picked.data }, { silent: true });
    }
  } catch (error) {
    $('form-error').textContent = error.message;
  }
};

$('restore-icon').onclick = async () => {
  if (!editing) return;
  $('form-error').textContent = '';
  try {
    await command('restoreIcon', { id: editing }, { silent: true });
  } catch (error) {
    $('form-error').textContent = error.message;
  }
};

$('game-form').onsubmit = async event => {
  event.preventDefault();
  $('form-error').textContent = '';
  try {
    const urlValue = $('url').value;
    const autoValue = autoSingleSessionFor(urlValue);
    const checked = $('single-session').checked;
    const singleSession = checked === autoValue ? null : checked;
    await command('saveGame', { id: editing, name: $('name').value, url: urlValue, singleSession }, { silent: true });
    await closeDialog('editor');
  } catch (error) {
    $('form-error').textContent = error.message;
  }
};

$('shortcut-form').onsubmit = async event => {
  event.preventDefault();
  if (!pendingShortcut || shortcutBusy) return;
  const pending = { ...pendingShortcut };
  const checkedMode = document.querySelector('input[name="shortcut-mode"]:checked');
  const mode = checkedMode?.value === 'silent' ? 'silent' : 'locate';
  const submit = $('shortcut-submit');
  shortcutBusy = true;
  submit.disabled = true;
  $('shortcut-error').textContent = '';
  try {
    const res = await command('createShortcut', { target: pending.target, gameId: pending.gameId, mode }, { silent: true });
    pendingShortcut = null;
    await closeDialog('shortcut-dialog');
    if (res?.created) {
      const modeLabel = mode === 'silent' ? '静默直玩' : '定位到启动器';
      let message = `已创建快捷方式（${modeLabel}）：\n${res.path}`;
      if (res.iconFallback) message += '\n\n游戏图标不可用，已使用应用默认图标。';
      notify(message);
    }
  } catch (error) {
    $('shortcut-error').textContent = error.message;
  } finally {
    shortcutBusy = false;
    submit.disabled = false;
  }
};
$('shortcut-dialog').addEventListener('close', () => {
  pendingShortcut = null;
});

const DATA_CONFIRM_COPY = {
  clearLogin: {
    title: '清除登录与缓存？',
    lead: '将关闭所有游戏窗口，并清除全部网页游戏的：',
    items: ['登录态、Cookie 与验证数据', '站点存储（localStorage、IndexedDB 等）与 Service Worker', '网页缓存和其他会话数据'],
    keep: '保留：游戏列表、游戏图标、设置、快捷方式和程序文件。清除后需要重新登录各游戏官网。',
    confirmLabel: '确认清除登录与缓存'
  },
  resetAll: {
    title: '完全重置 CloudGameHub？',
    lead: '将关闭所有游戏窗口，并清除 CloudGameHub 的全部本机数据：',
    items: ['全部登录资料、Cookie 与缓存', '游戏列表、游戏图标、设置与已接受的说明版本'],
    keep: '不会删除：程序文件、桌面或开始菜单快捷方式、官方客户端或任何游戏文件。完成后程序会退出并打开程序所在目录；请自行删除程序文件夹。',
    confirmLabel: '确认完全重置'
  }
};

function resetDataConfirmState() {
  dataConfirmAction = null;
  dataConfirmStage = 0;
  dataConfirmBusy = false;
  $('data-confirm-next').disabled = false;
  $('data-confirm-cancel').disabled = false;
  $('data-confirm-error').textContent = '';
}

function openDataConfirm(action) {
  const copy = DATA_CONFIRM_COPY[action];
  if (!copy) return;
  dataConfirmAction = action;
  dataConfirmStage = 1;
  dataConfirmBusy = false;
  $('data-confirm-title').textContent = copy.title;
  $('data-confirm-lead').textContent = copy.lead;
  $('data-confirm-list').replaceChildren(...copy.items.map(text => {
    const li = document.createElement('li');
    li.textContent = text;
    return li;
  }));
  $('data-confirm-keep').textContent = copy.keep;
  $('data-confirm-step').textContent = '请确认上面的范围。';
  $('data-confirm-error').textContent = '';
  $('data-confirm-next').textContent = '继续';
  $('data-confirm-next').disabled = false;
  $('data-confirm-cancel').disabled = false;
  openDialog('data-confirm').catch(() => {});
}

$('data-confirm-next').onclick = async () => {
  if (!dataConfirmAction || dataConfirmBusy) return;
  if (dataConfirmStage === 1) {
    dataConfirmStage = 2;
    $('data-confirm-step').textContent = '再次确认：此操作不可撤销，确定继续？';
    $('data-confirm-next').textContent = DATA_CONFIRM_COPY[dataConfirmAction].confirmLabel;
    return;
  }
  const action = dataConfirmAction;
  dataConfirmBusy = true;
  $('data-confirm-next').disabled = true;
  $('data-confirm-cancel').disabled = true;
  $('data-confirm-error').textContent = '';
  try {
    if (action === 'clearLogin') {
      await command('clearLoginData', null, { silent: true });
      dataConfirmBusy = false;
      dataConfirmAction = null;
      dataConfirmStage = 0;
      await closeDialog('data-confirm');
      await closeDialog('preferences');
      notify('已清除所有游戏的登录与缓存；游戏列表和设置已保留。');
    } else {
      await command('resetAllData', null, { silent: true });
      $('data-confirm-step').textContent = '正在重置并退出…';
    }
  } catch (error) {
    dataConfirmBusy = false;
    $('data-confirm-next').disabled = false;
    $('data-confirm-cancel').disabled = false;
    $('data-confirm-error').textContent = error.message;
  }
};

$('data-confirm-cancel').onclick = () => {
  if (dataConfirmBusy) return;
  resetDataConfirmState();
  closeDialog('data-confirm').catch(() => {});
};
$('data-confirm').addEventListener('close', () => {
  if (!dataConfirmBusy) resetDataConfirmState();
});

$('open-data-dir').onclick = () => { command('openDataDirectory').catch(() => {}); };
$('view-notice').onclick = () => { command('showNotice').catch(() => {}); };
$('clear-login-data').onclick = () => openDataConfirm('clearLogin');
$('reset-all-data').onclick = () => openDataConfirm('resetAll');

$('remove').onclick = async () => { $('editor').close(); await openDialog('confirm-remove'); };
$('confirm-delete').onclick = async () => { await command('removeGame', editing); await closeDialog('confirm-remove'); };

for (const id of ['full', 'windowed']) {
  $(id).onchange = () => command('settings', { fullscreen: $('full').checked }).catch(() => {});
}

for (const radio of document.querySelectorAll('input[name="theme-mode"]')) {
  radio.onchange = () => {
    if (radio.checked) command('settings', { theme: { mode: radio.value } }).catch(() => {});
  };
}

for (const swatch of document.querySelectorAll('button.swatch[data-accent]')) {
  swatch.onclick = () => command('settings', { theme: { accent: swatch.dataset.accent } }).catch(() => {});
}

$('theme-custom').oninput = e => {
  const color = e.target.value;
  document.documentElement.style.setProperty('--custom-preview', color);
  clearTimeout(customColorTimer);
  customColorTimer = setTimeout(() => {
    command('settings', { theme: { accent: 'custom', custom: color } }).catch(() => {});
  }, 80);
};

$('theme-custom').onchange = e => {
  clearTimeout(customColorTimer);
  command('settings', { theme: { accent: 'custom', custom: e.target.value } }).catch(() => {});
};

async function handleCreateShortcut(target) {
  try {
    const res = await command('createShortcut', { target });
    if (res && res.created) notify(`已创建快捷方式：\n${res.path}`);
  } catch {}
}
$('shortcut-desktop').onclick = () => handleCreateShortcut('desktop');
$('shortcut-startmenu').onclick = () => handleCreateShortcut('startMenu');

$('check-update').onclick = async () => {
  const btn = $('check-update');
  btn.disabled = true;
  btn.textContent = '正在检查…';
  try {
    const info = await command('checkUpdate', null, { silent: true });
    if (info.hasUpdate) {
      const datePart = info.publishedAt ? `（发布于 ${info.publishedAt.slice(0, 10)}）` : '';
      notify(
        `发现新版本 CloudGameHub ${info.latest}${datePart}，当前版本为 ${info.current}。`,
        { label: '前往下载', onClick: () => command('openReleases', { url: info.url }) }
      );
    } else {
      notify(`当前已是最新版本（CloudGameHub ${info.current}）。`);
    }
  } catch (error) {
    notify(
      error.message,
      { label: '手动打开 Releases', onClick: () => command('openReleases') }
    );
  } finally {
    btn.disabled = false;
    btn.textContent = '检查更新';
  }
};

$('feedback-action').onclick = async () => {
  const fn = feedbackActionHandler;
  feedbackActionHandler = null;
  if (!fn) return;
  try { await fn(); } catch {}
  await closeDialog('feedback').catch(() => {});
};

$('placeholder-focus').onclick = () => {
  const w = (state.windows || []).find(item => item.gameId === state.selected);
  if (w) command('focusWindow', w.id).catch(() => {});
};
$('placeholder-stop-load').onclick = () => command('closeAndLoad', { id: state.selected }).catch(() => {});
$('placeholder-load').onclick = () => command('loadDraft', { id: state.selected }).catch(() => {});
$('placeholder-recover').onclick = () => command('recoverCrashed', state.selected).catch(() => {});
$('crash-reload').onclick = () => command('recoverCrashed').catch(() => {});
$('crash-launcher').onclick = () => command('showLauncher').catch(() => {});
$('crash-close').onclick = () => command('closeSelf').catch(() => {});

for (const [id, cmd] of [
  ['launch', 'launch'], ['retry', 'retry'], ['external', 'external'],
  ['mute', 'toggleMute'], ['mute-host', 'toggleMute'],
  ['fullscreen', 'fullscreen'], ['show-launcher', 'showLauncher']
]) {
  $(id).onclick = () => command(cmd).catch(() => {});
}

window.hub.onState(render);
command('state').then(render).catch(() => {});
