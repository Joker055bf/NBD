const recoveryParams = new URLSearchParams(window.location.search);
const recoveryMode = recoveryParams.get("mode");
const recoveryTitle = document.getElementById("recoveryPageTitle");
const recoveryDescription = document.getElementById("recoveryPageDescription");
const recoveryBackLink = document.getElementById("recoveryBackLink");
const recoveryForm = document.getElementById("passwordRecoveryForm");
const usernameGuidance = document.getElementById("usernameRecoveryGuidance");
const recoveryFeedback = document.getElementById("recoveryFeedback");
if (recoveryParams.get("flow") === "admin") {
  recoveryBackLink.href = "admin.html";
}

if (recoveryMode === "username") {
  document.title = "استعادة اسم المستخدم | منصة وحدة التطوع";
  recoveryTitle.textContent = "نسيت اسم المستخدم؟";
  recoveryDescription.textContent = "لاستعادة اسم المستخدم، تواصل مع إدارة المنصة للتحقق من بيانات الحساب.";
  usernameGuidance.hidden = false;
} else {
  document.title = "استعادة كلمة المرور | منصة وحدة التطوع";
  recoveryTitle.textContent = "استعادة كلمة المرور";
  recoveryDescription.textContent = "اكتب بريدك الإلكتروني المسجل، ونرسل لك رابطًا لتعيين كلمة مرور جديدة.";
  recoveryForm.hidden = false;
}


function showRecoveryFeedback(message, isError = false) {
  recoveryFeedback.textContent = message;
  recoveryFeedback.classList.toggle("is-error", isError);
  recoveryFeedback.hidden = false;
}

async function sendResetToEmail(email) {
  const auth = firebase.auth();
  auth.languageCode = "ar";
  const signInPage = new URL(recoveryParams.get("flow") === "admin" ? "admin.html" : "index.html", window.location.href).href;
  try {
    await auth.sendPasswordResetEmail(email, { url: signInPage });
  } catch (error) {
    // If this site isn't an authorized domain, send the plain link without the return address.
    if (error.code === "auth/unauthorized-continue-uri" || error.code === "auth/invalid-continue-uri") {
      await auth.sendPasswordResetEmail(email);
    } else {
      throw error;
    }
  }
}

recoveryForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const firebaseReady = typeof firebase !== "undefined"
    && firebase.apps.length > 0
    && window.firebaseConfig
    && Object.values(window.firebaseConfig).every((value) => typeof value === "string" && value.trim());
  if (!firebaseReady) {
    showRecoveryFeedback("إعدادات Firebase غير مكتملة. تعذر إرسال رابط الاستعادة.", true);
    return;
  }

  const input = document.getElementById("recoveryUsername");
  const email = input.value.trim().toLowerCase();
  const button = recoveryForm.querySelector("button[type=submit]");
  const idleLabel = button.textContent;
  const sentMessage = "إذا كان البريد مسجلًا في المنصة، فسيصلك رابط إعادة تعيين كلمة المرور خلال دقائق. تحقق من البريد غير الهام (Spam) أيضًا.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showRecoveryFeedback("اكتب البريد الإلكتروني بشكل صحيح، مثل name@example.com.", true);
    input.focus();
    return;
  }
  button.disabled = true;
  button.textContent = "جارٍ إرسال الرابط...";
  recoveryFeedback.hidden = true;
  try {
    await sendResetToEmail(email);
    showRecoveryFeedback(sentMessage);
    recoveryForm.reset();
  } catch (error) {
    if (error.code === "auth/user-not-found" || error.code === "auth/invalid-email") {
      // Same answer whether or not the account exists, so emails can't be probed.
      showRecoveryFeedback(sentMessage);
      recoveryForm.reset();
    } else if (error.code === "auth/too-many-requests") {
      showRecoveryFeedback("طلبات كثيرة خلال وقت قصير. انتظر قليلًا ثم حاول مرة أخرى.", true);
    } else if (error.code === "auth/network-request-failed") {
      showRecoveryFeedback("تعذر الاتصال. تحقق من الإنترنت ثم حاول مرة أخرى.", true);
    } else {
      showRecoveryFeedback("تعذر إرسال رابط الاستعادة الآن. حاول مرة أخرى لاحقًا.", true);
    }
  } finally {
    button.disabled = false;
    button.textContent = idleLabel;
  }
});
