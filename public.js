const firebaseConfig = window.firebaseConfig || {};
const firebaseReady = typeof firebase !== "undefined"
  && Object.values(firebaseConfig).every((value) => typeof value === "string" && value.trim());
const auth = firebaseReady ? firebase.auth() : null;
if (auth && typeof auth.setPersistence === "function") {
  try {
    auth.setPersistence(firebase.auth.Auth?.Persistence?.LOCAL || "local").catch(() => {});
  } catch (error) {}
}
const db = firebaseReady ? firebase.firestore() : null;
// "Remember me on this device": keep the session after the browser closes, and pre-fill the last sign-in name.
const REMEMBER_KEY = "nbd-last-login";
function applyRememberChoice(remember) {
  if (!auth?.setPersistence) return Promise.resolve();
  const modes = firebase.auth.Auth?.Persistence || {};
  return auth.setPersistence(remember ? (modes.LOCAL || "local") : (modes.SESSION || "session")).catch(() => {});
}
function rememberSignIn(identifier, remember) {
  try {
    if (remember) localStorage.setItem(REMEMBER_KEY, identifier);
    else localStorage.removeItem(REMEMBER_KEY);
  } catch (error) {}
}
(function prefillRememberedSignIn() {
  try {
    const saved = localStorage.getItem(REMEMBER_KEY);
    const field = document.getElementById("loginUsername");
    if (saved && field && !field.value) field.value = saved;
  } catch (error) {}
})();

const functions = firebaseReady ? firebase.app().functions("us-central1") : null;
const publicSite = document.getElementById("publicSite");
const authScreen = document.getElementById("authScreen");
const authTitle = document.getElementById("authTitle");
const authSubtitle = document.querySelector(".auth-subtitle");
const toast = document.getElementById("toast");
let currentUser = null;
let currentProfile = null;
let pendingInitiative = null;
let publicTeams = null;
let publicInitiatives = [];
let myParticipationRequests = [];
let participationLoadToken = 0;
let showAllInitiatives = false;
let nonVolunteerNoticeShown = false;
let toastTimer;

const ARROW_ICON = '<svg class="i" aria-hidden="true"><use href="#i-arrow-left"/></svg>';
const EMPTY_OPPORTUNITIES_HTML = `<div class="empty-art"><svg class="i" aria-hidden="true"><use href="#i-sprout"/></svg><span class="empty-spark" aria-hidden="true">✧</span></div><span class="coming-tag">قريبًا، فرص جديدة</span><strong>مساحة تنتظر أثرَك</strong><p>نعمل على تجهيز فرص تطوعية ملهمة. ستظهر المبادرات هنا بمجرد اعتمادها ونشرها من فريق المنصة.</p><button class="empty-link" type="button" data-auth="register">كن مستعدًا، انضم إلى مجتمعنا ${ARROW_ICON}</button><div class="empty-decor decor-one"></div><div class="empty-decor decor-two"></div>`;

const ARABIC_MONTH_NAMES = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

function formatArabicDate(date) {
  return `${date.getDate()} ${ARABIC_MONTH_NAMES[date.getMonth()]} ${date.getFullYear()}`;
}

function formatDateValue(value) {
  if (!value) return "—";
  const date = typeof value?.toDate === "function" ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : formatArabicDate(date);
}

function showToast(message) {
  window.clearTimeout(toastTimer);
  const shownFor = window.NabdToast ? window.NabdToast(toast, message, 3500) : null;
  if (!shownFor) {
    toast.textContent = message;
    toast.classList.add("show");
  }
  toastTimer = window.setTimeout(() => toast.classList.remove("show"), shownFor || 3500);
}

function setFormBusy(form, isBusy, busyLabel) {
  const button = form?.querySelector('button[type="submit"]');
  if (!button) return;
  if (isBusy) {
    button.dataset.idleLabel = button.textContent;
    button.textContent = busyLabel;
    button.disabled = true;
    form.setAttribute("aria-busy", "true");
    return;
  }
  if (button.dataset.idleLabel) button.textContent = button.dataset.idleLabel;
  delete button.dataset.idleLabel;
  button.disabled = false;
  form.removeAttribute("aria-busy");
}

function firebaseError(error) {
  const messages = {
    "auth/email-already-in-use": "هذا البريد مسجل مسبقًا. جرّب تسجيل الدخول.",
    "auth/invalid-email": "تحقق من صيغة البريد الإلكتروني.",
    "auth/invalid-credential": "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
    "auth/user-not-found": "لا يوجد حساب بهذا البريد الإلكتروني.",
    "auth/user-disabled": "هذا الحساب موقوف. تواصل مع إدارة المنصة.",
    "auth/operation-not-allowed": "تسجيل الدخول بالبريد الإلكتروني غير مفعّل في إعدادات Firebase.",
    "auth/wrong-password": "كلمة المرور الحالية غير صحيحة.",
    "auth/requires-recent-login": "سجّل الدخول مجددًا ثم حاول تغيير بيانات الدخول.",
    "auth/credential-already-in-use": "هذا البريد مستخدم في حساب آخر.",
    "auth/weak-password": "اختر كلمة مرور أقوى (6 أحرف على الأقل).",
    "auth/too-many-requests": "محاولات كثيرة. انتظر قليلًا ثم حاول مجددًا.",
    "auth/network-request-failed": "تعذر الاتصال. تحقق من اتصال الإنترنت.",
    "permission-denied": "لا تملك صلاحية تنفيذ هذا الإجراء.",
    "firestore/permission-denied": "لا تملك صلاحية تنفيذ هذا الإجراء.",
    "signup/profile-denied": "تعذر حفظ بيانات الحساب. تأكد من نشر قواعد Firestore ثم حاول مجددًا.",
    "signup/username-taken": "اسم المستخدم مستخدم مسبقًا. اختر اسمًا آخر.",
    "functions/already-exists": "اسم المستخدم أو البريد الإلكتروني مستخدم مسبقًا.",
    "functions/unauthenticated": "اسم المستخدم أو كلمة المرور غير صحيحة.",
    "functions/invalid-argument": "تحقق من البيانات المدخلة.",
    "functions/internal": "تعذر إكمال العملية حاليًا. استخدم البريد الإلكتروني أو تواصل مع إدارة المنصة.",
    internal: "تعذر إكمال العملية حاليًا. استخدم البريد الإلكتروني أو تواصل مع إدارة المنصة.",
    "functions/not-found": "الدخول باسم المستخدم غير مفعّل حاليًا. استخدم بريدك الإلكتروني المسجل.",
    "functions/failed-precondition": "لم تكتمل تهيئة الحسابات بعد. تواصل مع إدارة المنصة.",
    "functions/deadline-exceeded": "استغرق الطلب وقتًا أطول من المتوقع. حاول مرة أخرى.",
    "functions/unavailable": "الخدمة غير متاحة مؤقتًا. تحقق من الاتصال وحاول لاحقًا.",
    "functions/permission-denied": "لا تملك صلاحية تنفيذ هذا الإجراء.",
    "functions/resource-exhausted": "تعذر إكمال العملية الآن. حاول لاحقًا أو تواصل مع إدارة المنصة."
  };
  if (messages[error?.code]) return messages[error.code];
  if (!error?.code && typeof error?.message === "string" && /[\u0600-\u06FF]/.test(error.message)) {
    return error.message;
  }
  return "حدث خطأ غير متوقع. حاول مرة أخرى أو تواصل مع إدارة المنصة.";
}

function isValidPhone(value) {
  return /^[+\d][\d\s()-]{6,19}$/.test(value);
}

function isVolunteerProfile(profile) {
  return !profile?.role || profile.role === "volunteer";
}

function requireFirebase() {
  if (firebaseReady) return true;
  showToast("Firebase غير مضبوط. أضف إعدادات مشروعك إلى firebase-config.js أولًا.");
  return false;
}

function updateAuthUi() {
  const signedIn = Boolean(currentUser);
  document.querySelectorAll(".js-login-button").forEach((button) => {
    button.textContent = signedIn ? "حسابي" : "تسجيل الدخول";
  });
  document.querySelectorAll(".js-register-button").forEach((button) => {
    button.hidden = signedIn;
  });

  [
    [document.getElementById("heroPrimaryCta"), "ابدأ رحلتك التطوعية", "استكشف الفرص المتاحة"],
    [document.getElementById("bannerPrimaryCta"), "كن جزءًا من الأثر", "تصفح الفرص المتاحة"]
  ].forEach(([button, guestLabel, memberLabel]) => {
    if (!button) return;
    if (!button.dataset.guestLabel) button.dataset.guestLabel = guestLabel;
    button.dataset.auth = signedIn ? "explore" : "register";
    button.innerHTML = `${signedIn ? memberLabel : button.dataset.guestLabel} ${ARROW_ICON}`;
  });

  document.getElementById("publicSite").classList.toggle("is-signed-in", signedIn);
  document.getElementById("memberRecords").hidden = !signedIn;
  document.getElementById("memberGuestNote").hidden = signedIn;
}

function clearMemberRecords() {
  ["myTeamJoinRequests", "myNotifications", "myCertificates", "myParticipationRows"].forEach((id) => {
    document.getElementById(id).replaceChildren();
  });
  document.getElementById("myParticipationEmpty").hidden = false;
  document.getElementById("myUpcomingList").replaceChildren();
  document.getElementById("myUpcomingEmpty").hidden = false;
  ["mySummaryHours", "mySummaryCertificates", "mySummaryAccepted"].forEach((id) => {
    document.getElementById(id).textContent = "0";
  });
  document.getElementById("mySummaryTeam").textContent = "—";
  document.getElementById("myTeamJoinRequestsEmpty").hidden = false;
  document.getElementById("myTeamJoinRequestsEmpty").textContent = "لا توجد طلبات انضمام حتى الآن.";
  document.getElementById("myNotificationsEmpty").hidden = false;
  document.getElementById("myNotificationsEmpty").textContent = "لا توجد تنبيهات أو تحذيرات.";
  document.getElementById("myCertificatesEmpty").hidden = false;
  document.getElementById("myCertificatesEmpty").textContent = "لا توجد شهادات مسجلة.";
}

function showSignedOutState() {
  const teamsSection = document.getElementById("publicTeams");
  if (teamsSection) teamsSection.hidden = true;
  currentUser = null;
  currentProfile = null;
  participationLoadToken += 1;
  myParticipationRequests = [];
  document.getElementById("loginForm").reset();
  document.getElementById("registerForm").reset();
  updateAuthUi();
  clearMemberRecords();
  applyInitiativeButtonStates();
  loadPublicTeams();
}

function closePublicMenu() {
  const nav = document.getElementById("publicNav");
  const button = document.getElementById("publicMenuButton");
  nav.classList.remove("is-open");
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-label", "فتح قائمة التنقل");
}

function togglePublicMenu() {
  const nav = document.getElementById("publicNav");
  const button = document.getElementById("publicMenuButton");
  const opening = !nav.classList.contains("is-open");
  nav.classList.toggle("is-open", opening);
  button.setAttribute("aria-expanded", String(opening));
  button.setAttribute("aria-label", opening ? "إغلاق قائمة التنقل" : "فتح قائمة التنقل");
}

document.getElementById("publicMenuButton").addEventListener("click", (event) => {
  event.stopPropagation();
  togglePublicMenu();
});

document.getElementById("publicNav").addEventListener("click", (event) => {
  if (event.target.closest("a, button")) closePublicMenu();
});

document.addEventListener("click", (event) => {
  const nav = document.getElementById("publicNav");
  const button = document.getElementById("publicMenuButton");
  if (!nav.classList.contains("is-open")) return;
  if (!nav.contains(event.target) && !button.contains(event.target)) closePublicMenu();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closePublicMenu();
});

window.addEventListener("resize", () => {
  if (window.innerWidth > 960) closePublicMenu();
});

const publicSectionViews = ["opportunities", "how-it-works", "teamJoinSection", "about"];

function setActiveNav(active) {
  document.querySelectorAll('#publicNav a[href^="#"]').forEach((link) => {
    if (link.getAttribute("href").slice(1) === active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
}

function applyPublicView({ scroll = false } = {}) {
  const hash = window.location.hash.slice(1);
  const active = publicSectionViews.includes(hash) ? hash : "home";
  setActiveNav(active);
  if (!scroll) return;
  const target = active === "home" ? null : document.getElementById(active);
  if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
  else window.scrollTo({ top: 0, behavior: "smooth" });
}

function openPublicSection(sectionId) {
  window.history.replaceState(null, "", sectionId === "home" ? window.location.pathname : `#${sectionId}`);
  applyPublicView({ scroll: true });
}

if ("IntersectionObserver" in window) {
  const navObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) setActiveNav(entry.target.id);
    });
  }, { rootMargin: "-45% 0px -50% 0px" });
  publicSectionViews.forEach((id) => {
    const section = document.getElementById(id);
    if (section) navObserver.observe(section);
  });

  document.getElementById("publicSite").classList.add("is-hydrated");
  const revealObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("is-visible");
      revealObserver.unobserve(entry.target);
    });
  }, { threshold: 0.12 });
  document.querySelectorAll(".reveal").forEach((element) => revealObserver.observe(element));
}

document.addEventListener("click", (event) => {
  if (document.getElementById("publicSite").hidden) return;
  const link = event.target.closest('a[href^="#"]');
  if (!link || !link.closest("#publicSite")) return;
  const sectionId = link.getAttribute("href").slice(1);
  if (sectionId !== "home" && !publicSectionViews.includes(sectionId)) return;
  event.preventDefault();
  openPublicSection(sectionId);
  closePublicMenu();
});

window.addEventListener("hashchange", () => applyPublicView());

applyPublicView();

async function loadPublicTeams() {
  const select = document.getElementById("teamJoinSelect");
  if (!select) return;
  if (!firebaseReady) return;
  if (!currentUser) {
    publicTeams = null;
    select.replaceChildren(new Option("سجّل الدخول لعرض الفرق المتاحة", ""));
    select.disabled = true;
    return;
  }
  select.disabled = true;
  select.replaceChildren(new Option("جارٍ تحميل الفرق...", ""));
  try {
    try {
      const snapshot = await db.collection("teams").orderBy("name").get();
      publicTeams = snapshot.docs
        .filter((doc) => typeof doc.data().name === "string" && doc.data().name.trim())
        .map((doc) => ({ id: doc.id, name: doc.data().name.trim() }));
    } catch (readError) {
      const result = await functions.httpsCallable("listPublicTeams")({});
      publicTeams = Array.isArray(result.data.teams) ? result.data.teams : [];
    }
    select.replaceChildren(new Option(
      publicTeams.length ? "اختر اسم الفريق" : "لا توجد فرق متاحة حاليًا",
      ""
    ));
    publicTeams.forEach((team) => {
      const option = new Option(team.name, team.id);
      select.add(option);
    });
    select.disabled = publicTeams.length === 0;
  } catch (error) {
    publicTeams = null;
    select.replaceChildren(new Option("قائمة الفرق غير متاحة حاليًا", ""));
    select.disabled = true;
    console.warn("Teams could not be loaded:", error);
  }
}

async function loadPublicTeamNames() {
  if (publicTeams === null) await loadPublicTeams();
  return new Map((publicTeams || []).map((team) => [team.id, team.name]));
}

function openVolunteerSettings() {
  if (!currentUser || !currentProfile) {
    showToast("سجّل الدخول أولًا لفتح إعدادات حسابك.");
    return;
  }
  document.getElementById("volunteerProfileName").value = currentProfile.displayName || "";
  document.getElementById("volunteerProfileEmail").value = currentUser.email || currentProfile.email || "";
  document.getElementById("volunteerProfilePhone").value = currentProfile.phone || "";
  document.getElementById("volunteerProfileGender").value = currentProfile.gender || "";
  document.getElementById("volunteerProfileNationality").value = currentProfile.nationality || "";
  renderInterestPicker();
  document.getElementById("volunteerUsername").value = currentProfile.username || "";
  document.getElementById("volunteerNewUsername").value = currentProfile.username || "";
  document.getElementById("volunteerUsernamePassword").value = "";
  document.getElementById("volunteerCurrentPassword").value = "";
  document.getElementById("volunteerNewPassword").value = "";
  document.getElementById("volunteerSettingsDialog").showModal();
}

async function signOutVolunteer() {
  if (!auth) return;
  try {
    await auth.signOut();
    document.getElementById("volunteerSettingsDialog").close();
    showSignedOutState();
    showToast("تم تسجيل الخروج.");
  } catch (error) {
    showToast(firebaseError(error));
  }
}

function openAuth(mode = "login", initiativeId = null) {
  if (initiativeId) pendingInitiative = initiativeId;
  publicSite.hidden = true;
  authScreen.hidden = false;
  closePublicMenu();
  const registering = mode === "register";
  document.getElementById("registerForm").hidden = !registering;
  document.getElementById("loginForm").hidden = registering;
  authTitle.textContent = registering ? "انضم إلى منصة وحدة التطوع" : "أهلًا بعودتك";
  authSubtitle.textContent = registering
    ? "أنشئ حساب متطوع وابدأ رحلتك في صناعة الأثر."
    : "سجّل دخولك لمتابعة فرصك ومشاركاتك التطوعية.";
  window.scrollTo(0, 0);
  window.setTimeout(() => {
    const target = registering ? document.getElementById("registerName") : document.getElementById("loginUsername");
    target?.focus({ preventScroll: true });
  }, 60);
}

function showPublicSite() {
  authScreen.hidden = true;
  publicSite.hidden = false;
}

document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-auth]");
  if (!button) return;
  const action = button.dataset.auth;
  if (action === "explore") {
    openPublicSection("opportunities");
    return;
  }
  if (currentUser) {
    openVolunteerSettings();
    return;
  }
  openAuth(action);
});

document.getElementById("closeVolunteerSettings").addEventListener("click", () => {
  document.getElementById("volunteerSettingsDialog").close();
});
document.getElementById("volunteerSettingsLogout").addEventListener("click", signOutVolunteer);
document.getElementById("volunteerSettingsDialog").addEventListener("click", (event) => {
  if (event.target === event.currentTarget) event.currentTarget.close();
});

function returnToPublicHome() {
  pendingInitiative = null;
  showPublicSite();
  window.history.replaceState(null, "", window.location.pathname);
  applyPublicView();
  window.scrollTo(0, 0);
}

document.getElementById("authHomeButton").addEventListener("click", (event) => {
  event.preventDefault();
  returnToPublicHome();
  document.querySelector(".js-login-button")?.focus({ preventScroll: true });
});

document.getElementById("authBrandHome").addEventListener("click", (event) => {
  event.preventDefault();
  returnToPublicHome();
});
document.getElementById("registerTab").addEventListener("click", () => openAuth("register"));
document.getElementById("loginTab").addEventListener("click", () => openAuth("login"));

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !authScreen.hidden) {
    pendingInitiative = null;
    showPublicSite();
    window.scrollTo(0, 0);
  }
});

function setSignedInHeader(user, profile) {
  currentUser = user;
  currentProfile = profile || {};
  nonVolunteerNoticeShown = false;
  updateAuthUi();
  loadPublicTeams();
  loadMyRecords(user).catch((error) => {
    showToast(`تعذر تحميل سجلات حسابك: ${firebaseError(error)}`);
  });
  loadMyParticipationRequests(user).catch((error) => {
    showToast(`تعذر تحميل طلبات مشاركتك: ${firebaseError(error)}`);
  });
}

document.getElementById("leaveTeamButton")?.addEventListener("click", async (event) => {
  const button = event.currentTarget;
  if (!currentUser || !currentProfile?.teamId) return;
  const teamName = document.getElementById("mySummaryTeam").textContent;
  if (!window.confirm(`متأكد تبي تغادر ${teamName}؟ تقدر تطلب الانضمام لفريق ثاني بعدها.`)) return;
  button.disabled = true;
  try {
    await db.collection("volunteers").doc(currentUser.uid)
      .update({ teamId: firebase.firestore.FieldValue.delete() });
    delete currentProfile.teamId;
    await renderMySummaryTeam();
    showShareNotice("غادرت الفريق.");
  } catch (error) {
    console.warn("Leaving the team failed.", error);
    showShareNotice("ما قدرنا نكمل الطلب. حاول مرة ثانية.");
  } finally {
    button.disabled = false;
  }
});

async function loadMyRecords(user) {
  renderProfileReminder();
  const results = await Promise.allSettled([
    renderMySummaryTeam(),
    loadMyTeamJoinRequests(user),
    loadMyNotifications(user),
    loadMyCertificates(user),
    loadMyAwards(user),
    loadMyCustomBadges(user)
  ]);
  if (results.some((result) => result.status === "rejected")) {
    throw results.find((result) => result.status === "rejected").reason;
  }
}

async function loadMyParticipationRequests(user) {
  if (!firebaseReady || !user) return;
  const token = ++participationLoadToken;
  const snapshot = await db.collection("participationRequests")
    .where("volunteerUid", "==", user.uid)
    .get();
  if (token !== participationLoadToken) return;
  myParticipationRequests = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  applyInitiativeButtonStates();
  await renderMyParticipation();
  processPendingCheckin();
}

const participationStatusLabels = {
  pending: "قيد المراجعة",
  accepted: "مقبول",
  rejected: "مرفوض"
};

async function renderMyParticipation() {
  const rows = document.getElementById("myParticipationRows");
  const empty = document.getElementById("myParticipationEmpty");
  if (!rows) return;
  await loadMyFeedback();
  const requests = [...myParticipationRequests].sort((a, b) =>
    (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)
  );
  const titles = await Promise.all(requests.map((request) =>
    request.initiativeName || request.initiativeTitle || resolveInitiativeTitle(request.initiativeId)
  ));
  rows.replaceChildren();
  empty.hidden = requests.length > 0;
  requests.forEach((request, index) => {
    const status = request.status || "pending";
    const row = document.createElement("tr");
    const title = document.createElement("td");
    title.textContent = titles[index] || "فرصة تطوعية";
    const statusCell = document.createElement("td");
    statusCell.className = "participation-status-cell";
    const badge = document.createElement("span");
    badge.className = `record-badge record-badge-${status}`;
    badge.textContent = participationStatusLabels[status] || status;
    statusCell.append(badge);
    if (status === "rejected" && request.reviewNote) {
      const reason = document.createElement("small");
      reason.className = "record-reason";
      reason.textContent = `السبب: ${request.reviewNote}`;
      statusCell.append(reason);
    }
    if (status === "pending" && request.id) {
      const cancel = document.createElement("button");
      cancel.type = "button";
      cancel.className = "record-cancel-button";
      cancel.textContent = "إلغاء الطلب";
      cancel.addEventListener("click", () => cancelParticipationRequest(request, titles[index], cancel));
      statusCell.append(cancel);
    }
    if (status === "accepted" && request.id && participationEnded(request.initiativeId)) {
      const rated = myFeedback.get(request.id);
      if (rated) {
        const stars = document.createElement("small");
        stars.className = "record-rated";
        stars.textContent = `تقييمك: ${"★".repeat(rated.rating)}${"☆".repeat(5 - rated.rating)}`;
        statusCell.append(stars);
      } else {
        const rate = document.createElement("button");
        rate.type = "button";
        rate.className = "record-rate-button";
        rate.textContent = "قيّم الفرصة";
        rate.addEventListener("click", () => openFeedbackDialog(request, titles[index]));
        statusCell.append(rate);
      }
    }
    const date = document.createElement("td");
    date.textContent = formatDateValue(request.createdAt);
    row.append(title, statusCell, date);
    rows.append(row);
  });
  document.getElementById("mySummaryAccepted").textContent =
    String(requests.filter((request) => request.status === "accepted").length);
  renderMyBadges();
  // Make sure accepted opportunities are loaded so their date and place are known.
  await Promise.all(requests
    .filter((request) => request.status === "accepted" && !findInitiative(request.initiativeId))
    .map((request) => resolveInitiativeTitle(request.initiativeId)));
  renderUpcoming(requests);
}

function initiativeStart(initiative) {
  if (!initiative?.date) return null;
  const [year, month, day] = String(initiative.date).split("-").map(Number);
  if (!year || !month || !day) return null;
  const [hour, minute] = /^\d{1,2}:\d{2}/.test(initiative.time || "")
    ? initiative.time.split(":").map(Number)
    : [9, 0];
  return new Date(year, month - 1, day, hour, minute);
}

function renderUpcoming(requests) {
  const list = document.getElementById("myUpcomingList");
  const empty = document.getElementById("myUpcomingEmpty");
  if (!list) return;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const upcoming = requests
    .filter((request) => request.status === "accepted")
    .map((request) => ({ request, initiative: findInitiative(request.initiativeId) }))
    .map((entry) => ({ ...entry, start: initiativeStart(entry.initiative) }))
    .filter((entry) => entry.start && entry.start >= today)
    .sort((a, b) => a.start - b.start);
  list.replaceChildren();
  empty.hidden = upcoming.length > 0;
  upcoming.forEach(({ request, initiative, start }) => {
    const item = document.createElement("li");
    const when = document.createElement("div");
    when.className = "upcoming-date";
    const day = document.createElement("strong");
    day.textContent = String(start.getDate());
    const month = document.createElement("span");
    month.textContent = new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", { month: "short" }).format(start);
    when.append(day, month);
    const body = document.createElement("div");
    body.className = "upcoming-body";
    const title = document.createElement("strong");
    title.textContent = initiative.title || request.initiativeName || "فرصة تطوعية";
    const meta = document.createElement("span");
    meta.textContent = [
      formatInitiativeTime(initiative.time),
      initiative.location,
      initiative.teamName
    ].filter(Boolean).join(" · ");
    body.append(title, meta);
    const calendar = document.createElement("button");
    calendar.type = "button";
    calendar.className = "upcoming-calendar";
    calendar.textContent = "أضف للتقويم";
    calendar.addEventListener("click", () => downloadCalendarEvent(initiative, start));
    item.append(when, body, calendar);
    list.append(item);
  });
}

function downloadCalendarEvent(initiative, start) {
  const pad = (value) => String(value).padStart(2, "0");
  const stamp = (date) => `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}00Z`;
  const escape = (value) => String(value || "").replace(/[\\,;]/g, (match) => `\\${match}`).replace(/\r?\n/g, "\\n");
  const durationHours = Math.min(Math.max(Number(initiative.hours) || 2, 1), 12);
  const end = new Date(start.getTime() + durationHours * 3600000);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Wahdat Altatawu//AR",
    "BEGIN:VEVENT",
    `UID:${initiative.id || Date.now()}@wahdat-altatawu`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${escape(initiative.title || "فرصة تطوعية")}`,
    `LOCATION:${escape(initiative.location)}`,
    `DESCRIPTION:${escape([initiative.teamName ? `الفريق: ${initiative.teamName}` : "", initiative.description].filter(Boolean).join("\n"))}`,
    "BEGIN:VALARM",
    "TRIGGER:-P1D",
    "ACTION:DISPLAY",
    "DESCRIPTION:تذكير بمشاركتك التطوعية غدًا",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR"
  ];
  const blob = new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `${(initiative.title || "مشاركة").replace(/[\\/:*?"<>|]/g, "-")}.ics`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

async function cancelParticipationRequest(request, title, button) {
  if (!requireFirebase() || !currentUser) return;
  if (!window.confirm(`إلغاء طلب مشاركتك في "${title || "هذه الفرصة"}"؟\nتقدر تسجل فيها مرة ثانية ما دام التسجيل مفتوح.`)) return;
  button.disabled = true;
  button.textContent = "جارٍ الإلغاء...";
  try {
    await db.collection("participationRequests").doc(request.id).delete();
    showToast("تم إلغاء طلب المشاركة.");
    await loadMyParticipationRequests(currentUser);
  } catch (error) {
    button.disabled = false;
    button.textContent = "إلغاء الطلب";
    showToast(firebaseError(error));
  }
}

async function renderMySummaryTeam() {
  const target = document.getElementById("mySummaryTeam");
  if (!target) return;
  const teamId = currentProfile?.teamId;
  const leaveButton = document.getElementById("leaveTeamButton");
  if (leaveButton) leaveButton.hidden = true;
  if (!teamId) {
    target.textContent = "بدون فريق";
    return;
  }
  try {
    const team = await db.collection("teams").doc(teamId).get();
    target.textContent = team.exists ? (team.data().name || "فريقك") : "—";
    if (leaveButton) leaveButton.hidden = (currentProfile.role || "volunteer") !== "volunteer";
  } catch (error) {
    console.warn("Team name could not be loaded.", error);
    target.textContent = "—";
  }
}

async function loadMyTeamJoinRequests(user) {
  if (!firebaseReady || !user) return;
  const rows = document.getElementById("myTeamJoinRequests");
  const empty = document.getElementById("myTeamJoinRequestsEmpty");
  const snapshot = await db.collection("teamJoinRequests")
    .where("volunteerUid", "==", user.uid)
    .get();
  const requests = snapshot.docs.sort((a, b) =>
    (b.data().createdAt?.toMillis?.() || 0) - (a.data().createdAt?.toMillis?.() || 0)
  );
  const needsTeamNames = requests.some((item) => !item.data().teamName);
  const teamNames = needsTeamNames ? await loadPublicTeamNames() : new Map();
  rows.replaceChildren();
  empty.hidden = requests.length > 0;
  empty.textContent = "لا توجد طلبات انضمام حتى الآن.";
  requests.forEach((item) => {
    const request = item.data();
    const row = document.createElement("tr");
    const teamName = document.createElement("td");
    teamName.textContent = request.teamName || teamNames.get(request.teamId) || "فريق";
    const status = document.createElement("td");
    const statusBadge = document.createElement("span");
    const statusKey = ["pending", "accepted", "rejected"].includes(request.status) ? request.status : "pending";
    statusBadge.className = `record-badge record-badge-${statusKey}`;
    statusBadge.textContent = statusKey === "pending" ? "قيد المراجعة" : statusKey === "accepted" ? "مقبول" : "مرفوض";
    status.append(statusBadge);
    if (statusKey === "rejected" && request.reviewNote) {
      const reason = document.createElement("small");
      reason.className = "record-reason";
      reason.textContent = `السبب: ${request.reviewNote}`;
      status.append(reason);
    }
    const date = document.createElement("td");
    date.textContent = formatDateValue(request.createdAt);
    row.append(teamName, status, date);
    rows.append(row);
  });
}

async function loadMyNotifications(user) {
  const rows = document.getElementById("myNotifications");
  const empty = document.getElementById("myNotificationsEmpty");
  const snapshot = await db.collection("notifications")
    .where("recipientUid", "==", user.uid)
    .get();
  const notifications = snapshot.docs.sort((a, b) =>
    (b.data().createdAt?.toMillis?.() || 0) - (a.data().createdAt?.toMillis?.() || 0)
  );
  rows.replaceChildren();
  empty.hidden = notifications.length > 0;
  empty.textContent = "لا توجد تنبيهات أو تحذيرات.";
  notifications.forEach((item) => {
    const notification = item.data();
    const row = document.createElement("tr");
    const type = document.createElement("td");
    const typeBadge = document.createElement("span");
    typeBadge.className = `record-badge ${notification.type === "warning" ? "record-badge-warning" : "record-badge-alert"}`;
    typeBadge.textContent = notification.type === "warning" ? "تحذير" : "تنبيه";
    type.append(typeBadge);
    if (!notification.readAt) {
      const fresh = document.createElement("span");
      fresh.className = "record-new-badge";
      fresh.textContent = "جديد";
      type.append(fresh);
      row.classList.add("is-unread");
    }
    const message = document.createElement("td");
    message.className = "record-message";
    message.textContent = notification.message;
    const date = document.createElement("td");
    date.textContent = formatDateValue(notification.createdAt);
    row.append(type, message, date);
    rows.append(row);
  });
  const unread = notifications.filter((item) => !item.data().readAt);
  setUnreadNotice(unread.length);
  if (unread.length) watchNotificationsSeen(unread);
}

function setUnreadNotice(count) {
  const notice = document.getElementById("unreadNotice");
  if (!notice) return;
  notice.hidden = count === 0;
  notice.querySelector("strong").textContent = String(count);
}

let notificationsSeenObserver = null;
function watchNotificationsSeen(unread) {
  notificationsSeenObserver?.disconnect();
  const table = document.getElementById("myNotifications");
  if (!table || !("IntersectionObserver" in window)) return;
  notificationsSeenObserver = new IntersectionObserver(async (entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    notificationsSeenObserver.disconnect();
    // Give the volunteer a moment to see the "new" marks before clearing them.
    setTimeout(async () => {
      try {
        const batch = db.batch();
        unread.forEach((item) => batch.update(item.ref, { readAt: firebase.firestore.FieldValue.serverTimestamp() }));
        await batch.commit();
        setUnreadNotice(0);
      } catch (error) {
        console.warn("Notifications could not be marked as read.", error);
      }
    }, 4000);
  }, { threshold: 0.4 });
  notificationsSeenObserver.observe(table);
}

document.getElementById("unreadNotice")?.addEventListener("click", () => {
  document.getElementById("myNotifications")?.closest(".member-record-card, article")
    ?.scrollIntoView({ behavior: "smooth", block: "center" });
});
document.getElementById("profileReminderButton")?.addEventListener("click", () => openVolunteerSettings());

function renderProfileReminder() {
  const reminder = document.getElementById("profileReminder");
  if (!reminder) return;
  const missing = [];
  if (!currentProfile?.phone) missing.push("رقم الجوال");
  if (!currentProfile?.gender) missing.push("الجنس");
  if (!currentProfile?.nationality) missing.push("الجنسية");
  reminder.hidden = missing.length === 0;
  if (missing.length) {
    reminder.querySelector("span").textContent =
      `أكمل ملفك: ينقصك ${missing.join(" و")}. ${missing.includes("رقم الجوال") ? "قائد الفريق يحتاج رقمك للتواصل معك قبل المبادرة." : ""}`;
  }
}

function findInitiative(initiativeId) {
  return publicInitiatives.find((initiative) => initiative.id === initiativeId) || null;
}

async function resolveInitiativeTitle(initiativeId) {
  const cached = findInitiative(initiativeId);
  if (cached) return cached.title || "مبادرة تطوعية";
  if (!firebaseReady) return "مبادرة تطوعية";
  try {
    const snapshot = await db.collection("initiatives").doc(initiativeId).get();
    if (snapshot.exists) {
      const initiative = { id: snapshot.id, ...snapshot.data() };
      publicInitiatives.push(initiative);
      return initiative.title || "مبادرة تطوعية";
    }
  } catch (error) {
    // Volunteers cannot read archived initiatives; fall back to a neutral label.
  }
  return "مبادرة تطوعية";
}

const certificateStatuses = {
  pending: "قيد المراجعة",
  approved: "معتمد",
  issued: "صادر",
  rejected: "مرفوض"
};

function certificateStatusLabel(certificate) {
  const status = certificate.status || "issued";
  return certificateStatuses[status] || status;
}

async function loadMyCertificates(user) {
  const rows = document.getElementById("myCertificates");
  const empty = document.getElementById("myCertificatesEmpty");
  const snapshot = await db.collection("certificates")
    .where("volunteerUid", "==", user.uid)
    .get();
  const certificates = snapshot.docs.sort((a, b) =>
    (b.data().createdAt?.toMillis?.() || 0) - (a.data().createdAt?.toMillis?.() || 0)
  );
  const titles = new Map(await Promise.all(certificates.map(async (item) => [
    item.id,
    await resolveInitiativeTitle(item.data().initiativeId)
  ])));
  rows.replaceChildren();
  empty.hidden = certificates.length > 0;
  empty.textContent = "لا توجد شهادات مسجلة.";
  const issued = certificates.filter((item) => (item.data().status || "issued") === "issued");
  document.getElementById("mySummaryCertificates").textContent = String(issued.length);
  document.getElementById("mySummaryHours").textContent = String(
    issued.reduce((sum, item) => sum + (Number(item.data().hours) || 0), 0)
  );
  renderMyBadges();
  certificates.forEach((item) => {
    const certificate = item.data();
    const status = certificate.status || "issued";
    const row = document.createElement("tr");
    const initiative = document.createElement("td");
    initiative.className = "certificate-initiative-cell";
    const initiativeTitle = document.createElement("span");
    initiativeTitle.className = "record-cell-primary";
    initiativeTitle.textContent = titles.get(item.id) || certificate.initiativeTitle || "مبادرة تطوعية";
    initiative.append(initiativeTitle);
    if (certificate.initiativeDate) {
      const initiativeDate = document.createElement("span");
      initiativeDate.className = "record-cell-secondary";
      initiativeDate.textContent = certificate.initiativeDate;
      initiative.append(initiativeDate);
    }
    const hours = document.createElement("td");
    hours.textContent = String(certificate.hours || 0);
    const certificateCell = document.createElement("td");
    certificateCell.className = "certificate-status-cell";
    const badge = document.createElement("span");
    badge.className = `record-badge record-badge-${status}`;
    badge.textContent = certificateStatusLabel(certificate);
    certificateCell.append(badge);
    if (status === "issued" && certificate.certificateNumber) {
      const pdf = document.createElement("button");
      pdf.type = "button";
      pdf.className = "record-pdf-button";
      pdf.textContent = "حفظ PDF";
      pdf.addEventListener("click", () => {
        if (window.NabdCertificates) {
          window.NabdCertificates.open({ ...certificate, status: "issued" });
        }
      });
      certificateCell.append(pdf);
    }
    if (typeof certificate.certificateUrl === "string" && /^https:\/\//i.test(certificate.certificateUrl)) {
      const link = document.createElement("a");
      link.href = certificate.certificateUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "عرض الشهادة";
      certificateCell.append(link);
    }
    if (status === "issued" && certificate.certificateNumber) {
      const number = document.createElement("span");
      number.className = "record-cell-secondary";
      number.textContent = certificate.certificateNumber;
      certificateCell.append(number);
    }
    row.append(initiative, hours, certificateCell);
    rows.append(row);
  });
}

function initiativeName(id) {
  return findInitiative(id)?.title || "مبادرة تطوعية";
}

function participationFor(initiativeId) {
  return myParticipationRequests
    .filter((request) => request.initiativeId === initiativeId)
    .sort((left, right) =>
      (right.createdAt?.toMillis?.() || 0) - (left.createdAt?.toMillis?.() || 0)
    )[0] || null;
}

function applyInitiativeButtonStates() {
  document.querySelectorAll("#publicInitiativeGrid [data-initiative-id]").forEach((card) => {
    const button = card.querySelector(".initiative-join-button");
    if (!button || button.dataset.busy === "true") return;
    const request = currentUser ? participationFor(card.dataset.initiativeId) : null;
    button.classList.remove("is-pending", "is-accepted", "is-rejected");
    button.disabled = false;
    if (!request) {
      button.innerHTML = `سجّل للمشاركة ${ARROW_ICON}`;
      return;
    }
    if (request.status === "accepted") {
      button.disabled = true;
      button.classList.add("is-accepted");
      button.textContent = "أنت مشارك في هذه الفرصة";
    } else if (request.status === "rejected") {
      button.classList.add("is-rejected");
      button.innerHTML = `إعادة التسجيل بعد الرفض ${ARROW_ICON}`;
    } else {
      button.disabled = true;
      button.classList.add("is-pending");
      button.textContent = "طلبك قيد المراجعة";
    }
  });
}

async function createParticipationRequest(user, initiativeId, button = null) {
  if (!requireFirebase()) return;
  const existing = participationFor(initiativeId);
  if (existing && existing.status !== "rejected") {
    showToast(existing.status === "accepted"
      ? "أنت مشارك في هذه الفرصة بالفعل."
      : "لديك طلب قيد المراجعة لهذه الفرصة.");
    applyInitiativeButtonStates();
    return;
  }
  if (button) {
    button.dataset.busy = "true";
    button.disabled = true;
    button.textContent = "جارٍ إرسال الطلب...";
  }
  try {
    const [profileSnapshot, requestsSnapshot] = await Promise.all([
      db.collection("volunteers").doc(user.uid).get(),
      db.collection("participationRequests").where("volunteerUid", "==", user.uid).get()
    ]);
    if (!profileSnapshot.exists) {
      showToast("حساب المتطوع غير مكتمل. تواصل مع إدارة المنصة.");
      return;
    }
    participationLoadToken += 1;
    myParticipationRequests = requestsSnapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
    const duplicate = participationFor(initiativeId);
    if (duplicate && duplicate.status !== "rejected") {
      applyInitiativeButtonStates();
      showToast(duplicate.status === "accepted"
        ? "أنت مشارك في هذه الفرصة بالفعل."
        : "لديك طلب قيد المراجعة لهذه الفرصة.");
      return;
    }
    const requestPayload = {
      initiativeId,
      initiativeName: initiativeName(initiativeId),
      volunteerUid: user.uid,
      volunteerName: profileSnapshot.data().displayName,
      volunteerEmail: user.email,
      status: "pending",
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    };
    if (profileSnapshot.data().phone) requestPayload.volunteerPhone = profileSnapshot.data().phone;
    await db.collection("participationRequests").add(requestPayload);
    myParticipationRequests.push({
      initiativeId,
      initiativeName: initiativeName(initiativeId),
      status: "pending",
      createdAt: { toMillis: () => Date.now() }
    });
    applyInitiativeButtonStates();
    showToast("تم إرسال طلب المشاركة، وستصلك النتيجة بعد مراجعته.");
  } catch (error) {
    showToast(firebaseError(error));
  } finally {
    if (button) delete button.dataset.busy;
    applyInitiativeButtonStates();
  }
}

document.getElementById("publicInitiativeGrid").addEventListener("click", async (event) => {
  const button = event.target.closest(".initiative-join-button");
  if (!button || button.disabled) return;
  const initiativeId = button.closest("[data-initiative-id]")?.dataset.initiativeId;
  if (!initiativeId) return;
  const user = currentUser || auth?.currentUser || null;
  if (user) {
    await createParticipationRequest(user, initiativeId, button);
    return;
  }
  openAuth("login", initiativeId);
});

document.getElementById("registerForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!requireFirebase()) return;
  const form = event.currentTarget;
  const name = document.getElementById("registerName").value.trim();
  const username = document.getElementById("registerUsername").value.trim();
  const email = document.getElementById("registerEmail").value.trim();
  const phone = document.getElementById("registerPhone").value.trim();
  const password = document.getElementById("registerPassword").value;
  if (name.length < 2 || name.length > 100 || !/^[A-Za-z0-9._-]{3,32}$/.test(username)) {
    showToast("تحقق من الاسم واسم المستخدم. اسم المستخدم من 3 إلى 32 خانة.");
    return;
  }
  if (!isValidPhone(phone)) {
    showToast("أدخل رقم جوال صحيحًا (7 إلى 20 رقمًا).");
    return;
  }
  setFormBusy(form, true, "جارٍ إنشاء حسابك...");
  let credential = null;
  let profileSaved = false;
  try {
    credential = await auth.createUserWithEmailAndPassword(email, password);
    await credential.user.updateProfile({ displayName: name });

    const uid = credential.user.uid;
    const createdAt = firebase.firestore.FieldValue.serverTimestamp();
    let usernameSaved = true;
    let usernameAvailable = null;
    try {
      const mapping = await db.collection("loginUsernames").doc(username.toLowerCase()).get();
      usernameAvailable = !mapping.exists;
    } catch (error) {
      if (error.code !== "permission-denied") throw error;
    }
    if (usernameAvailable === false) {
      throw Object.assign(new Error("Username is already taken."), { code: "signup/username-taken" });
    }

    try {
      const batch = db.batch();
      batch.set(db.collection("volunteers").doc(uid), {
        uid, displayName: name, email, phone, username, role: "volunteer", createdAt
      });
      batch.set(db.collection("loginUsernames").doc(username.toLowerCase()), { uid, email });
      await batch.commit();
    } catch (error) {
      if (error.code !== "permission-denied") throw error;
      // Older rules may not allow the username fields yet; keep signup working.
      usernameSaved = false;
      try {
        await db.collection("volunteers").doc(uid).set({
          uid, displayName: name, email, phone, role: "volunteer", createdAt
        });
      } catch (profileError) {
        try {
          await db.collection("volunteers").doc(uid).set({
            uid, displayName: name, email, role: "volunteer", createdAt
          });
        } catch (legacyProfileError) {
          throw Object.assign(new Error("Profile could not be saved."), { code: "signup/profile-denied" });
        }
      }
    }

    profileSaved = true;
    form.reset();
    setSignedInHeader(credential.user, {
      uid, displayName: name, email, phone, username, role: "volunteer", createdAt: new Date()
    });
    authScreen.hidden = true;
    publicSite.hidden = false;
    showToast(usernameSaved
      ? "تم إنشاء حساب المتطوع بنجاح. يمكنك الدخول لاحقًا ببريدك الإلكتروني."
      : "تم إنشاء حسابك بنجاح. سجّل الدخول ببريدك الإلكتروني.");
    if (pendingInitiative) {
      const requestedInitiative = pendingInitiative;
      pendingInitiative = null;
      await createParticipationRequest(credential.user, requestedInitiative);
    }
  } catch (error) {
    if (credential && !profileSaved) {
      try {
        await credential.user.delete();
      } catch (cleanupError) {
        console.error(cleanupError);
      }
      try {
        await auth.signOut();
      } catch (signOutError) {
        console.error(signOutError);
      }
    }
    showToast(firebaseError(error));
  } finally {
    setFormBusy(form, false);
  }
});

document.getElementById("loginForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!requireFirebase()) return;
  const form = event.currentTarget;
  const identifier = document.getElementById("loginUsername").value.trim();
  const password = document.getElementById("loginPassword").value;
  const rememberDevice = document.getElementById("loginRemember")?.checked !== false;
  await applyRememberChoice(rememberDevice);
  rememberSignIn(identifier, rememberDevice);
  setFormBusy(form, true, "جارٍ تسجيل الدخول...");
  try {
    let credential;
    if (identifier.includes("@")) {
      credential = await auth.signInWithEmailAndPassword(identifier, password);
    } else {
      const result = await functions.httpsCallable("usernameSignIn")({
        username: identifier,
        password,
        apiKey: firebaseConfig.apiKey
      });
      credential = await auth.signInWithCustomToken(result.data.customToken);
    }
    const profile = await db.collection("volunteers").doc(credential.user.uid).get();
    if (!profile.exists) {
      await auth.signOut();
      document.getElementById("loginPassword").value = "";
      showToast("هذا الحساب غير مسجل كمتطوع. تواصل مع إدارة المنصة.");
      return;
    }
    if (!isVolunteerProfile(profile.data())) {
      await auth.signOut();
      document.getElementById("loginPassword").value = "";
      showToast("هذا الحساب إداري. سجّل الدخول من بوابة الإدارة بدلًا من الموقع العام.");
      return;
    }
    const profileData = profile.data();
    profileData.role = "volunteer";
    profileData.displayName = profileData.displayName || credential.user.displayName || "متطوع";
    profileData.email = profileData.email || credential.user.email;
    profileData.username = profileData.username || (identifier.includes("@") ? "" : identifier);
    currentProfile = profileData;
    setSignedInHeader(credential.user, profileData);
    authScreen.hidden = true;
    publicSite.hidden = false;
    document.getElementById("loginPassword").value = "";
    showToast("تم تسجيل الدخول بنجاح.");
    if (pendingInitiative) {
      const requestedInitiative = pendingInitiative;
      pendingInitiative = null;
      await createParticipationRequest(credential.user, requestedInitiative);
    }
  } catch (error) {
    showToast(firebaseError(error));
  } finally {
    setFormBusy(form, false);
  }
});

document.getElementById("volunteerProfileForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!requireFirebase() || !currentUser || !currentProfile) return;
  const form = event.currentTarget;
  const button = form.querySelector("button[type=submit]");
  const displayName = document.getElementById("volunteerProfileName").value.trim();
  const phone = document.getElementById("volunteerProfilePhone").value.trim();
  const gender = document.getElementById("volunteerProfileGender").value;
  const nationality = document.getElementById("volunteerProfileNationality").value.trim();
  if (displayName.length < 2 || displayName.length > 100 || nationality.length > 80) {
    showToast("تحقق من الاسم والجنسية قبل الحفظ.");
    return;
  }
  if (phone && !isValidPhone(phone)) {
    showToast("أدخل رقم جوال صحيحًا (7 إلى 20 رقمًا).");
    return;
  }

  button.disabled = true;
  try {
    await db.collection("volunteers").doc(currentUser.uid).update({
      displayName,
      email: currentUser.email,
      phone: phone || firebase.firestore.FieldValue.delete(),
      gender: gender || firebase.firestore.FieldValue.delete(),
      nationality: nationality || firebase.firestore.FieldValue.delete(),
      interests: chosenInterests()
    });
    currentProfile = { ...currentProfile, displayName, email: currentUser.email, phone, gender, nationality, interests: chosenInterests() };
    if (typeof renderInitiativeGrid === "function" && publicInitiatives.length) renderInitiativeGrid();
    renderProfileReminder();
    try {
      await currentUser.updateProfile({ displayName });
    } catch (error) {
      showToast(`تم حفظ بيانات الملف الشخصي، لكن تعذر تحديث اسم العرض في الحساب: ${firebaseError(error)}`);
      return;
    }
    showToast("تم حفظ بياناتك الشخصية.");
  } catch (error) {
    showToast(firebaseError(error));
  } finally {
    button.disabled = false;
  }
});

async function reauthenticateVolunteer(password) {
  const credential = firebase.auth.EmailAuthProvider.credential(currentUser.email, password);
  await currentUser.reauthenticateWithCredential(credential);
}

document.getElementById("volunteerUsernameForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!requireFirebase() || !currentUser || !currentProfile) return;
  const form = event.currentTarget;
  const button = form.querySelector("button[type=submit]");
  const currentPassword = document.getElementById("volunteerUsernamePassword").value;
  const newUsername = document.getElementById("volunteerNewUsername").value.trim();
  if (!/^[A-Za-z0-9._-]{3,32}$/.test(newUsername)) {
    showToast("اسم المستخدم من 3 إلى 32 خانة، ويقبل الأحرف الإنجليزية والأرقام و . و _ و -.");
    return;
  }

  button.disabled = true;
  try {
    await reauthenticateVolunteer(currentPassword);
    const result = await functions.httpsCallable("setAccountUsername")({ username: newUsername });
    currentProfile = { ...currentProfile, username: result.data.username };
    document.getElementById("volunteerUsername").value = result.data.username;
    form.reset();
    document.getElementById("volunteerNewUsername").value = result.data.username;
    showToast("تم تغيير اسم المستخدم بنجاح.");
  } catch (error) {
    showToast(firebaseError(error));
  } finally {
    button.disabled = false;
  }
});

document.getElementById("volunteerPasswordForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!requireFirebase() || !currentUser) return;
  const form = event.currentTarget;
  const button = form.querySelector("button[type=submit]");
  const currentPassword = document.getElementById("volunteerCurrentPassword").value;
  const newPassword = document.getElementById("volunteerNewPassword").value;
  if (newPassword.length < 6) {
    showToast("كلمة المرور الجديدة يجب ألا تقل عن 6 أحرف.");
    return;
  }
  button.disabled = true;
  try {
    await reauthenticateVolunteer(currentPassword);
    await currentUser.updatePassword(newPassword);
    form.reset();
    showToast("تم تغيير كلمة المرور بنجاح.");
  } catch (error) {
    showToast(firebaseError(error));
  } finally {
    button.disabled = false;
  }
});

function renderPublishedInitiative(initiative, index) {
  const article = document.createElement("article");
  const themes = [["cover-green", "✳"], ["cover-blue", "♡"], ["cover-orange", "✦"]];
  const [theme, symbol] = themes[index % themes.length];
  article.className = "public-initiative-card";
  article.dataset.initiativeId = initiative.id;
  article.dataset.category = initiative.category || "تطوع";
  const cover = document.createElement("div");
  cover.className = `initiative-card-cover ${theme}`;
  cover.innerHTML = `<span class="cover-symbol">${symbol}</span><span class="cover-tag"></span><span class="cover-number">${String(index + 1).padStart(2, "0")}</span>`;
  cover.querySelector(".cover-tag").textContent = initiative.category || "تطوع";
  if (isSuggested(initiative)) {
    const suggested = document.createElement("span");
    suggested.className = "suggested-tag";
    suggested.textContent = "★ مقترحة لك";
    cover.append(suggested);
  }
  if (renderCoverVideo(cover, initiative)) {
    // A video replaces the picture.
  } else if (typeof initiative.coverImage === "string"
    && /^data:image\/(jpeg|gif);base64,[A-Za-z0-9+/=]+$/.test(initiative.coverImage)) {
    cover.classList.add("has-photo");
    cover.style.backgroundImage = `url("${initiative.coverImage}")`;
    cover.setAttribute("role", "img");
    cover.setAttribute("aria-label", `صورة ${initiative.title || "الفرصة"}`);
  }
  const content = document.createElement("div");
  content.className = "public-card-content";
  const meta = document.createElement("div");
  meta.className = "card-meta";
  const date = document.createElement("span");
  date.textContent = [formatInitiativeDate(initiative.date), formatInitiativeTime(initiative.time)]
    .filter(Boolean).join(" · ");
  const status = document.createElement("span");
  status.className = "available-status";
  status.innerHTML = "<i></i> التسجيل مفتوح";
  meta.append(date, status);
  const title = document.createElement("h3");
  title.textContent = initiative.title || "مبادرة تطوعية";
  const description = document.createElement("p");
  description.textContent = initiative.description || "";
  const details = document.createElement("div");
  details.className = "card-details";
  const location = document.createElement("span");
  location.textContent = `⌖ ${initiative.location || "يحدد لاحقًا"}`;
  const hours = document.createElement("span");
  hours.textContent = `◷ ${Number(initiative.hours) || 0} ساعات`;
  const spots = document.createElement("span");
  spots.textContent = initiative.requiredVolunteers
    ? `◎ ${Number(initiative.requiredVolunteers)} متطوع`
    : "◎ مقاعد متاحة";
  details.append(location, hours, spots);
  const more = document.createElement("details");
  more.className = "card-more";
  const summary = document.createElement("summary");
  summary.textContent = "التفاصيل";
  more.append(summary);
  const facts = [
    ["الفريق المنفّذ", initiative.teamName],
    ["الموعد", [formatInitiativeDate(initiative.date), formatInitiativeTime(initiative.time)].filter(Boolean).join(" · ")],
    ["تاريخ البدء", initiative.startDate ? formatInitiativeDate(initiative.startDate) : ""],
    ["تاريخ النهاية", initiative.endDate ? formatInitiativeDate(initiative.endDate) : ""],
    ["المكان", initiative.location],
    ["الساعات التطوعية", initiative.hours ? `${Number(initiative.hours)} ساعات` : ""],
    ["العدد المطلوب", initiative.requiredVolunteers ? `${Number(initiative.requiredVolunteers)} متطوع` : ""]
  ].filter(([, value]) => value);
  const factList = document.createElement("dl");
  facts.forEach(([label, value]) => {
    const term = document.createElement("dt");
    term.textContent = label;
    const definition = document.createElement("dd");
    definition.textContent = value;
    factList.append(term, definition);
  });
  more.append(factList);
  if (initiative.description) {
    const fullDescription = document.createElement("p");
    fullDescription.textContent = initiative.description;
    more.append(fullDescription);
  }
  if (Array.isArray(initiative.tasks) && initiative.tasks.length) {
    const tasksTitle = document.createElement("strong");
    tasksTitle.textContent = "المهام التطوعية";
    const tasks = document.createElement("ul");
    initiative.tasks.forEach((task) => {
      const item = document.createElement("li");
      item.textContent = task;
      tasks.append(item);
    });
    more.append(tasksTitle, tasks);
  }
  const joinButton = document.createElement("button");
  joinButton.type = "button";
  joinButton.className = "initiative-join-button";
  joinButton.innerHTML = `سجّل للمشاركة ${ARROW_ICON}`;
  const actions = document.createElement("div");
  actions.className = "card-actions";
  const shareButton = document.createElement("button");
  shareButton.type = "button";
  shareButton.className = "card-share-button";
  shareButton.textContent = "مشاركة";
  shareButton.setAttribute("aria-label", `مشاركة فرصة ${initiative.title || ""}`);
  shareButton.addEventListener("click", () => shareOpportunity(initiative));
  actions.append(joinButton, shareButton);
  content.append(meta, title, description, details, more, actions);
  article.append(cover, content);
  return article;
}

function youtubeId(url) {
  const match = /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/))([A-Za-z0-9_-]{11})/.exec(url);
  return match ? match[1] : "";
}

function renderCoverVideo(cover, initiative) {
  const url = typeof initiative.coverVideo === "string" ? initiative.coverVideo.trim() : "";
  if (!/^https:\/\/[^\s"<>]+$/.test(url)) return false;
  cover.classList.add("has-photo", "has-video");
  const id = youtubeId(url);
  if (id) {
    cover.style.backgroundImage = `url("https://i.ytimg.com/vi/${id}/hqdefault.jpg")`;
    const play = document.createElement("button");
    play.type = "button";
    play.className = "cover-play";
    play.setAttribute("aria-label", `تشغيل فيديو ${initiative.title || "الفرصة"}`);
    play.innerHTML = "<span>▶</span>";
    play.addEventListener("click", () => {
      const frame = document.createElement("iframe");
      frame.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1`;
      frame.title = initiative.title || "فيديو الفرصة";
      frame.allow = "autoplay; encrypted-media; picture-in-picture";
      frame.allowFullscreen = true;
      frame.className = "cover-media";
      play.replaceWith(frame);
    });
    cover.append(play);
    return true;
  }
  if (/\.(mp4|webm|mov)(\?|#|$)/i.test(url)) {
    const video = document.createElement("video");
    video.className = "cover-media";
    video.src = url;
    video.muted = true;
    video.loop = true;
    video.autoplay = true;
    video.playsInline = true;
    video.preload = "metadata";
    video.setAttribute("aria-label", `فيديو ${initiative.title || "الفرصة"}`);
    cover.append(video);
    return true;
  }
  // Any other video page (Instagram, TikTok, Drive...): a play button that opens it.
  const link = document.createElement("a");
  link.className = "cover-play";
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.setAttribute("aria-label", `مشاهدة فيديو ${initiative.title || "الفرصة"}`);
  link.innerHTML = "<span>▶</span>";
  cover.append(link);
  return true;
}

function formatInitiativeTime(value) {
  const match = /^(\d{1,2}):(\d{2})/.exec(String(value || ""));
  if (!match) return "";
  const hour = Number(match[1]);
  const suffix = hour < 12 ? "ص" : "م";
  const hour12 = hour % 12 || 12;
  return `${hour12}:${match[2]} ${suffix}`;
}

function formatInitiativeDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return value || "يحدد لاحقًا";
  }
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime()) ? value : formatArabicDate(date);
}

function opportunityFilterState() {
  return {
    text: (document.getElementById("opportunitySearch")?.value || "").trim().toLowerCase(),
    category: document.getElementById("opportunityCategory")?.value || "",
    when: document.getElementById("opportunityWhen")?.value || ""
  };
}

function matchesOpportunityFilters(initiative, filters) {
  if (filters.category && (initiative.category || "") !== filters.category) return false;
  if (filters.text) {
    const haystack = [initiative.title, initiative.description, initiative.location, initiative.teamName, initiative.category]
      .filter(Boolean).join(" ").toLowerCase();
    if (!haystack.includes(filters.text)) return false;
  }
  if (filters.when) {
    const start = initiativeStart(initiative);
    if (!start) return false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const limit = new Date(today);
    limit.setDate(limit.getDate() + ({ soon: 3, week: 7 }[filters.when] || 31));
    if (start < today || start > limit) return false;
  }
  return true;
}

function syncOpportunityCategories() {
  const select = document.getElementById("opportunityCategory");
  if (!select) return;
  const current = select.value;
  const categories = [...new Set(publicInitiatives.map((item) => item.category).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "ar"));
  select.replaceChildren(new Option("كل المجالات", ""), ...categories.map((category) => new Option(category, category)));
  select.value = categories.includes(current) ? current : "";
}

function renderInitiativeGrid() {
  const grid = document.getElementById("publicInitiativeGrid");
  const browseButton = document.getElementById("browseAllButton");
  const filtersBar = document.getElementById("opportunityFilters");
  const noMatch = document.getElementById("opportunityNoMatch");
  grid.replaceChildren();
  if (filtersBar) filtersBar.hidden = publicInitiatives.length < 2;
  if (noMatch) noMatch.hidden = true;
  if (!publicInitiatives.length) {
    const empty = document.createElement("div");
    empty.className = "public-empty-state";
    empty.innerHTML = EMPTY_OPPORTUNITIES_HTML;
    grid.append(empty);
    if (browseButton) browseButton.hidden = true;
    return;
  }
  syncOpportunityCategories();
  const filters = opportunityFilterState();
  const filtering = Boolean(filters.text || filters.category || filters.when);
  const matching = publicInitiatives.filter((initiative) => matchesOpportunityFilters(initiative, filters));
  // Opportunities in the volunteer's chosen fields come first (stable order otherwise).
  if (myInterests().length) matching.sort((a, b) => Number(isSuggested(b)) - Number(isSuggested(a)));
  if (noMatch) noMatch.hidden = matching.length > 0;
  const visible = showAllInitiatives || filtering ? matching : matching.slice(0, 3);
  visible.forEach((initiative, index) => {
    grid.append(renderPublishedInitiative(initiative, index));
  });
  if (browseButton) {
    browseButton.hidden = filtering || publicInitiatives.length <= 3;
    browseButton.setAttribute("aria-expanded", String(showAllInitiatives));
    browseButton.innerHTML = showAllInitiatives
      ? "عرض أقل"
      : `عرض جميع المبادرات (${publicInitiatives.length}) ${ARROW_ICON}`;
  }
  applyInitiativeButtonStates();
  openSharedOpportunity();
}

["opportunitySearch", "opportunityCategory", "opportunityWhen"].forEach((id) => {
  const control = document.getElementById(id);
  control?.addEventListener(id === "opportunitySearch" ? "input" : "change", () => renderInitiativeGrid());
});

let sharedOpportunityHandled = false;
function openSharedOpportunity() {
  if (sharedOpportunityHandled) return;
  const match = /^#opportunity-(.+)$/.exec(window.location.hash);
  if (!match) return;
  const id = decodeURIComponent(match[1]);
  if (!findInitiative(id)) return;
  sharedOpportunityHandled = true;
  if (!document.querySelector(`[data-initiative-id="${CSS.escape(id)}"]`)) {
    showAllInitiatives = true;
    renderInitiativeGrid();
  }
  const card = document.querySelector(`[data-initiative-id="${CSS.escape(id)}"]`);
  if (!card) return;
  const details = card.querySelector(".card-more");
  if (details) details.open = true;
  card.classList.add("is-shared");
  setTimeout(() => card.scrollIntoView({ behavior: "smooth", block: "center" }), 300);
}

async function shareOpportunity(initiative) {
  const url = `${window.location.origin}${window.location.pathname}#opportunity-${encodeURIComponent(initiative.id)}`;
  const text = `فرصة تطوعية: ${initiative.title || ""}${initiative.date ? ` — ${formatInitiativeDate(initiative.date)}` : ""}`;
  if (navigator.share) {
    try {
      await navigator.share({ title: initiative.title || "فرصة تطوعية", text, url });
      return;
    } catch (error) {
      if (error?.name === "AbortError") return;
    }
  }
  try {
    await navigator.clipboard.writeText(`${text}\n${url}`);
    showShareNotice("تم نسخ رابط الفرصة.");
  } catch (error) {
    window.open(`https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`, "_blank", "noopener");
  }
}

function showShareNotice(message) {
  let notice = document.getElementById("shareNotice");
  if (!notice) {
    notice = document.createElement("div");
    notice.id = "shareNotice";
    notice.className = "share-notice";
    notice.setAttribute("role", "status");
    document.body.append(notice);
  }
  notice.textContent = message;
  notice.classList.add("is-visible");
  clearTimeout(showShareNotice.timer);
  showShareNotice.timer = setTimeout(() => notice.classList.remove("is-visible"), 2400);
}

function renderInitiativeSkeletons() {
  const grid = document.getElementById("publicInitiativeGrid");
  grid.replaceChildren();
  for (let index = 0; index < 3; index += 1) {
    const skeleton = document.createElement("div");
    skeleton.className = "public-initiative-card skeleton-card";
    skeleton.setAttribute("aria-hidden", "true");
    skeleton.innerHTML = '<div class="skeleton-block skeleton-cover"></div><div class="public-card-content"><div class="skeleton-block skeleton-line skeleton-line-short"></div><div class="skeleton-block skeleton-line"></div><div class="skeleton-block skeleton-line skeleton-line-medium"></div><div class="skeleton-block skeleton-button"></div></div>';
    grid.append(skeleton);
  }
}

async function loadPublishedInitiatives() {
  if (!firebaseReady) return;
  renderInitiativeSkeletons();
  try {
    const snapshot = await db.collection("initiatives")
      .where("published", "==", true)
      .where("status", "==", "open")
      .get();
    publicInitiatives = snapshot.docs
      .map((item) => ({ id: item.id, ...item.data() }))
      .sort((left, right) => String(left.date || "").localeCompare(String(right.date || "")));
    renderInitiativeGrid();
  } catch (error) {
    document.getElementById("publicInitiativeGrid").innerHTML = `<div class="public-empty-state"><div class="empty-art"><svg class="i" aria-hidden="true"><use href="#i-leaf"/></svg></div><span class="coming-tag">تعذر الاتصال مؤقتًا</span><strong>الفرص غير متاحة للعرض الآن</strong><p>نعمل على تحديث قائمة المبادرات. حدّث الصفحة بعد قليل.</p><button class="empty-link" type="button" data-retry-initiatives>إعادة المحاولة ${ARROW_ICON}</button><div class="empty-decor decor-one"></div><div class="empty-decor decor-two"></div></div>`;
    document.getElementById("browseAllButton").hidden = true;
    console.warn("Initiatives could not be loaded:", error);
  }
}

document.getElementById("publicInitiativeGrid").addEventListener("click", (event) => {
  if (event.target.closest("[data-retry-initiatives]")) loadPublishedInitiatives();
});

document.getElementById("browseAllButton")?.addEventListener("click", (event) => {
  showAllInitiatives = !showAllInitiatives;
  renderInitiativeGrid();
  if (!showAllInitiatives) {
    event.currentTarget.closest(".public-section-heading")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
});

if (firebaseReady) {
  auth.onAuthStateChanged(async (user) => {
    if (!user) {
      if (currentUser) showSignedOutState();
      return;
    }
    if (currentUser?.uid === user.uid) return;
    try {
      const profile = await db.collection("volunteers").doc(user.uid).get();
      if (!profile.exists || !isVolunteerProfile(profile.data())) {
        if (currentUser) showSignedOutState();
        if (!nonVolunteerNoticeShown) {
          nonVolunteerNoticeShown = true;
          showToast(profile.exists
            ? "هذا الحساب إداري. استخدم بوابة الإدارة للوصول إلى لوحة التحكم."
            : "هذا الحساب غير مسجل كمتطوع. تواصل مع إدارة المنصة.");
        }
        return;
      }
      setSignedInHeader(user, profile.data());
      loadPublicTeamCards(user, profile.data());
    } catch (error) {
      showToast(firebaseError(error));
    }
  });
  loadPublishedInitiatives();
  loadPublicTeams();
} else {
  document.getElementById("firebaseSetupNotice").hidden = false;
}


// Impact numbers for visitors, kept up to date by the statistics panel in the admin portal.
(async function loadPublicImpact() {
  const strip = document.getElementById("impactStrip");
  if (!strip || !db) return;
  try {
    const snapshot = await db.collection("publicStats").doc("summary").get();
    if (!snapshot.exists) return;
    const stats = snapshot.data();
    const values = {
      hours: Math.round(Number(stats.hours) || 0),
      volunteers: Number(stats.volunteers) || 0,
      initiatives: Number(stats.initiatives) || 0,
      teams: Number(stats.teams) || 0
    };
    if (!values.hours && !values.volunteers && !values.initiatives) return;
    Object.entries(values).forEach(([key, value]) => {
      const target = strip.querySelector(`[data-impact="${key}"]`);
      if (!target) return;
      target.textContent = value.toLocaleString("en-US");
      // A zero reads as "nothing happened", so only real numbers are shown.
      target.parentElement.hidden = value <= 0;
    });
    strip.hidden = false;
  } catch (error) {
    console.warn("Impact numbers could not be loaded.", error);
  }
})();


// ---------- Honor board and initiatives gallery ----------
const HONOR_TITLES = [
  ["bestTeam", "أفضل فريق تطوعي", "i-users"],
  ["bestVolunteer", "أفضل متطوع", "i-heart"],
  ["bestInitiativeTeam", "أفضل فريق في تنفيذ المبادرات", "i-award"]
];
const SAFE_JPEG = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;

(async function loadHonors() {
  const section = document.getElementById("honors");
  if (!section || !db) return;
  try {
    const snapshot = await db.collection("publicHighlights").doc("current").get();
    if (!snapshot.exists) return;
    const highlights = snapshot.data();
    const entries = HONOR_TITLES.filter(([key]) => highlights[key]?.name);
    if (!entries.length) return;
    document.getElementById("honorsPeriodText").textContent = highlights.period ? `· ${highlights.period}` : "";
    const cards = document.getElementById("honorsCards");
    cards.replaceChildren(...entries.map(([key, title, icon]) => {
      const honor = highlights[key];
      const card = document.createElement("article");
      card.className = "honor-card";
      const badge = document.createElement("span");
      badge.className = "honor-badge";
      badge.textContent = title;
      const avatar = document.createElement("div");
      avatar.className = "honor-avatar";
      if (typeof honor.image === "string" && SAFE_JPEG.test(honor.image)) {
        avatar.style.backgroundImage = `url("${honor.image}")`;
        avatar.classList.add("has-image");
      } else {
        avatar.innerHTML = `<svg class="i"><use href="#${icon}"/></svg>`;
      }
      const name = document.createElement("h3");
      name.textContent = honor.name;
      // With a picture, the picture sits above the card (outside its border); without one, the icon stays inside.
      const hasPicture = avatar.classList.contains("has-image");
      if (hasPicture) card.append(badge, name);
      else card.append(avatar, badge, name);
      if (honor.reason) {
        const reason = document.createElement("p");
        reason.textContent = honor.reason;
        card.append(reason);
      }
      if (!hasPicture) return card;
      const slot = document.createElement("div");
      slot.className = "honor-slot";
      slot.append(avatar, card);
      return slot;
    }));
    section.hidden = false;
    document.getElementById("honorsNavLink").hidden = false;
  } catch (error) {
    console.warn("Honor board could not be loaded.", error);
  }
})();

const galleryState = { items: [], last: null, done: false, index: 0 };
async function loadGalleryPage() {
  if (!db || galleryState.done) return;
  const more = document.getElementById("galleryMore");
  let query = db.collection("galleryPhotos").orderBy("createdAt", "desc").limit(12);
  if (galleryState.last) query = query.startAfter(galleryState.last);
  try {
    if (more) more.disabled = true;
    const snapshot = await query.get();
    galleryState.last = snapshot.docs[snapshot.docs.length - 1] || galleryState.last;
    galleryState.done = snapshot.docs.length < 12;
    const fresh = snapshot.docs.map((doc) => doc.data()).filter((photo) => SAFE_JPEG.test(photo.image || ""));
    const grid = document.getElementById("galleryGrid");
    fresh.forEach((photo) => {
      const index = galleryState.items.length;
      galleryState.items.push(photo);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "gallery-item";
      const label = [photo.initiativeTitle, photo.caption].filter(Boolean).join(" · ");
      button.setAttribute("aria-label", label ? `عرض صورة: ${label}` : "عرض الصورة");
      const image = document.createElement("img");
      image.src = photo.image;
      image.alt = label || "صورة من مبادرات وحدة التطوع";
      image.loading = "lazy";
      button.append(image);
      if (label) {
        const caption = document.createElement("span");
        caption.className = "gallery-caption";
        caption.textContent = label;
        button.append(caption);
      }
      button.addEventListener("click", () => openGalleryPhoto(index));
      grid.append(button);
    });
    if (galleryState.items.length) {
      document.getElementById("gallery").hidden = false;
      document.getElementById("honorsNavLink").hidden = false;
    }
    if (more) more.hidden = galleryState.done;
  } catch (error) {
    console.warn("Gallery could not be loaded.", error);
  } finally {
    if (more) more.disabled = false;
  }
}

function openGalleryPhoto(index) {
  const dialog = document.getElementById("galleryLightbox");
  const total = galleryState.items.length;
  galleryState.index = (index + total) % total;
  const photo = galleryState.items[galleryState.index];
  const label = [photo.initiativeTitle, photo.caption, photo.teamName].filter(Boolean).join(" · ");
  const image = document.getElementById("galleryLightboxImage");
  image.src = photo.image;
  image.alt = label || "صورة من مبادرات وحدة التطوع";
  document.getElementById("galleryLightboxCaption").textContent = label;
  document.getElementById("galleryPrev").hidden = total < 2;
  document.getElementById("galleryNext").hidden = total < 2;
  if (!dialog.open) dialog.showModal();
}

document.getElementById("galleryMore")?.addEventListener("click", loadGalleryPage);
document.getElementById("galleryLightboxClose")?.addEventListener("click", () => document.getElementById("galleryLightbox").close());
document.getElementById("galleryPrev")?.addEventListener("click", () => openGalleryPhoto(galleryState.index - 1));
document.getElementById("galleryNext")?.addEventListener("click", () => openGalleryPhoto(galleryState.index + 1));
document.getElementById("galleryLightbox")?.addEventListener("click", (event) => {
  if (event.target === event.currentTarget) event.currentTarget.close();
});
document.getElementById("galleryLightbox")?.addEventListener("keydown", (event) => {
  // In right-to-left reading, the left arrow moves forward.
  if (event.key === "ArrowLeft") openGalleryPhoto(galleryState.index + 1);
  if (event.key === "ArrowRight") openGalleryPhoto(galleryState.index - 1);
});
loadGalleryPage();


// ---------- Contact form ----------
document.getElementById("contactForm")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const status = document.getElementById("contactStatus");
  const say = (text, kind) => {
    status.textContent = text;
    status.dataset.kind = kind || "";
  };
  const name = document.getElementById("contactName").value.trim();
  const email = document.getElementById("contactEmail").value.trim();
  const message = document.getElementById("contactMessage").value.trim();
  if (document.getElementById("contactWebsite").value) return; // filled only by bots
  if (name.length < 2) return say("اكتب اسمك.", "error");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return say("اكتب بريد إلكتروني صحيح عشان نقدر نرد عليك.", "error");
  if (message.length < 10) return say("رسالتك قصيرة. اكتب 10 أحرف على الأقل.", "error");
  if (!db) return say("الخدمة غير متاحة الحين. حاول بعدين.", "error");
  try {
    const last = Number(localStorage.getItem("nbd-contact-sent") || 0);
    if (Date.now() - last < 60000) return say("أرسلت رسالة قبل شوي. انتظر دقيقة وحاول مرة ثانية.", "error");
  } catch (error) {}
  const button = form.querySelector("button[type=submit]");
  button.disabled = true;
  say("جارٍ الإرسال…");
  try {
    await db.collection("contactMessages").add({
      name: name.slice(0, 80),
      email: email.slice(0, 120),
      message: message.slice(0, 1500),
      status: "new",
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    try { localStorage.setItem("nbd-contact-sent", String(Date.now())); } catch (error) {}
    form.reset();
    say("وصلتنا رسالتك، شكرًا لك! بنرد عليك على إيميلك قريب.", "success");
  } catch (error) {
    console.warn("Contact message failed.", error);
    say("ما قدرنا نرسل رسالتك. حاول مرة ثانية.", "error");
  } finally {
    button.disabled = false;
  }
});

// Prefill the contact form for signed-in volunteers.
document.getElementById("contactName")?.addEventListener("focus", () => {
  const nameField = document.getElementById("contactName");
  const emailField = document.getElementById("contactEmail");
  if (currentProfile?.displayName && !nameField.value) nameField.value = currentProfile.displayName;
  if (currentUser?.email && !emailField.value) emailField.value = currentUser.email;
}, { once: true });


// ---------- Interests and suggested opportunities ----------
const INTEREST_OPTIONS = [
  ["البيئة", ["بيئ", "تشجير", "نظاف", "زراع"]],
  ["الصحة", ["صح", "طب", "تبرع بالدم", "إسعاف", "وعي"]],
  ["التعليم", ["تعليم", "تعلي", "تدريب", "دورة", "مدرس"]],
  ["المجتمع", ["مجتمع", "أسر", "حي", "خيري", "رعاية"]],
  ["الإغاثة", ["إغاث", "سلال", "إفطار", "توزيع", "كسوة"]],
  ["الرياضة", ["رياض", "مارثون", "ماراثون", "مشي"]],
  ["الثقافة والفعاليات", ["ثقاف", "فعالي", "مهرجان", "معرض", "تنظيم"]],
  ["التقنية والإعلام", ["تقن", "إعلام", "تصميم", "تصوير", "محتوى"]]
];

function myInterests() {
  return Array.isArray(currentProfile?.interests) ? currentProfile.interests : [];
}

function isSuggested(initiative) {
  const interests = myInterests();
  if (!interests.length || !initiative) return false;
  const text = [initiative.category, initiative.title, initiative.description].filter(Boolean).join(" ");
  return INTEREST_OPTIONS.some(([name, words]) =>
    interests.includes(name) && (text.includes(name) || words.some((word) => text.includes(word))));
}

function renderInterestPicker() {
  const box = document.getElementById("volunteerInterests");
  if (!box) return;
  box.querySelectorAll("label").forEach((label) => label.remove());
  const chosen = myInterests();
  INTEREST_OPTIONS.forEach(([name]) => {
    const label = document.createElement("label");
    label.className = "interest-chip";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = name;
    input.checked = chosen.includes(name);
    label.append(input, document.createTextNode(name));
    box.append(label);
  });
}

function chosenInterests() {
  return [...document.querySelectorAll("#volunteerInterests input:checked")].map((input) => input.value).slice(0, 10);
}

// ---------- Achievement badges ----------
const BADGES = [
  { id: "first", icon: "🌱", name: "أول خطوة", hint: "أول مشاركة مقبولة", test: (s) => s.accepted >= 1 },
  { id: "team", icon: "🤝", name: "روح الفريق", hint: "انضم لفريق تطوعي", test: (s) => s.team },
  { id: "h10", icon: "⏱️", name: "10 ساعات", hint: "10 ساعات معتمدة", test: (s) => s.hours >= 10 },
  { id: "p5", icon: "🔥", name: "مثابر", hint: "5 مشاركات مقبولة", test: (s) => s.accepted >= 5 },
  { id: "h25", icon: "🏅", name: "25 ساعة", hint: "25 ساعة معتمدة", test: (s) => s.hours >= 25 },
  { id: "h50", icon: "🥇", name: "50 ساعة", hint: "50 ساعة معتمدة", test: (s) => s.hours >= 50 },
  { id: "h100", icon: "🏆", name: "صانع أثر", hint: "100 ساعة معتمدة", test: (s) => s.hours >= 100 }
];

function renderMyBadges() {
  const list = document.getElementById("myBadges");
  if (!list) return;
  const stats = {
    hours: Number(document.getElementById("mySummaryHours")?.textContent) || 0,
    certificates: Number(document.getElementById("mySummaryCertificates")?.textContent) || 0,
    accepted: Number(document.getElementById("mySummaryAccepted")?.textContent) || 0,
    team: Boolean(currentProfile?.teamId)
  };
  const earned = BADGES.filter((badge) => badge.test(stats));
  const next = BADGES.find((badge) => !badge.test(stats));
  const custom = myCustomBadgeItems(stats);
  const customEarned = custom.filter((item) => item.has);
  const makeItem = (has, icon, name, hint, isCustom) => {
    const item = document.createElement("li");
    item.className = `badge-item${has ? " is-earned" : ""}${isCustom && has ? " is-custom" : ""}`;
    item.title = has ? `حصلت عليه: ${hint}` : `لم تحصل عليه بعد: ${hint}`;
    item.innerHTML = '<span class="badge-icon"></span><strong></strong><small></small>';
    const slot = item.querySelector(".badge-icon");
    if (has && typeof icon === "string" && SAFE_JPEG.test(icon)) {
      const image = document.createElement("img");
      image.alt = "";
      image.src = icon;
      image.width = 36;
      image.height = 36;
      slot.append(image);
    } else {
      slot.textContent = has ? icon : "🔒";
    }
    item.querySelector("strong").textContent = name;
    item.querySelector("small").textContent = hint;
    return item;
  };
  list.replaceChildren(
    ...BADGES.map((badge) => makeItem(badge.test(stats), badge.icon, badge.name, badge.hint, false)),
    ...custom.map((item) => makeItem(item.has, item.icon, item.name, item.hint, true))
  );
  // Header: show only the latest earned badge (the last one in the list), on the left of the header.
  const latest = [...earned.map((badge) => ({ icon: badge.icon, name: badge.name, hint: badge.hint })), ...customEarned]
    .slice(-1)[0];
  const headerBadge = document.getElementById("headerBadge");
  if (headerBadge) {
    headerBadge.hidden = !latest;
    headerBadge.replaceChildren();
    if (latest) {
      headerBadge.title = `آخر وسام: ${latest.name} (${latest.hint})`;
      headerBadge.setAttribute("aria-label", `آخر وسام: ${latest.name}`);
      if (typeof latest.icon === "string" && SAFE_JPEG.test(latest.icon)) {
        const image = document.createElement("img");
        image.alt = "";
        image.src = latest.icon;
        headerBadge.append(image);
      } else {
        headerBadge.textContent = latest.icon;
      }
    }
  }
  const hint = document.getElementById("myBadgesHint");
  if (hint) {
    const total = BADGES.length + custom.length;
    const count = earned.length + customEarned.length;
    hint.textContent = next
      ? `عندك ${count} من ${total} أوسمة. الوسام الجاي: ${next.name} (${next.hint}).`
      : count === total ? "ما شاء الله! حصلت على كل الأوسمة." : `عندك ${count} من ${total} أوسمة.`;
  }
}

// Manual badges from the admin panel. Each one is either given by hand (manual),
// or opens by itself at a number of approved hours or certificates.
let myCustomBadgeDefs = [];
let myManualAwards = new Set();

function badgeRuleHint(rule) {
  if (rule.type === "hours") return `${rule.value} ساعة معتمدة`;
  if (rule.type === "certificates") return `${rule.value} شهادة معتمدة`;
  return "وسام خاص من فريق الإدارة";
}

function myCustomBadgeItems(stats) {
  return myCustomBadgeDefs.map((def) => {
    const rule = def.rule && typeof def.rule === "object" ? def.rule : { type: "manual", value: 0 };
    const manual = myManualAwards.has(def.id);
    let auto = false;
    if (rule.type === "hours") auto = stats.hours >= rule.value;
    if (rule.type === "certificates") auto = stats.certificates >= rule.value;
    return {
      id: def.id,
      icon: typeof def.icon === "string" && def.icon ? def.icon : "🎖️",
      name: String(def.name || "وسام"),
      hint: rule.type === "manual" ? (def.description || badgeRuleHint(rule)) : badgeRuleHint(rule),
      has: manual || auto,
      // A badge that is given by hand only shows once it is given.
      visible: rule.type !== "manual" || manual
    };
  }).filter((item) => item.visible);
}

async function loadMyCustomBadges(user) {
  if (!db || !user) return;
  try {
    const [awards, badges] = await Promise.all([
      db.collection("badgeAwards").where("volunteerUid", "==", user.uid).get(),
      db.collection("customBadges").get()
    ]);
    myManualAwards = new Set(awards.docs.map((item) => item.data().badgeId));
    myCustomBadgeDefs = badges.docs.map((item) => ({ ...item.data(), id: item.id }))
      .filter((badge) => typeof badge.name === "string" && badge.name);
  } catch (error) {
    console.warn("Manual badges could not be loaded.", error);
    myCustomBadgeDefs = [];
    myManualAwards = new Set();
  }
  renderMyBadges();
}

// ---------- Rating an opportunity after taking part ----------
const myFeedback = new Map();

async function loadMyFeedback() {
  if (!db || !currentUser) return;
  try {
    const snapshot = await db.collection("initiativeFeedback").where("volunteerUid", "==", currentUser.uid).get();
    myFeedback.clear();
    snapshot.docs.forEach((item) => myFeedback.set(item.id, item.data()));
  } catch (error) {
    console.warn("Feedback could not be loaded.", error);
  }
}

function participationEnded(initiativeId) {
  const initiative = findInitiative(initiativeId);
  if (!initiative) return false;
  if (initiative.status && initiative.status !== "open") return true;
  const start = initiativeStart(initiative);
  return Boolean(start && start < new Date());
}

function openFeedbackDialog(request, title) {
  let dialog = document.getElementById("feedbackDialog");
  if (!dialog) {
    dialog = document.createElement("dialog");
    dialog.id = "feedbackDialog";
    dialog.className = "feedback-dialog";
    dialog.innerHTML = `
      <form method="dialog" class="feedback-form">
        <h3>قيّم الفرصة</h3>
        <p class="feedback-title"></p>
        <div class="feedback-stars" role="radiogroup" aria-label="التقييم"></div>
        <label class="field-label" for="feedbackComment">ملاحظاتك (اختياري)</label>
        <textarea class="dialog-input" id="feedbackComment" rows="3" maxlength="400" placeholder="وش عجبك؟ وش ممكن يتحسن؟"></textarea>
        <p class="feedback-status" role="status"></p>
        <div class="feedback-actions">
          <button type="button" class="button button-primary" data-feedback-send>إرسال التقييم</button>
          <button type="button" class="button" data-feedback-close>إلغاء</button>
        </div>
      </form>`;
    (document.querySelector(".site") || document.body).append(dialog);
    const stars = dialog.querySelector(".feedback-stars");
    for (let value = 1; value <= 5; value += 1) {
      const star = document.createElement("button");
      star.type = "button";
      star.className = "feedback-star";
      star.dataset.value = String(value);
      star.setAttribute("role", "radio");
      star.setAttribute("aria-label", `${value} من 5`);
      star.textContent = "★";
      star.addEventListener("click", () => {
        dialog.dataset.rating = String(value);
        stars.querySelectorAll(".feedback-star").forEach((item) => {
          const on = Number(item.dataset.value) <= value;
          item.classList.toggle("is-on", on);
          item.setAttribute("aria-checked", String(Number(item.dataset.value) === value));
        });
      });
      stars.append(star);
    }
    dialog.querySelector("[data-feedback-close]").addEventListener("click", () => dialog.close());
  }
  dialog.dataset.rating = "";
  dialog.querySelectorAll(".feedback-star").forEach((item) => item.classList.remove("is-on"));
  dialog.querySelector(".feedback-title").textContent = title || "فرصة تطوعية";
  dialog.querySelector("#feedbackComment").value = "";
  const status = dialog.querySelector(".feedback-status");
  status.textContent = "";
  const send = dialog.querySelector("[data-feedback-send]");
  send.onclick = async () => {
    const rating = Number(dialog.dataset.rating);
    if (!rating) {
      status.textContent = "اختر عدد النجوم أول.";
      return;
    }
    send.disabled = true;
    try {
      const comment = dialog.querySelector("#feedbackComment").value.trim().slice(0, 400);
      const payload = {
        initiativeId: request.initiativeId,
        initiativeName: String(title || "").slice(0, 200),
        volunteerUid: currentUser.uid,
        volunteerName: String(currentProfile?.displayName || "").slice(0, 100),
        rating,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      };
      if (comment) payload.comment = comment;
      await db.collection("initiativeFeedback").doc(request.id).set(payload);
      myFeedback.set(request.id, payload);
      dialog.close();
      showToast("شكرًا! وصلنا تقييمك ويساعدنا نحسّن الفرص الجاية.");
      renderMyParticipation();
    } catch (error) {
      status.textContent = firebaseError(error);
    } finally {
      send.disabled = false;
    }
  };
  dialog.showModal();
}


// ---------- QR attendance ----------
// The organisers' QR opens https://…/#checkin-<initiativeId>-<code>.
const CHECKIN_KEY = "nbd-pending-checkin";

(function captureCheckinLink() {
  const match = /^#checkin-([A-Za-z0-9]+)-([a-z0-9]{8,40})$/.exec(window.location.hash || "");
  if (!match) return;
  try { sessionStorage.setItem(CHECKIN_KEY, JSON.stringify({ initiativeId: match[1], code: match[2] })); } catch (error) {}
  history.replaceState(null, "", window.location.pathname + window.location.search);
  setTimeout(() => {
    if (!currentUser) {
      showToast("سجّل دخولك عشان نسجّل حضورك في المبادرة.");
      if (typeof openAuth === "function") openAuth("login");
    }
  }, 1200);
})();

let checkinBusy = false;
async function processPendingCheckin() {
  if (checkinBusy || !db || !currentUser) return;
  let pending;
  try { pending = JSON.parse(sessionStorage.getItem(CHECKIN_KEY) || "null"); } catch (error) { pending = null; }
  if (!pending) return;
  checkinBusy = true;
  try {
    sessionStorage.removeItem(CHECKIN_KEY);
    const request = myParticipationRequests.find((item) =>
      item.initiativeId === pending.initiativeId && item.status === "accepted");
    const title = await resolveInitiativeTitle(pending.initiativeId);
    if (!request) {
      showToast(`ما لقينا مشاركة مقبولة لك في "${title}". تأكد إن طلبك انقبل، أو كلّم قائد الفريق.`);
      return;
    }
    const ref = db.collection("attendance").doc(request.id);
    try {
      const existing = await ref.get();
      if (existing.exists) {
        showToast(`تم تسجيل حضورك في "${title}" من قبل ✓`);
        return;
      }
    } catch (error) {}
    await ref.set({
      initiativeId: pending.initiativeId,
      teamId: findInitiative(pending.initiativeId)?.teamId || "",
      volunteerUid: currentUser.uid,
      volunteerName: String(currentProfile?.displayName || "").slice(0, 100),
      code: pending.code,
      checkedInAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    showToast(`تم تسجيل حضورك في "${title}". أهلًا فيك! 🌿`);
  } catch (error) {
    console.warn("Check-in failed.", error);
    showToast("تعذر تسجيل الحضور. الرمز قديم أو غير صحيح، اطلب من المنظم رمز جديد.");
  } finally {
    checkinBusy = false;
  }
}


// ---------- Designed certificates sent to the volunteer ----------
async function loadMyAwards(user) {
  const card = document.getElementById("myAwardsCard");
  const list = document.getElementById("myAwards");
  if (!card || !list || !db || !window.NabdCertDesign) return;
  let docs = [];
  try {
    const snapshot = await db.collection("designedCertificates")
      .where("volunteerUid", "==", user.uid)
      .where("status", "==", "sent")
      .get();
    docs = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))
      .sort((a, b) => (b.reviewedAt?.toMillis?.() || 0) - (a.reviewedAt?.toMillis?.() || 0));
  } catch (error) {
    console.warn("Awards could not be loaded.", error);
    return;
  }
  card.hidden = docs.length === 0;
  if (!docs.length) return;
  const templates = new Map();
  await Promise.all([...new Set(docs.map((item) => item.templateId))].map(async (id) => {
    try {
      const template = await db.collection("certificateTemplates").doc(id).get();
      if (template.exists) templates.set(id, template.data());
    } catch (error) {}
  }));
  list.replaceChildren(...docs.map((award) => {
    const template = templates.get(award.templateId);
    const item = document.createElement("article");
    item.className = "award-item";
    const canvas = document.createElement("canvas");
    canvas.className = "award-preview";
    canvas.setAttribute("aria-label", `شهادة ${award.volunteerName}`);
    const body = document.createElement("div");
    body.className = "award-body";
    const title = document.createElement("strong");
    title.textContent = award.reason || "شهادة تكريم";
    const date = document.createElement("small");
    date.textContent = award.reviewedAt?.toDate ? formatDateValue(award.reviewedAt) : "";
    const actions = document.createElement("div");
    actions.className = "award-actions";
    const download = document.createElement("button");
    download.type = "button";
    download.className = "button button-primary";
    download.textContent = "تنزيل الشهادة";
    const print = document.createElement("button");
    print.type = "button";
    print.className = "button";
    print.textContent = "طباعة / PDF";
    actions.append(download, print);
    body.append(title, date, actions);
    item.append(canvas, body);
    if (template) {
      window.NabdCertDesign.render(canvas, template.image, award, award.volunteerName).catch(() => {});
      download.addEventListener("click", () => window.NabdCertDesign.download(template.image, award, award.volunteerName)
        .catch((error) => showToast(error.message)));
      print.addEventListener("click", () => window.NabdCertDesign.print(template.image, award, award.volunteerName)
        .catch((error) => showToast(error.message)));
    } else {
      download.disabled = true;
      print.disabled = true;
      date.textContent = "تصميم الشهادة لم يعد متاحًا. تواصل مع الإدارة.";
    }
    return item;
  }));
}

// ---------- Partners of success (under the call-to-action) ----------
function renderPartners(items) {
  const section = document.getElementById("partners");
  const grid = document.getElementById("partnersGrid");
  if (!section || !grid) return;
  const safe = items.filter((item) => item && typeof item.name === "string" && item.name
    && item.visible !== false && typeof item.logo === "string" && SAFE_JPEG.test(item.logo));
  grid.replaceChildren(...safe.map((partner) => {
    const item = document.createElement("li");
    item.className = "partner-card";
    const hasLink = typeof partner.link === "string" && /^https:\/\/[^\s"<>]+$/.test(partner.link);
    const card = document.createElement(hasLink ? "a" : "div");
    if (hasLink) {
      card.href = partner.link;
      card.target = "_blank";
      card.rel = "noopener noreferrer";
    }
    const logo = document.createElement("img");
    logo.src = partner.logo;
    logo.alt = partner.name;
    logo.loading = "lazy";
    logo.decoding = "async";
    const name = document.createElement("span");
    name.textContent = partner.name;
    card.append(logo, name);
    if (hasLink) {
      // Small arrow in the corner shows the partner's site opens from this card.
      const arrow = document.createElement("span");
      arrow.className = "partner-arrow";
      arrow.setAttribute("aria-hidden", "true");
      arrow.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17L17 7M9 7h8v8"/></svg>';
      card.append(arrow);
    }
    item.append(card);
    return item;
  }));
  section.hidden = safe.length === 0;
}

// Show the last known partners at once, then refresh them from the database.
const PARTNERS_CACHE_KEY = "nabd-partners-cache-v1";
(async function loadPartners() {
  if (!document.getElementById("partners") || !db) return;
  try {
    const cached = JSON.parse(localStorage.getItem(PARTNERS_CACHE_KEY) || "null");
    if (Array.isArray(cached)) renderPartners(cached);
  } catch (error) {
    localStorage.removeItem(PARTNERS_CACHE_KEY);
  }
  try {
    const snapshot = await db.collection("partners").orderBy("createdAt", "desc").get();
    const items = snapshot.docs.map((item) => item.data());
    renderPartners(items);
    try {
      const payload = JSON.stringify(items.filter((item) => item && item.visible !== false));
      // Keep the cache small: skip it when the logos are too large to store comfortably.
      if (payload.length <= 300000) localStorage.setItem(PARTNERS_CACHE_KEY, payload);
    } catch (error) {
      // Storage is full or blocked: the page still works without the cache.
    }
  } catch (error) {
    console.warn("Partners could not be loaded.", error);
  }
})();

// ---------- Team cards: volunteers see every team and can request to join one ----------
async function loadPublicTeamCards(user, profile) {
  const section = document.getElementById("publicTeams");
  const grid = document.getElementById("publicTeamGrid");
  const note = document.getElementById("publicTeamsNote");
  if (!section || !grid || !db) return;
  section.hidden = false;
  if (profile.role !== "volunteer") {
    grid.replaceChildren();
    note.hidden = false;
    note.textContent = "الفرق تظهر لحسابات المتطوعين.";
    return;
  }
  try {
    const [teamsSnap, pendingSnap] = await Promise.all([
      db.collection("teams").orderBy("name").get(),
      db.collection("teamJoinRequests").where("volunteerUid", "==", user.uid).get()
    ]);
    const pending = pendingSnap.docs.find((item) => item.data().status === "pending");
    const teams = teamsSnap.docs.filter((item) => typeof item.data().name === "string" && item.data().name.trim());
    note.hidden = teams.length > 0;
    note.textContent = "لا توجد فرق متاحة حاليًا.";
    grid.replaceChildren(...teams.map((item) => {
      const team = item.data();
      const card = document.createElement("li");
      card.className = "public-team-card";
      if (typeof team.image === "string" && SAFE_JPEG.test(team.image)) {
        const picture = document.createElement("img");
        picture.className = "team-image";
        picture.src = team.image;
        picture.alt = "";
        picture.loading = "lazy";
        card.append(picture);
      }
      const title = document.createElement("h3");
      title.textContent = team.name.trim();
      const text = document.createElement("p");
      text.textContent = team.description || "فريق تطوعي يعمل على مبادرات متنوعة.";
      const action = document.createElement("div");
      action.className = "public-team-action";
      if (profile.teamId === item.id) {
        action.textContent = "أنت عضو في هذا الفريق";
      } else if (profile.teamId) {
        action.textContent = "أنت عضو في فريق آخر";
      } else if (pending && pending.data().teamId === item.id) {
        action.textContent = "طلبك قيد المراجعة";
      } else if (pending) {
        action.textContent = "لديك طلب قيد المراجعة لفريق آخر";
      } else {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "primary-button";
        button.textContent = "سجّل في الفريق";
        button.addEventListener("click", () => requestTeamJoinFromCard(user, profile, item.id, team.name.trim(), button));
        action.append(button);
      }
      card.append(title, text, action);
      return card;
    }));
  } catch (error) {
    note.hidden = false;
    note.textContent = firebaseError(error);
  }
}

async function requestTeamJoinFromCard(user, profile, teamId, teamName, button) {
  button.disabled = true;
  try {
    await db.collection("teamJoinRequests").add({
      teamId,
      teamName,
      volunteerUid: user.uid,
      volunteerName: profile.displayName,
      status: "pending",
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    showToast(`تم إرسال طلب الانضمام إلى فريق «${teamName}».`);
    await loadPublicTeamCards(user, profile);
  } catch (error) {
    button.disabled = false;
    showToast(firebaseError(error));
  }
}

// ---------- Volunteer sign-up: name, phone and email go to the management inbox ----------
document.getElementById("volunteerSignupForm")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const status = document.getElementById("volunteerSignupStatus");
  const say = (text, kind) => {
    status.textContent = text;
    status.dataset.kind = kind || "";
  };
  const name = form.querySelector("[name=name]").value.trim();
  const phone = form.querySelector("[name=phone]").value.trim();
  const email = form.querySelector("[name=email]").value.trim();
  if (name.length < 2) return say("اكتب اسمك.", "error");
  if (!/^(\+?966|0)?5\d{8}$/.test(phone.replace(/\s|-/g, ""))) return say("اكتب رقم جوال صحيح، مثل 05xxxxxxxx.", "error");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return say("اكتب بريد إلكتروني صحيح.", "error");
  if (!db) return say("الخدمة غير متاحة الحين. حاول بعدين.", "error");
  try {
    const last = Number(localStorage.getItem("nbd-contact-sent") || 0);
    if (Date.now() - last < 60000) return say("أرسلت طلبك قبل شوي. انتظر دقيقة وحاول مرة ثانية.", "error");
  } catch (error) {}
  const button = form.querySelector("button[type=submit]");
  button.disabled = true;
  say("جارٍ الإرسال…");
  try {
    await db.collection("contactMessages").add({
      name: name.slice(0, 80),
      email: email.slice(0, 120),
      message: `طلب تسجيل كمتطوع\nرقم الجوال: ${phone.slice(0, 20)}`,
      status: "new",
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    try { localStorage.setItem("nbd-contact-sent", String(Date.now())); } catch (error) {}
    form.reset();
    say("وصل طلبك للإدارة، شكرًا لك! بنتواصل معك قريب.", "success");
  } catch (error) {
    console.warn("Volunteer sign-up failed.", error);
    say("ما قدرنا نرسل طلبك. حاول مرة ثانية.", "error");
  } finally {
    button.disabled = false;
  }
});

// Sign-up dialog: opens from the button, closes with the × or Escape
(function () {
  const dialog = document.getElementById("signupDialog");
  const open = document.getElementById("openSignupDialog");
  const close = document.getElementById("closeSignupDialog");
  if (!dialog || !open) return;
  open.addEventListener("click", () => {
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    dialog.querySelector("input[name=name]")?.focus();
  });
  close?.addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
})();

// ---------- Home page content (edited by the founder in the admin panel) ----------
const HOME_ICONS = ["i-sprout", "i-users", "i-clipboard", "i-award", "i-heart", "i-plus", "i-shield", "i-leaf", "i-check", "i-bell"];

// Applies the founder's content to this page. Calling it again with new content (preview) restores what was changed before.
let homeOriginalOrder = null;
function applyHomeContent(content) {
  const iconFor = (name) => (HOME_ICONS.includes(name) ? name : HOME_ICONS[0]);
  const visible = (item) => item && !item.hidden && typeof item.title === "string" && item.title.trim() !== "";
  const hiddenSections = content.hidden || {};

  // Section order (set in the founder's editor). Sections not listed keep their place at the end.
  const main = document.getElementById("home");
  const sectionNodes = [...document.querySelectorAll("[data-cms-section]")];
  if (main && sectionNodes.length) {
    if (!homeOriginalOrder) homeOriginalOrder = sectionNodes.slice();
    if (Array.isArray(content.order)) {
      content.order
        .map((key) => sectionNodes.find((node) => node.dataset.cmsSection === key))
        .filter(Boolean)
        .forEach((node) => main.append(node));
    } else if (sectionNodes.some((node, index) => node !== homeOriginalOrder[index])) {
      homeOriginalOrder.forEach((node) => main.append(node));
    }
  }

  document.querySelectorAll("[data-cms-section]").forEach((element) => {
    if (element.dataset.cmsOrig === undefined) element.dataset.cmsOrig = element.hidden ? "1" : "0";
    if (hiddenSections[element.dataset.cmsSection] === true) {
      element.dataset.cmsHidden = "1";
      element.hidden = true;
    } else if (element.dataset.cmsHidden === "1") {
      element.dataset.cmsHidden = "";
      element.hidden = element.dataset.cmsOrig === "1";
    }
  });

  const texts = content.texts || {};
  document.querySelectorAll("[data-cms]").forEach((element) => {
    if (element.dataset.cmsOrig === undefined) element.dataset.cmsOrig = element.innerHTML;
    const value = texts[element.dataset.cms];
    element.innerHTML = typeof value === "string" && value.trim() ? "" : element.dataset.cmsOrig;
    if (typeof value === "string" && value.trim()) element.textContent = value.trim();
  });

  const lists = [
    [".feature-strip", "features", (items) => items.map((item, index) => {
      const feature = document.createElement("div");
      feature.className = "feature";
      const heading = document.createElement("div");
      heading.className = "feature-heading";
      heading.innerHTML = `<svg class="i"><use href="#${iconFor(item.icon)}"/></svg><span class="feature-number">${String(index + 1).padStart(2, "0")}</span>`;
      const title = document.createElement("h3");
      title.textContent = item.title;
      const text = document.createElement("p");
      text.textContent = item.text || "";
      feature.append(heading, title, text);
      return feature;
    })],
    [".steps-grid", "steps", (items) => items.map((item, index) => {
      const step = document.createElement("article");
      step.className = "step";
      const top = document.createElement("div");
      top.className = "step-top";
      top.innerHTML = `<span class="step-icon"><svg class="i"><use href="#${iconFor(item.icon)}"/></svg></span><span class="step-number">${String(index + 1).padStart(2, "0")}</span>`;
      const title = document.createElement("h3");
      title.textContent = item.title;
      const text = document.createElement("p");
      text.textContent = item.text || "";
      const footer = document.createElement("span");
      footer.className = "step-footer";
      footer.textContent = item.footer || "";
      footer.insertAdjacentHTML("beforeend", '<svg class="i"><use href="#i-arrow-left"/></svg>');
      step.append(top, title, text, footer);
      return step;
    })],
    [".faq-list", "faqs", (items) => items.map((item, index) => {
      const details = document.createElement("details");
      details.className = "faq-item";
      if (index === 0) details.open = true;
      const summary = document.createElement("summary");
      summary.textContent = item.question;
      const answer = document.createElement("p");
      answer.textContent = item.answer || "";
      details.append(summary, answer);
      return details;
    })]
  ];
  lists.forEach(([selector, key, build]) => {
    const container = document.querySelector(selector);
    if (!container) return;
    if (container.dataset.cmsOrig === undefined) container.dataset.cmsOrig = container.innerHTML;
    if (Array.isArray(content[key])) {
      container.dataset.cmsChanged = "1";
      container.replaceChildren(...build(content[key].filter(key === "faqs"
        ? (item) => item && !item.hidden && typeof item.question === "string" && item.question.trim()
        : visible)));
    } else if (container.dataset.cmsChanged === "1") {
      container.dataset.cmsChanged = "";
      container.innerHTML = container.dataset.cmsOrig;
    }
  });
}

(async function loadHomeContent() {
  const preview = new URLSearchParams(location.search).get("preview") === "1";
  if (preview) {
    // Founder's live preview inside the admin panel: content arrives by message, nothing is read from the database here.
    window.addEventListener("message", (event) => {
      if (event.data && event.data.type === "nabd-home-preview") applyHomeContent(event.data.content || {});
    });
    document.body.classList.add("is-home-preview");
    return;
  }
  if (!db) return;
  try {
    const snapshot = await db.collection("siteContent").doc("home").get();
    if (snapshot.exists) applyHomeContent(snapshot.data() || {});
  } catch (error) {
    console.warn("Home page content could not be loaded.", error);
  }
})();
