// Manejador de Autenticación
document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("loginForm");
  const alertBox = document.getElementById("alertBox");
  const btnLogin = document.getElementById("btnLogin");

  // Si ya hay sesión activa, redirigir
  const currentUser = Session.getUser();
  if (currentUser) {
    if (currentUser.rol_codigo === "ADMIN") {
      window.location.href = "admin.html";
      return;
    } else {
      window.location.href = "index.html";
      return;
    }
  }

  function showAlert(msg, isError = true) {
    alertBox.textContent = msg;
    alertBox.className = `mb-4 p-3 rounded-lg text-sm flex items-center gap-2 ${
      isError 
        ? "bg-red-500/10 border border-red-500/30 text-red-400" 
        : "bg-yellow-400/10 border border-yellow-400/30 text-yellow-300"
    }`;
    alertBox.classList.remove("hidden");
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
});

