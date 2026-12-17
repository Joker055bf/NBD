// Team pictures: the founder and staff add one picture per team. It shows on the team card on the public site.
(function () {
  const TEAM_IMAGE_ROLES = ["admin", "staff"];
  const IMAGE_LIMIT = 200000;
  let loadedFor = "";

  const role = () => (typeof currentRole === "string" ? currentRole : "");
  const toast = (message) => (typeof showToast === "function" ? showToast(message) : alert(message));
  const failure = (error) => (typeof errorMessage === "function" ? errorMessage(error) : String(error?.message || error));

  // Square-ish cover crop at 480x270, saved as JPEG so it stays small in the database.
  function shrinkTeamImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const image = new Image();
      image.onload = () => {
        const width = 480;
        const height = 270;
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d");
        const scale = Math.max(width / image.width, height / image.height);
        const drawWidth = image.width * scale;
        const drawHeight = image.height * scale;
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, width, height);
        context.drawImage(image, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
        URL.revokeObjectURL(url);
        let quality = 0.82;
        let data = canvas.toDataURL("image/jpeg", quality);
        while (data.length > IMAGE_LIMIT && quality > 0.4) {
          quality -= 0.1;
          data = canvas.toDataURL("image/jpeg", quality);
        }
        if (data.length > IMAGE_LIMIT) reject(new Error("الصورة كبيرة. اختر صورة أبسط."));
        else resolve(data);
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("تعذر قراءة الصورة. جرّب صورة أخرى."));
      };
      image.src = url;
    });
  }

  function panel() {
    let element = document.getElementById("teamImagesPanel");
    if (element) return element;
    element = document.createElement("article");
    element.className = "admin-panel team-images-panel";
    element.id = "teamImagesPanel";
    element.hidden = true;
    element.innerHTML = `
      <div class="admin-panel-heading"><div><h2>صور الفرق</h2><p>الصورة تظهر على بطاقة الفريق في الموقع العام. صورة واحدة لكل فريق.</p></div></div>
      <div class="team-image-list" data-team-image-list></div>
      <p class="admin-empty" data-team-image-empty hidden>ما فيه فرق بعد.</p>`;
    const anchor = document.getElementById("partnersPanel") || document.getElementById("hoursStatsPanel") || document.getElementById("accountTypeCard");
    anchor?.after(element);
    return element;
  }

  function renderTeams(teams) {
    const element = panel();
    const list = element.querySelector("[data-team-image-list]");
    list.replaceChildren();
    element.querySelector("[data-team-image-empty]").hidden = teams.length > 0;
    teams.forEach((team) => {
      const row = document.createElement("div");
      row.className = "team-image-row";
      const preview = document.createElement("div");
      preview.className = "team-image-preview";
      if (team.image) {
        const image = document.createElement("img");
        image.src = team.image;
        image.alt = "";
        preview.append(image);
      } else {
        preview.textContent = "بدون صورة";
      }
      const name = document.createElement("strong");
      name.textContent = team.name;
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "image/*";
      input.setAttribute("aria-label", `صورة فريق ${team.name}`);
      input.addEventListener("change", async () => {
        const file = input.files?.[0];
        if (!file) return;
        input.disabled = true;
        try {
          const image = await shrinkTeamImage(file);
          await db.collection("teams").doc(team.id).update({ image });
          toast("تم حفظ صورة الفريق.");
          await load(true);
        } catch (error) {
          toast(failure(error));
          input.disabled = false;
        }
      });
      row.append(preview, name, input);
      if (team.image) {
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "secondary-button";
        remove.textContent = "إزالة الصورة";
        remove.addEventListener("click", async () => {
          if (!window.confirm(`إزالة صورة فريق ${team.name}؟`)) return;
          try {
            await db.collection("teams").doc(team.id).update({ image: firebase.firestore.FieldValue.delete() });
            toast("تمت إزالة الصورة.");
            await load(true);
          } catch (error) {
            toast(failure(error));
          }
        });
        row.append(remove);
      }
      list.append(row);
    });
  }

  async function load(force = false) {
    const element = panel();
    const dashboard = document.getElementById("adminDashboard");
    const allowed = dashboard && !dashboard.hidden && TEAM_IMAGE_ROLES.includes(role())
      && typeof signedInAdmin !== "undefined" && signedInAdmin && typeof db !== "undefined" && db;
    if (element.hidden !== !allowed) element.hidden = !allowed;
    if (!allowed) {
      loadedFor = "";
      return;
    }
    const key = `${signedInAdmin.uid}:${role()}`;
    if (!force && loadedFor === key) return;
    loadedFor = key;
    try {
      const snapshot = await db.collection("teams").orderBy("name").get();
      renderTeams(snapshot.docs.map((item) => ({ id: item.id, name: item.data().name || "فريق", image: item.data().image || "" })));
    } catch (error) {
      console.warn("Team pictures could not be loaded.", error);
      loadedFor = "";
    }
  }

  function init() {
    const dashboard = document.getElementById("adminDashboard");
    if (!dashboard) return;
    const refresh = () => setTimeout(() => load(), 300);
    new MutationObserver(refresh).observe(dashboard, { attributes: true, attributeFilter: ["hidden"] });
    refresh();
  }

  window.NabdTeamImages = { reload: () => load(true), shrink: shrinkTeamImage };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
