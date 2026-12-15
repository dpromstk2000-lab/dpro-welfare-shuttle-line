window.DPRO_SHUTTLE_CONFIG = Object.freeze({
  apiBaseUrl: "https://dpro-welfare-shuttle-line-api.dpromstk2000.workers.dev",
  facilityCode: "dpro_welfare_shuttle_demo",
  environment: "demo",
  version: "SHUTTLE-9-FRONTEND-20260729",
  timezone: "Asia/Tokyo",
  sessionStorageKey: "dpro_shuttle_session_v1",
  memberSessionStorageKey: "dpro_shuttle_member_session_v1",
  liffId: "",
  requestTimeoutMs: 12000
});

// R13C: sole contextual support entry. Legacy tutorial assets retained for reference.
(() => {
  const page = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  if (!['owner.html','owner-ipad.html','staff.html','member.html'].includes(page)) return;
  const css = document.createElement('link'); css.rel='stylesheet'; css.href='r13c-support.css'; document.head.append(css);
  const script = document.createElement('script'); script.src='r13c-support.js'; document.head.append(script);
})();
