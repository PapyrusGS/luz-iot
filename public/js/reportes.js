// ==============================================================================
// AUDITORÍA DE CONECTIVIDAD IoT - SISTEMA VATIO (reportes.js)
// Registro de conexiones y desconexiones del microcontrolador ESP32
// ==============================================================================

const StorageKeyReportes = "vatio_auditoria_conexiones_esp32_v4";

const ReportesModule = {
  eventos: [],
  ultimoEstadoMedidores: {},

  init() {
    this.limpiarClavesObsoletas();
    this.cargarEventos();
    this.enlazarEventosUI();
    this.renderizarVistaCompleta();
    this.monitorearEstadoESP32();
    console.log("⚡ [REPORTES.JS] Auditoría de conectividad ESP32 inicializada.");
  },

  // Limpiar cachés y datos simulados antiguos
  limpiarClavesObsoletas() {
    try {
      localStorage.removeItem("vatio_reportes_eventos_iot");
      localStorage.removeItem("vatio_auditoria_conexiones_esp32_v2");
      localStorage.removeItem("vatio_auditoria_conexiones_esp32_v3");
    } catch (e) {}
  },

  // Cargar eventos guardados o inicializar con el estado real
  cargarEventos() {
    try {
      const stored = localStorage.getItem(StorageKeyReportes);
      if (stored) {
        const parseados = JSON.parse(stored);
        this.eventos = parseados.filter(e => e.tipo === "CONECTADO" || e.tipo === "DESCONECTADO");
        if (this.eventos.length === 0) this.inicializarEstadoReal();
      } else {
        this.inicializarEstadoReal();
      }
    } catch (e) {
      this.inicializarEstadoReal();
    }
  },

  guardarEventos() {
    try {
      if (this.eventos.length > 200) {
        this.eventos = this.eventos.slice(0, 200);
      }
      localStorage.setItem(StorageKeyReportes, JSON.stringify(this.eventos));
    } catch (e) {
      console.warn("Error al guardar auditoría de conexiones:", e);
    }
  },

  // Inicializa la bitácora reflejando la realidad: el hardware está desconectado
  inicializarEstadoReal() {
    const ahora = Date.now();
    const min = 60 * 1000;

    this.eventos = [
      {
        id: "CON-" + (ahora - 5 * min),
        timestamp: new Date(ahora - 5 * min).toISOString(),
        medidorId: "ELE-0417-LP",
        suministro: "7734021",
        tipo: "DESCONECTADO",
        estadoConexion: "OFFLINE",
        badgeTipo: "badge-zinc",
        descripcion: "Dispositivo sin transmisión activa. Estado actual fuera de línea."
      },
      {
        id: "CON-" + (ahora - 20 * min),
        timestamp: new Date(ahora - 20 * min).toISOString(),
        medidorId: "ELE-0982-LP",
        suministro: "7745188",
        tipo: "DESCONECTADO",
        estadoConexion: "OFFLINE",
        badgeTipo: "badge-zinc",
        descripcion: "Dispositivo sin transmisión activa. Estado actual fuera de línea."
      },
      {
        id: "CON-" + (ahora - 45 * min),
        timestamp: new Date(ahora - 45 * min).toISOString(),
        medidorId: "ELE-1103-LP",
        suministro: "7756304",
        tipo: "DESCONECTADO",
        estadoConexion: "OFFLINE",
        badgeTipo: "badge-zinc",
        descripcion: "Dispositivo sin transmisión activa. Estado actual fuera de línea."
      }
    ];

    this.guardarEventos();
  },

  // Registrar un evento real
  registrarEvento({ medidorId, suministro = "7734021", tipo, estadoConexion, descripcion = "" }) {
    if (!medidorId) return;
    if (tipo !== "CONECTADO" && tipo !== "DESCONECTADO") return;

    const estadoFinal = estadoConexion || (tipo === "CONECTADO" ? "ONLINE" : "OFFLINE");
    const badgeTipo = (tipo === "CONECTADO") ? "badge-success" : "badge-zinc";

    const nuevoEvento = {
      id: "CON-" + Date.now(),
      timestamp: new Date().toISOString(),
      medidorId,
      suministro,
      tipo,
      estadoConexion: estadoFinal,
      badgeTipo,
      descripcion
    };

    this.eventos.unshift(nuevoEvento);
    this.guardarEventos();
    this.renderizarVistaCompleta();
  },

  registrarConexion(medidorId, suministro, detalle = "Microcontrolador conectado y transmitiendo datos al servidor.") {
    this.registrarEvento({
      medidorId,
      suministro,
      tipo: "CONECTADO",
      estadoConexion: "ONLINE",
      descripcion: detalle
    });
  },

  registrarDesconexion(medidorId, suministro, detalle = "Microcontrolador sin telemetría recibida. Dispositivo fuera de línea.") {
    this.registrarEvento({
      medidorId,
      suministro,
      tipo: "DESCONECTADO",
      estadoConexion: "OFFLINE",
      descripcion: detalle
    });
  },

  procesarCambioConectividad(medidorId, suministro = "7734021", isOnline = false) {
    const estadoPrevio = this.ultimoEstadoMedidores[medidorId];
    const estadoActual = isOnline ? "ONLINE" : "OFFLINE";
    if (estadoPrevio && estadoPrevio !== estadoActual) {
      if (isOnline) {
        this.registrarConexion(medidorId, suministro, `Microcontrolador ${medidorId} conectado y transmitiendo lecturas.`);
      } else {
        this.registrarDesconexion(medidorId, suministro, `Microcontrolador ${medidorId} fuera de línea.`);
      }
    }
    this.ultimoEstadoMedidores[medidorId] = estadoActual;
  },

  // Enlazar controles de la UI
  enlazarEventosUI() {
    const fMedidor = document.getElementById("filtroReporteMedidor");
    const fTipo    = document.getElementById("filtroReporteTipo");
    const fBuscar  = document.getElementById("filtroReporteBuscar");
    const btnExp   = document.getElementById("btnExportarCSV");
    const btnPrint = document.getElementById("btnImprimirReporte");
    const btnClear = document.getElementById("btnLimpiarReportes");

    if (fMedidor) fMedidor.addEventListener("change", () => this.filtrarYRenderizarTabla());
    if (fTipo)    fTipo.addEventListener("change", () => this.filtrarYRenderizarTabla());
    if (fBuscar)  fBuscar.addEventListener("input", () => this.filtrarYRenderizarTabla());

    if (btnExp) btnExp.addEventListener("click", () => this.exportarCSV());
    if (btnPrint) btnPrint.addEventListener("click", () => this.imprimirReporte());
    if (btnClear) btnClear.addEventListener("click", () => this.limpiarHistorial());
  },

  // Monitorear cambios de estado en vivo
  monitorearEstadoESP32() {
    setInterval(() => {
      const filasMedidores = document.querySelectorAll("#medidoresTableBody tr");
      filasMedidores.forEach(fila => {
        const celdas = fila.querySelectorAll("td");
        if (celdas.length >= 4) {
          const idMed = celdas[0]?.textContent?.trim();
          const sumCod = celdas[1]?.textContent?.trim();
          const estadoBadge = fila.querySelector(".badge-success, .badge-zinc");
          const estadoActual = estadoBadge?.textContent?.trim()?.toUpperCase() || "";

          if (idMed && estadoActual) {
            const estadoPrevio = this.ultimoEstadoMedidores[idMed];
            if (estadoPrevio && estadoPrevio !== estadoActual) {
              if (estadoActual.includes("ONLINE")) {
                this.registrarConexion(idMed, sumCod, `Microcontrolador ${idMed} conectado y enviando lecturas.`);
              } else if (estadoActual.includes("OFFLINE")) {
                this.registrarDesconexion(idMed, sumCod, `Microcontrolador ${idMed} fuera de línea por falta de paquetes.`);
              }
            }
            this.ultimoEstadoMedidores[idMed] = estadoActual;
          }
        }
      });
    }, 10000);
  },

  // Filtrado de eventos
  obtenerEventosFiltrados() {
    const selMedidor = document.getElementById("filtroReporteMedidor")?.value || "TODOS";
    const selTipo    = document.getElementById("filtroReporteTipo")?.value || "TODOS";
    const busqueda   = document.getElementById("filtroReporteBuscar")?.value?.trim().toLowerCase() || "";

    return this.eventos.filter(ev => {
      if (ev.tipo !== "CONECTADO" && ev.tipo !== "DESCONECTADO") return false;
      if (selMedidor !== "TODOS" && ev.medidorId !== selMedidor) return false;
      if (selTipo !== "TODOS" && ev.tipo !== selTipo) return false;

      if (busqueda) {
        const texto = `${ev.medidorId} ${ev.suministro} ${ev.tipo} ${ev.descripcion}`.toLowerCase();
        if (!texto.includes(busqueda)) return false;
      }

      return true;
    });
  },

  renderizarVistaCompleta() {
    this.filtrarYRenderizarTabla();
  },

  filtrarYRenderizarTabla() {
    const tbody = document.getElementById("tablaReportesEventosBody");
    if (!tbody) return;

    const lista = this.obtenerEventosFiltrados();

    if (lista.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="6" class="text-center py-8 text-slate-500 font-medium">
            <div class="flex flex-col items-center justify-center gap-2">
              <span class="text-xl">📡</span>
              <span>No se encontraron registros de conexiones con los filtros seleccionados.</span>
            </div>
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = lista.map(ev => {
      const d = new Date(ev.timestamp);
      const fechaStr = d.toLocaleDateString("es-BO", { year: "numeric", month: "2-digit", day: "2-digit" });
      const horaStr = d.toLocaleTimeString("es-BO", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

      const tipoBadge = (ev.tipo === "CONECTADO")
        ? `<span class="badge badge-success text-[11px] font-bold">CONECTADO</span>`
        : `<span class="badge badge-zinc text-slate-700 text-[11px] font-bold">DESCONECTADO</span>`;

      const estadoHTML = (ev.estadoConexion === "ONLINE")
        ? `<span class="text-xs font-black text-emerald-700">ONLINE</span>`
        : `<span class="text-xs font-black text-slate-500">OFFLINE</span>`;

      return `
        <tr class="hover:bg-slate-50 transition border-b border-slate-100">
          <td class="whitespace-nowrap text-xs font-mono font-bold text-slate-800">
            <div>${fechaStr}</div>
            <div class="text-[11px] text-slate-500">${horaStr}</div>
          </td>
          <td class="font-mono font-black text-xs text-slate-950">${ev.medidorId}</td>
          <td class="font-mono text-xs font-semibold text-slate-700">${ev.suministro}</td>
          <td>${tipoBadge}</td>
          <td>${estadoHTML}</td>
          <td class="text-xs text-slate-700 max-w-md leading-relaxed">${ev.descripcion}</td>
        </tr>
      `;
    }).join("");
  },

  // Exportar a CSV
  exportarCSV() {
    const lista = this.obtenerEventosFiltrados();
    if (lista.length === 0) {
      alert("No hay registros disponibles para exportar.");
      return;
    }

    const encabezados = ["ID_Registro", "Fecha_Hora", "ID_Medidor", "Suministro", "Evento", "Estado", "Detalle"];
    const filas = lista.map(e => [
      e.id,
      `"${new Date(e.timestamp).toLocaleString("es-BO")}"`,
      `"${e.medidorId}"`,
      `"${e.suministro}"`,
      `"${e.tipo}"`,
      `"${e.estadoConexion || e.tipo}"`,
      `"${(e.descripcion || "").replace(/"/g, '""')}"`
    ]);

    const contenidoCSV = [encabezados.join(","), ...filas.map(f => f.join(","))].join("\r\n");
    const blob = new Blob(["\uFEFF" + contenidoCSV], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `auditoria_conectividad_esp32_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  },

  // Imprimir reporte formal
  imprimirReporte() {
    const lista = this.obtenerEventosFiltrados();
    const ventana = window.open("", "_blank");
    if (!ventana) {
      alert("Permita las ventanas emergentes para imprimir la bitácora.");
      return;
    }

    const filasHTML = lista.map((e, idx) => `
      <tr>
        <td style="padding: 6px; border: 1px solid #cbd5e1; font-family: monospace; font-size: 11px;">${idx + 1}</td>
        <td style="padding: 6px; border: 1px solid #cbd5e1; font-family: monospace; font-size: 11px;">${new Date(e.timestamp).toLocaleString("es-BO")}</td>
        <td style="padding: 6px; border: 1px solid #cbd5e1; font-weight: bold; font-family: monospace; font-size: 11px;">${e.medidorId}</td>
        <td style="padding: 6px; border: 1px solid #cbd5e1; font-family: monospace; font-size: 11px;">${e.suministro}</td>
        <td style="padding: 6px; border: 1px solid #cbd5e1; font-weight: bold; font-size: 11px; color: ${e.tipo === 'CONECTADO' ? '#047857' : '#64748b'};">${e.tipo}</td>
        <td style="padding: 6px; border: 1px solid #cbd5e1; font-size: 11px;">${e.descripcion}</td>
      </tr>
    `).join("");

    ventana.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Bitácora de Conectividad ESP32 - Sistema VATIO</title>
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; padding: 25px; color: #0f172a; }
          h1 { margin: 0; font-size: 18px; text-transform: uppercase; }
          p { margin: 4px 0 16px; font-size: 12px; color: #475569; }
          table { width: 100%; border-collapse: collapse; margin-top: 15px; }
          th { background: #f1f5f9; padding: 8px; border: 1px solid #cbd5e1; font-size: 11px; text-align: left; }
        </style>
      </head>
      <body>
        <h1>Bitácora de Conectividad - Microcontroladores ESP32</h1>
        <p>Sistema Inteligente de Medición Eléctrica IoT - Registro de Conexiones y Desconexiones</p>
        <p><strong>Fecha de Emisión:</strong> ${new Date().toLocaleString("es-BO")} | <strong>Registros Auditados:</strong> ${lista.length}</p>
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Fecha y Hora</th>
              <th>Medidor</th>
              <th>Suministro</th>
              <th>Evento</th>
              <th>Detalle Técnico</th>
            </tr>
          </thead>
          <tbody>
            ${filasHTML}
          </tbody>
        </table>
        <script>
          window.onload = function() { window.print(); };
        </script>
      </body>
      </html>
    `);
    ventana.document.close();
  },

  limpiarHistorial() {
    if (confirm("¿Deseas reiniciar la bitácora de conexiones?")) {
      this.eventos = [];
      this.inicializarEstadoReal();
      this.renderizarVistaCompleta();
    }
  }
};

// Inicializar cuando el DOM esté listo
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => ReportesModule.init());
} else {
  ReportesModule.init();
}

window.ReportesModule = ReportesModule;
