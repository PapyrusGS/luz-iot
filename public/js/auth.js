// Manejador de Autenticación
document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("loginForm");
  const alertBox = document.getElementById("alertBox");
  const btnLogin = document.getElementById("btnLogin");

  // No guardar ni reutilizar sesiones al entrar al login
  Session.clear();

  function showAlert(msg, isError = true) {
    alertBox.textContent = msg;
    alertBox.className = `mb-4 p-3 rounded-lg text-sm flex items-center gap-2 ${
      isError 
        ? "bg-red-50 border border-red-200 text-red-700" 
        : "bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold"
    }`;
    alertBox.classList.remove("hidden");
  }

  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get("expired") === "1") {
    showAlert("Tu sesión se cerró automáticamente tras 5 minutos de inactividad.");
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    alertBox.classList.add("hidden");

    const username = document.getElementById("username").value.trim();
    const password = document.getElementById("password").value;

    if (!username || !password) {
      showAlert("Por favor ingrese usuario y contraseña");
      return;
    }

    btnLogin.disabled = true;
    btnLogin.innerHTML = `
      <svg class="animate-spin -ml-1 mr-2 h-4 w-4 text-black" fill="none" viewBox="0 0 24 24">
        <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
        <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path>
      </svg>
      Verificando credenciales...
    `;

    try {
      if (!supabaseClient) {
        throw new Error("Cliente de base de datos no configurado.");
      }

      // Buscar por username primero, luego por CI si no encuentra
      let userData = null;

      const { data: byUsername, error: err1 } = await supabaseClient
        .from("usuarios")
        .select("id, rol_codigo, ci, nombres, apellidos, username, password_hash, estado")
        .eq("username", username)
        .maybeSingle();

      if (err1) {
        // Mostrar error real de Supabase para diagnóstico
        throw new Error(`Error de base de datos: ${err1.message} (código: ${err1.code})`);
      }

      if (byUsername) {
        userData = byUsername;
      } else {
        // Intentar por CI
        const { data: byCI, error: err2 } = await supabaseClient
          .from("usuarios")
          .select("id, rol_codigo, ci, nombres, apellidos, username, password_hash, estado")
          .eq("ci", username)
          .maybeSingle();

        if (err2) {
          throw new Error(`Error de base de datos: ${err2.message} (código: ${err2.code})`);
        }
        userData = byCI;
      }

      if (!userData) {
        showAlert("Usuario no encontrado. Verifica tu usuario o CI.");
        btnLogin.disabled = false;
        btnLogin.innerHTML = `<span>Ingresar al Sistema</span><i data-lucide="arrow-right" class="w-4 h-4"></i>`;
        lucide.createIcons();
        return;
      }

      const user = userData;

      if (user.estado !== "ACTIVO") {
        showAlert("La cuenta de usuario se encuentra inactiva o suspendida.");
        btnLogin.disabled = false;
        btnLogin.innerHTML = `<span>Ingresar al Sistema</span><i data-lucide="arrow-right" class="w-4 h-4"></i>`;
        lucide.createIcons();
        return;
      }

      // Comparación directa de contraseña (texto plano en desarrollo)
      const isPasswordMatch = user.password_hash === password;

      if (!isPasswordMatch) {
        showAlert(`Contraseña incorrecta para el usuario "${user.username}".`);
        btnLogin.disabled = false;
        btnLogin.innerHTML = `<span>Ingresar al Sistema</span><i data-lucide="arrow-right" class="w-4 h-4"></i>`;
        lucide.createIcons();
        return;
      }

      // Guardar sesión y redirigir según rol
      Session.setUser({
        id: user.id,
        rol_codigo: user.rol_codigo,
        nombres: user.nombres,
        apellidos: user.apellidos,
        username: user.username,
        ci: user.ci
      });

      showAlert("Acceso concedido. Redirigiendo...", false);
      setTimeout(() => {
        if (user.rol_codigo === "ADMIN") {
          window.location.href = "admin.html";
        } else {
          window.location.href = "index.html";
        }
      }, 700);

    } catch (err) {
      console.error(err);
      showAlert(err.message || "Error al conectar con el servidor.");
      btnLogin.disabled = false;
      btnLogin.innerHTML = `<span>Ingresar al Sistema</span><i data-lucide="arrow-right" class="w-4 h-4"></i>`;
      lucide.createIcons();
    }
  });

  setupAccountRecovery(showAlert);
});

// ======================================================
// RECUPERACIÓN DE CUENTA Y NOTIFICACIÓN AL ADMINISTRADOR
// ======================================================
function setupAccountRecovery(showLoginAlert) {
  const modal = document.getElementById("modalRecovery");
  const btnOpen = document.getElementById("btnOpenRecovery");
  const btnClose = document.getElementById("btnCloseRecovery");
  const btnCancel1 = document.getElementById("btnCancelRecovery1");
  const btnBack1 = document.getElementById("btnBackRecovery1");
  const formStep1 = document.getElementById("formRecoveryStep1");
  const formStep2 = document.getElementById("formRecoveryStep2");
  const alertEl = document.getElementById("recoveryAlert");
  const btnPreviewMail = document.getElementById("btnPreviewRecoveryMail");

  if (!modal || !btnOpen) return;

  const RECOVERY_STORAGE_KEY = "vatio_recovery_token";
  const ADMIN_NOTIF_KEY = "vatio_admin_notificaciones";
  let recoveryUser = null;

  function showRecAlert(msg, isError = true) {
    alertEl.textContent = msg;
    alertEl.className = `mt-4 p-3 rounded-lg text-xs font-semibold flex items-center gap-2 ${
      isError
        ? "bg-red-50 border border-red-200 text-red-700"
        : "bg-emerald-50 border border-emerald-200 text-emerald-700"
    }`;
    alertEl.classList.remove("hidden");
  }

  function clearRecAlert() {
    alertEl.classList.add("hidden");
  }

  function refreshIcons() {
    if (window.lucide) window.lucide.createIcons();
  }

  function openModal() {
    clearRecAlert();
    formStep1.classList.remove("hidden");
    formStep2.classList.add("hidden");
    formStep1.reset();
    formStep2.reset();
    modal.classList.remove("hidden");
    modal.classList.add("flex");
    refreshIcons();
  }

  function closeModal() {
    modal.classList.add("hidden");
    modal.classList.remove("flex");
  }

  btnOpen.addEventListener("click", openModal);
  if (btnClose) btnClose.addEventListener("click", closeModal);
  if (btnCancel1) btnCancel1.addEventListener("click", closeModal);
  if (btnBack1) {
    btnBack1.addEventListener("click", () => {
      clearRecAlert();
      formStep2.classList.add("hidden");
      formStep1.classList.remove("hidden");
    });
  }
  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeModal();
  });

  if (btnPreviewMail) {
    btnPreviewMail.addEventListener("click", () => {
      if (window.MailModule && window.MailModule._ultimoCorreoRecuperacion) {
        const c = window.MailModule._ultimoCorreoRecuperacion;
        window.MailModule.abrirVistaPreviaHTML(
          recoveryUser ? `${recoveryUser.nombres} ${recoveryUser.apellidos}` : "Usuario",
          c.destinatario,
          c.asunto,
          c.html
        );
      }
    });
  }

  // Buscar usuario por email, username o CI
  async function buscarUsuarioPorIdentificador(identifier) {
    const client = window.supabaseClient || (typeof supabaseClient !== "undefined" ? supabaseClient : null);
    if (!client) throw new Error("Conexión con base de datos no disponible.");
    const campos = ["email", "username", "ci"];
    for (const campo of campos) {
      const { data, error } = await client
        .from("usuarios")
        .select("id, rol_codigo, ci, nombres, apellidos, email, username, estado")
        .eq(campo, identifier)
        .maybeSingle();
      if (error) throw error;
      if (data) return data;
    }
    return null;
  }

  // PASO 1: Enviar correo con código de recuperación
  formStep1.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearRecAlert();

    const identifier = document.getElementById("recIdentifier").value.trim();
    if (!identifier) {
      showRecAlert("Ingresa tu correo, usuario o número de CI.");
      return;
    }

    const btnSend = document.getElementById("btnSendRecovery");
    btnSend.disabled = true;
    btnSend.innerHTML = `<span>Enviando...</span>`;

    try {
      const user = await buscarUsuarioPorIdentificador(identifier);
      if (!user) {
        showRecAlert("No se encontró ninguna cuenta con ese correo, usuario o CI.");
        return;
      }
      if (user.estado !== "ACTIVO") {
        showRecAlert("La cuenta se encuentra inactiva o suspendida. Contacta al administrador.");
        return;
      }

      recoveryUser = user;
      const codigo = String(Math.floor(100000 + Math.random() * 900000));
      const tokenPayload = {
        userId: user.id,
        username: user.username,
        code: codigo,
        expiresAt: Date.now() + 15 * 60 * 1000
      };
      localStorage.setItem(RECOVERY_STORAGE_KEY, JSON.stringify(tokenPayload));

      const urlRecuperacion = `${window.location.origin}/login.html?recovery=1&user=${encodeURIComponent(user.username)}&code=${codigo}`;

      if (window.MailModule) {
        await window.MailModule.enviarCorreoRecuperacion(user, codigo, urlRecuperacion);
      }

      document.getElementById("recSentEmail").textContent = user.email || `${user.username}@vatio.bo`;
      formStep1.classList.add("hidden");
      formStep2.classList.remove("hidden");
      refreshIcons();
    } catch (err) {
      console.error("Error en recuperación:", err);
      showRecAlert("No se pudo procesar la solicitud: " + (err.message || "Error inesperado"));
    } finally {
      btnSend.disabled = false;
      btnSend.innerHTML = `<i data-lucide="mail" class="w-4 h-4"></i><span>Enviar Correo</span>`;
      refreshIcons();
    }
  });

  // PASO 2: Validar código, actualizar contraseña y notificar al administrador
  formStep2.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearRecAlert();

    const codeInput = document.getElementById("recCode").value.trim();
    const newPass = document.getElementById("recNewPass").value;
    const confirmPass = document.getElementById("recConfirmPass").value;

    if (newPass.length < 6) {
      showRecAlert("La nueva contraseña debe tener al menos 6 caracteres.");
      return;
    }
    if (newPass !== confirmPass) {
      showRecAlert("Las contraseñas ingresadas no coinciden.");
      return;
    }

    const storedRaw = localStorage.getItem(RECOVERY_STORAGE_KEY);
    if (!storedRaw) {
      showRecAlert("El código de recuperación expiró o no existe. Solicita uno nuevo.");
      return;
    }

    const tokenData = JSON.parse(storedRaw);
    if (Date.now() > tokenData.expiresAt) {
      localStorage.removeItem(RECOVERY_STORAGE_KEY);
      showRecAlert("El código de recuperación ha expirado. Solicita uno nuevo.");
      return;
    }
    if (codeInput !== tokenData.code) {
      showRecAlert("El código de verificación ingresado es incorrecto.");
      return;
    }

    const btnConfirm = document.getElementById("btnConfirmRecovery");
    btnConfirm.disabled = true;
    btnConfirm.innerHTML = `<span>Actualizando...</span>`;

    try {
      const targetUserId = recoveryUser ? recoveryUser.id : tokenData.userId;
      if (!recoveryUser) {
        recoveryUser = await buscarUsuarioPorIdentificador(tokenData.username);
      }

      const client = window.supabaseClient || (typeof supabaseClient !== "undefined" ? supabaseClient : null);
      const { error: errUpd } = await client
        .from("usuarios")
        .update({
          password_hash: newPass,
          updated_at: new Date().toISOString()
        })
        .eq("id", targetUserId);

      if (errUpd) throw errUpd;

      // Registrar notificación interna para el panel del administrador
      const notifs = JSON.parse(localStorage.getItem(ADMIN_NOTIF_KEY) || "[]");
      notifs.unshift({
        id: "NOTIF-" + Date.now(),
        tipo: "RECUPERACION_CUENTA",
        usuarioId: recoveryUser.id,
        username: recoveryUser.username,
        nombreCompleto: `${recoveryUser.nombres} ${recoveryUser.apellidos}`.trim(),
        email: recoveryUser.email || "Sin correo",
        fecha: new Date().toISOString(),
        leida: false,
        mensaje: `El usuario ${recoveryUser.nombres} ${recoveryUser.apellidos} restableció su contraseña mediante recuperación de cuenta.`
      });
      localStorage.setItem(ADMIN_NOTIF_KEY, JSON.stringify(notifs.slice(0, 50)));

      // Enviar correo de notificación al administrador
      if (window.MailModule) {
        const { data: adminData } = await client
          .from("usuarios")
          .select("id, nombres, apellidos, email, username")
          .eq("rol_codigo", "ADMIN")
          .limit(1)
          .maybeSingle();

        await window.MailModule.enviarNotificacionAdminRecuperacion(adminData, recoveryUser);
      }

      localStorage.removeItem(RECOVERY_STORAGE_KEY);
      showRecAlert("Contraseña actualizada correctamente. Ya puedes iniciar sesión.", false);

      setTimeout(() => {
        closeModal();
        document.getElementById("username").value = recoveryUser.username;
        document.getElementById("password").value = "";
        document.getElementById("password").focus();
        showLoginAlert("Contraseña restablecida con éxito. Se notificó al administrador.", false);
      }, 1500);
    } catch (err) {
      console.error("Error actualizando contraseña:", err);
      showRecAlert("No se pudo actualizar la contraseña: " + (err.message || "Error de servidor"));
    } finally {
      btnConfirm.disabled = false;
      btnConfirm.innerHTML = `<i data-lucide="check-circle" class="w-4 h-4"></i><span>Cambiar Contraseña</span>`;
      refreshIcons();
    }
  });

  // Soporte de acceso directo por enlace desde el correo
  const params = new URLSearchParams(window.location.search);
  if (params.get("recovery") === "1" && params.get("code")) {
    const userParam = params.get("user") || "";
    const codeParam = params.get("code") || "";
    openModal();
    buscarUsuarioPorIdentificador(userParam).then((u) => {
      if (u) {
        recoveryUser = u;
        document.getElementById("recSentEmail").textContent = u.email || `${u.username}@vatio.bo`;
        document.getElementById("recCode").value = codeParam;
        formStep1.classList.add("hidden");
        formStep2.classList.remove("hidden");
        refreshIcons();
      }
    }).catch(() => {});
  }
}

