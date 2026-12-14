'use strict';

const NOTICE_VERSION = 1;

function acceptedNoticeVersion(settings) {
  const value = settings?.noticeAcceptedVersion;
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0;
}

function noticeNeeded(settings) {
  return acceptedNoticeVersion(settings) < NOTICE_VERSION;
}

module.exports = { NOTICE_VERSION, acceptedNoticeVersion, noticeNeeded };
