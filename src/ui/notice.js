'use strict';

const $notice = id => document.getElementById(id);
const review = new URLSearchParams(location.search).get('mode') === 'review';
let noticeBusy = false;

function noticeError(message) {
  $notice('notice-error').textContent = message || '';
}

if (review) {
  $notice('notice-decline').hidden = true;
  $notice('notice-accept').hidden = true;
  $notice('notice-close').hidden = false;
}

async function sendNotice(action) {
  if (noticeBusy) return;
  noticeBusy = true;
  noticeError('');
  $notice('notice-accept').disabled = true;
  $notice('notice-decline').disabled = true;
  $notice('notice-close').disabled = true;
  try {
    const result = await window.hub.command('noticeDecision', { action });
    if (!result.ok) {
      noticeError(result.error || '操作未完成，请重试。');
      noticeBusy = false;
      $notice('notice-accept').disabled = false;
      $notice('notice-decline').disabled = false;
      $notice('notice-close').disabled = false;
    }
  } catch (error) {
    if (!document.hidden) {
      noticeError('操作未完成，请重试。');
      noticeBusy = false;
      $notice('notice-accept').disabled = false;
      $notice('notice-decline').disabled = false;
      $notice('notice-close').disabled = false;
    }
  }
}

$notice('notice-accept').onclick = () => { sendNotice('accept'); };
$notice('notice-decline').onclick = () => { sendNotice('decline'); };
$notice('notice-close').onclick = () => { sendNotice('close'); };

if (!review) $notice('notice-accept').focus();
