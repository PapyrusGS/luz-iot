// Configuración de Supabase para VATIO IoT
const SUPABASE_URL = "https://ectesvfpzdodtisjrbif.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVjdGVzdmZwemRvZHRpc2pyYmlmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTM1NTY1MTksImV4cCI6MjEwOTEzMjUxOX0.cH3373wcN4KKwsG2jKG6fTZVRDYDOtHYZsXOEKGpLV4";

// Inicializar cliente Supabase
const supabaseClient = window.supabase ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

// Helpers de sesión local
const Session = {
  getUser() {
    const u = localStorage.getItem("vatio_user");
    return u ? JSON.parse(u) : null;
  },
  setUser(user) {
    localStorage.setItem("vatio_user", JSON.stringify(user));
  },
  logout() {
    localStorage.removeItem("vatio_user");
    window.location.href = "login.html";
  },
  checkAuth(allowedRoles = []) {
    const user = this.getUser();
    if (!user) {
      window.location.href = "login.html";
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


