// Configuración de Supabase para VATIO IoT
const SUPABASE_URL = "https://nyiyxiwlbhnkbmxncsyc.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im55aXl4aXdsYmhua2JteG5jc3ljIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYyNjY1OTIsImV4cCI6MjExMTg0MjU5Mn0.Mr0osLbKUoYzDhIZB3yIwquHtDLiVqqBZbI_Uvmm_u4";

// Inicializar cliente Supabase (sin persistencia de sesión en disco)
const supabaseClient = window.supabase
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false }
    })
  : null;

// Helpers de sesión temporal (no persistente) con expiración por inactividad (5 minutos)
const Session = {
  STORAGE_KEY: "vatio_user",
  ACTIVITY_KEY: "vatio_last_activity",
  INACTIVITY_LIMIT_MS: 5 * 60 * 1000,
  _inactivityTimer: null,
  _inactivityInterval: null,
  _monitorStarted: false,

  getUser() {
    // Limpiar cualquier rastro previo en localStorage
    localStorage.removeItem(this.STORAGE_KEY);

    const u = sessionStorage.getItem(this.STORAGE_KEY);
    if (!u) return null;

    const lastActivity = Number(sessionStorage.getItem(this.ACTIVITY_KEY) || 0);
    if (lastActivity && Date.now() - lastActivity >= this.INACTIVITY_LIMIT_MS) {
      this.clear();
      return null;
    }

    return JSON.parse(u);
  },

  setUser(user) {
    localStorage.removeItem(this.STORAGE_KEY);
    sessionStorage.setItem(this.STORAGE_KEY, JSON.stringify(user));
    this.touchActivity();
  },

  clear() {
    localStorage.removeItem(this.STORAGE_KEY);
    sessionStorage.removeItem(this.STORAGE_KEY);
    sessionStorage.removeItem(this.ACTIVITY_KEY);
  },

  touchActivity() {
    if (sessionStorage.getItem(this.STORAGE_KEY)) {
      sessionStorage.setItem(this.ACTIVITY_KEY, String(Date.now()));
    }
  },

  logout(expired = false) {
    this.clear();
    if (this._inactivityTimer) clearTimeout(this._inactivityTimer);
    if (this._inactivityInterval) clearInterval(this._inactivityInterval);
    this._monitorStarted = false;
    window.location.href = expired ? "login.html?expired=1" : "login.html";
  },

  startInactivityMonitor() {
    if (this._monitorStarted) return;
    this._monitorStarted = true;

    const resetTimer = () => {
      if (!sessionStorage.getItem(this.STORAGE_KEY)) return;
      this.touchActivity();
      if (this._inactivityTimer) clearTimeout(this._inactivityTimer);
      this._inactivityTimer = setTimeout(() => {
        this.logout(true);
      }, this.INACTIVITY_LIMIT_MS);
    };

    const events = ["mousemove", "mousedown", "keydown", "scroll", "touchstart", "click"];
    events.forEach((evt) => {
      window.addEventListener(evt, resetTimer, { passive: true });
    });

    // Comprobación periódica para cubrir suspensión o cambio de pestaña
    this._inactivityInterval = setInterval(() => {
      const last = Number(sessionStorage.getItem(this.ACTIVITY_KEY) || 0);
      if (last && Date.now() - last >= this.INACTIVITY_LIMIT_MS) {
        this.logout(true);
      }
    }, 15000);

    resetTimer();
  },

  checkAuth(allowedRoles = []) {
    const rawUser = sessionStorage.getItem(this.STORAGE_KEY);
    const lastActivity = Number(sessionStorage.getItem(this.ACTIVITY_KEY) || 0);
    const isExpired = Boolean(rawUser && lastActivity && Date.now() - lastActivity >= this.INACTIVITY_LIMIT_MS);

    const user = this.getUser();
    if (!user) {
      window.location.href = isExpired ? "login.html?expired=1" : "login.html";
      return null;
    }

    if (allowedRoles.length > 0 && !allowedRoles.includes(user.rol_codigo)) {
      if (user.rol_codigo === "ADMIN") {
        window.location.href = "admin.html";
      } else {
        window.location.href = "index.html";
      }
      return null;
    }

    this.startInactivityMonitor();
    return user;
  }
};

// ==============================================================================
// UTILIDADES DE FECHA Y HORA BOLIVIANA (La Paz / El Alto, UTC-4)
// ==============================================================================
const BoliviaTime = {
  TIMEZONE: 'America/La_Paz',
  LOCALE: 'es-BO',

  // Devuelve objeto Date
  parse(dateInput) {
    if (!dateInput) return new Date();
    return new Date(dateInput);
  },

  // Formato completo fecha y hora: "02/11/2026, 14:15:30"
  formatDateTime(dateInput) {
    if (!dateInput) return '--';
    const d = this.parse(dateInput);
    return d.toLocaleString(this.LOCALE, {
      timeZone: this.TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    });
  },

  // Solo fecha: "02/11/2026"
  formatDate(dateInput) {
    if (!dateInput) return '--';
    const d = this.parse(dateInput);
    return d.toLocaleDateString(this.LOCALE, {
      timeZone: this.TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    });
  },

  // Solo hora: "14:15:30"
  formatTime(dateInput) {
    if (!dateInput) return '--:--:--';
    const d = this.parse(dateInput);
    return d.toLocaleTimeString(this.LOCALE, {
      timeZone: this.TIMEZONE,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    });
  },

  // Genera string ISO compensado para guardar en Supabase respetando UTC-4
  nowISO() {
    return new Date().toISOString();
  }
};


