// Lógica del panel cliente / dashboard principal
let chartInstance = null;
let currentSuministro = null;
let facturaActualParaPago = { numero: null, monto: null };

document.addEventListener("DOMContentLoaded", async () => {
  // Verificar autenticación
  const user = Session.checkAuth();
  if (!user) return;

  // Renderizar datos del usuario
  document.getElementById("userNameDisplay").textContent = `${user.nombres} ${user.apellidos}`;
  document.getElementById("userCiDisplay").textContent = `CI: ${user.ci || user.username}`;

  // Botón Salir
  document.getElementById("btnLogout").addEventListener("click", () => {
    Session.logout();
  });

  // Inicializar Gráfica
  initChart();

  // Cargar datos del suministro del usuario
  await loadUserData(user);

  // Botón refrescar
  document.getElementById("btnRefreshChart").addEventListener("click", () => {
    if (currentSuministro) loadRecentReadings(currentSuministro);
  });

  // Configurar Pasarela de Pagos QR
  setupPasarelaPago();

  // Botón para enviarse la factura vigente al correo personal
  const btnMail = document.getElementById("btnEnviarFacturaEmail");
  if (btnMail) {
    btnMail.addEventListener("click", () => {
      if (facturaActualParaPago && facturaActualParaPago.numero) {
        if (window.MailModule) {
          window.MailModule.abrirModalFactura(facturaActualParaPago.numero);
        }
      } else {
        alert("No se ha cargado una factura para enviar por correo.");
      }
    });
  }

  // Si el usuario autenticado es uno de los medidores simulados (ej: maria.quispe o carlos.mamani)
  // o si estamos monitoreando, escuchar eventos de nuevas facturas
  window.addEventListener("factura_simulada_creada", async (e) => {
    if (currentSuministro && (e.detail.medidor === "ELE-0982-LP" || e.detail.medidor === "ELE-1103-LP")) {
      await loadFacturas(currentSuministro);
      await loadRecentReadings(currentSuministro);
    }
  });
});

// Inicializar Chart.js con fondo claro, amarillo y texto oscuro
function initChart() {
  const ctx = document.getElementById("consumptionChart").getContext("2d");
  chartInstance = new Chart(ctx, {
    type: "line",
    data: {
      labels: [],
      datasets: [
        {
          label: "Potencia (W)",
          data: [],
          borderColor: "#eab308",
          backgroundColor: "rgba(234, 179, 8, 0.15)",
          borderWidth: 2.5,
          fill: true,
          tension: 0.35,
          pointBackgroundColor: "#ca8a04",
          pointRadius: 3
        },
        {
          label: "Voltaje (V)",
          data: [],
          borderColor: "#334155",
          borderWidth: 1.5,
          borderDash: [5, 5],
          fill: false,
          tension: 0.2,
          yAxisID: "y1",
          pointRadius: 0
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: {
          grid: { color: "#f1f5f9" },
          ticks: { color: "#64748b", font: { size: 10 } }
        },
        y: {
          grid: { color: "#f1f5f9" },
          ticks: { color: "#ca8a04" },
          title: { display: true, text: "Potencia (Watts)", color: "#ca8a04" }
        },
        y1: {
          position: "right",
          grid: { drawOnChartArea: false },
          ticks: { color: "#334155" },
          title: { display: true, text: "Voltaje (V)", color: "#334155" }
        }
      },
      plugins: {
        legend: {
          labels: { color: "#0f172a", boxWidth: 12 }
        }
      }
    }
  });
}

let currentMedidorId = null;

// Cargar información de suministro y medidor
async function loadUserData(user) {
  try {
    if (!supabaseClient) return;

    let suministroCodigo = "7734021"; // fallback predeterminado para demo / esp32

    const { data: viviendas } = await supabaseClient
      .from("viviendas")
      .select("id")
      .eq("usuario_id", user.id)
      .limit(1);

    if (viviendas && viviendas.length > 0) {
      const { data: suministros } = await supabaseClient
        .from("suministros")
        .select("codigo, estado")
        .eq("vivienda_id", viviendas[0].id)
        .limit(1);

      if (suministros && suministros.length > 0) {
        suministroCodigo = suministros[0].codigo;
      }
    }

    currentSuministro = suministroCodigo;
    document.getElementById("lblSuministroId").textContent = suministroCodigo;

    // Obtener medidor
    const { data: medidores } = await supabaseClient
      .from("medidores")
      .select("id, estado")
      .eq("suministro_codigo", suministroCodigo)
      .limit(1);

    if (medidores && medidores.length > 0) {
      currentMedidorId = medidores[0].id;
      document.getElementById("lblMedidorId").textContent = currentMedidorId;
    }

    // Configurar control de modo prueba y verificación de hardware ESP32
    if (currentMedidorId && window.ModoPruebaService) {
      setupModoPruebaEnCliente(currentMedidorId, currentSuministro);
    }

    // Cargar lecturas recientes y suscribir en tiempo real
    await loadRecentReadings(suministroCodigo);
    subscribeToLiveReadings(suministroCodigo);

    // Cargar facturas
    await loadFacturas(suministroCodigo);

  } catch (err) {
    console.error("Error al cargar datos del usuario:", err);
  }
}

// Configura el widget de Modo Prueba para el cliente
function setupModoPruebaEnCliente(medidorId, suministroCodigo) {
  const caja = document.getElementById("cajaModoPruebaCliente");
  const selCiclo = document.getElementById("clientSelectCiclo");
  const btnToggle = document.getElementById("btnTogglePruebaCliente");
  const countdown = document.getElementById("clientCountdown");

  const estado = window.ModoPruebaService.obtenerEstado(medidorId);
  if (selCiclo) selCiclo.value = estado.minutos || 3;

  const actualizarUI = (isOnline) => {
    const badgeHw = document.getElementById("badgeEstadoHardware");
    const icono = document.getElementById("iconoWifi");
    const texto = document.getElementById("textoEstadoConexion");

    if (isOnline) {
      // ESP32 CONECTADO: OFFLINE desaparece, ONLINE brilla, modo prueba INHABILITADO
      if (badgeHw) {
        badgeHw.className = "flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-300";
        badgeHw.innerHTML = `<span class="w-2 h-2 rounded-full bg-emerald-500 animate-ping"></span> ONLINE`;
      }
      if (icono) {
        icono.className = "w-12 h-12 rounded-xl bg-emerald-50 border border-emerald-300 flex items-center justify-center text-emerald-600";
        icono.innerHTML = `<i data-lucide="wifi" class="w-6 h-6"></i>`;
      }
      if (texto) {
        texto.className = "text-sm font-black text-emerald-700 uppercase tracking-wide";
        texto.textContent = "ONLINE";
      }

      // Deshabilitar por completo el modo prueba
      if (caja) caja.classList.add("opacity-40", "pointer-events-none");
      if (btnToggle) {
        btnToggle.disabled = true;
        btnToggle.textContent = "Inhabilitado";
        btnToggle.className = "btn-outline-yellow text-xs py-1 px-2.5 font-bold cursor-not-allowed";
      }
      if (countdown) countdown.textContent = "--:--";

    } else {
      // ESP32 DESCONECTADO: modo prueba DISPONIBLE
      if (badgeHw) {
        badgeHw.className = "flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-700 border border-slate-300";
        badgeHw.innerHTML = `<span class="w-2 h-2 rounded-full bg-slate-400"></span> OFFLINE`;
      }
      if (icono) {
        icono.className = "w-12 h-12 rounded-xl bg-slate-100 border border-slate-300 flex items-center justify-center text-slate-500";
        icono.innerHTML = `<i data-lucide="wifi-off" class="w-6 h-6"></i>`;
      }
      if (texto) {
        texto.className = "text-sm font-black text-slate-700 uppercase tracking-wide";
        texto.textContent = "OFFLINE";
      }

      if (caja) caja.classList.remove("opacity-40", "pointer-events-none");
      if (btnToggle) {
        btnToggle.disabled = false;
        if (estado.activo) {
          btnToggle.textContent = "Detener";
          btnToggle.className = "btn-danger text-xs py-1 px-2.5 font-bold";
        } else {
          btnToggle.textContent = "Iniciar";
          btnToggle.className = "btn-yellow text-xs py-1 px-2.5 font-bold";
          if (countdown) countdown.textContent = "--:--";
        }
      }
    }
    if (window.lucide && lucide.createIcons) {
      lucide.createIcons();
    }
  };

  // Exponer a nivel global para actualizar de inmediato ante eventos de red o realtime
  window.actualizarUIConexionCliente = actualizarUI;

  if (btnToggle) {
    btnToggle.addEventListener("click", () => {
      if (estado.activo) {
        window.ModoPruebaService.detenerCicloMedidor(medidorId);
      } else {
        window.ModoPruebaService.iniciarCicloMedidor(medidorId, suministroCodigo, selCiclo ? selCiclo.value : 3);
      }
      actualizarUI(estado.isESP32Online);
    });
  }

  if (selCiclo) {
    selCiclo.addEventListener("change", (e) => {
      estado.minutos = parseInt(e.target.value, 10);
      estado.segRestantes = estado.minutos * 60;
      window.ModoPruebaService.guardarConfiguraciones();
      if (estado.activo) {
        window.ModoPruebaService.iniciarCicloMedidor(medidorId, suministroCodigo, e.target.value);
      }
    });
  }

  window.addEventListener("tick_modo_prueba", (e) => {
    if (e.detail.medidorId === medidorId && countdown) {
      const m = Math.floor(e.detail.segRestantes / 60);
      const s = e.detail.segRestantes % 60;
      countdown.textContent = `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    }
  });

  // Iniciar monitoreo continuo para este medidor
  window.ModoPruebaService.iniciarMonitoreoConectividad([{ id: medidorId }], (mId, isOnline) => {
    actualizarUI(isOnline);
  });
}

// Cargar últimas lecturas
async function loadRecentReadings(suministroCodigo) {
  try {
    const { data: lecturas, error } = await supabaseClient
      .from("lecturas")
      .select("voltaje, corriente, potencia, energia_kwh_acumulada, created_at, usuario_a")
      .eq("suministro_codigo", suministroCodigo)
      .order("created_at", { ascending: false })
      .limit(15);

    if (error) throw error;

    if (lecturas && lecturas.length > 0) {
      const latest = lecturas[0];
      updateLiveCards(latest);

      // Solo poner en ONLINE si la última lectura física es estrictamente reciente (menos de 90 segundos)
      if (latest.usuario_a === null || latest.usuario_a === undefined) {
        const t = new Date(latest.created_at).getTime();
        const diffSeg = (Date.now() - t) / 1000;
        const isOnline = diffSeg >= 0 && diffSeg <= 90;

        if (window.ModoPruebaService && currentMedidorId) {
          window.ModoPruebaService.obtenerEstado(currentMedidorId).isESP32Online = isOnline;
        }
        if (typeof window.actualizarUIConexionCliente === "function") {
          window.actualizarUIConexionCliente(isOnline);
        }
      }

      const ordered = [...lecturas].reverse();
      chartInstance.data.labels = ordered.map(l => {
        return typeof BoliviaTime !== 'undefined' ? BoliviaTime.formatTime(l.created_at) : new Date(l.created_at).toLocaleTimeString('es-BO', { timeZone: 'America/La_Paz' });
      });
      chartInstance.data.datasets[0].data = ordered.map(l => l.potencia || 0);
      chartInstance.data.datasets[1].data = ordered.map(l => l.voltaje || 0);
      chartInstance.update();
    }
  } catch (err) {
    console.warn("No se pudieron cargar lecturas históricas:", err);
  }
}

// Actualizar valores en pantalla
function updateLiveCards(data) {
  if (data.voltaje !== undefined && data.voltaje !== null) {
    document.getElementById("liveVoltaje").textContent = Number(data.voltaje).toFixed(1);
  }
  if (data.corriente !== undefined && data.corriente !== null) {
    document.getElementById("liveCorriente").textContent = Number(data.corriente).toFixed(2);
  }
  if (data.potencia !== undefined && data.potencia !== null) {
    document.getElementById("livePotencia").textContent = Number(data.potencia).toFixed(1);
  }
  if (data.energia_kwh_acumulada !== undefined && data.energia_kwh_acumulada !== null) {
    document.getElementById("liveEnergia").textContent = Number(data.energia_kwh_acumulada).toFixed(3);
  }
}

// Escuchar cambios en vivo con Supabase Realtime
function subscribeToLiveReadings(suministroCodigo) {
  try {
    supabaseClient
      .channel('public:lecturas')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'lecturas',
          filter: `suministro_codigo=eq.${suministroCodigo}`
        },
        (payload) => {
          const nuevaLectura = payload.new;
          updateLiveCards(nuevaLectura);

          // Si llega una lectura en tiempo real del ESP32 físico
          if (nuevaLectura.usuario_a === null || nuevaLectura.usuario_a === undefined) {
            if (window.ModoPruebaService && currentMedidorId) {
              const est = window.ModoPruebaService.obtenerEstado(currentMedidorId);
              est.isESP32Online = true;
              if (est.activo) {
                window.ModoPruebaService.detenerCicloMedidor(currentMedidorId);
              }
            }
            if (typeof window.actualizarUIConexionCliente === "function") {
              window.actualizarUIConexionCliente(true);
            }
          }

          const timeLabel = typeof BoliviaTime !== 'undefined' 
            ? BoliviaTime.formatTime(nuevaLectura.created_at || Date.now()) 
            : new Date(nuevaLectura.created_at || Date.now()).toLocaleTimeString('es-BO', { timeZone: 'America/La_Paz' });
          
          chartInstance.data.labels.push(timeLabel);
          chartInstance.data.datasets[0].data.push(nuevaLectura.potencia || 0);
          chartInstance.data.datasets[1].data.push(nuevaLectura.voltaje || 0);

          if (chartInstance.data.labels.length > 20) {
            chartInstance.data.labels.shift();
            chartInstance.data.datasets[0].data.shift();
            chartInstance.data.datasets[1].data.shift();
          }
          chartInstance.update();
        }
      )
      .subscribe();
  } catch (e) {
    console.warn("Supabase Realtime no disponible en este canal:", e);
  }
}

// Cargar Facturas
async function loadFacturas(suministroCodigo) {
  const tbody = document.getElementById("facturasTableBody");
  try {
    const { data: facturas, error } = await supabaseClient
      .from("facturas")
      .select("*")
      .eq("suministro_codigo", suministroCodigo)
      .order("created_at", { ascending: false });

    if (error) throw error;

    if (!facturas || facturas.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" class="text-center py-6 text-slate-400">No hay facturas registradas aún.</td></tr>`;
      return;
    }

    const vigente = facturas[0];
    document.getElementById("facNumero").textContent = vigente.numero_factura;
    document.getElementById("facPeriodo").textContent = `${vigente.periodo_inicio} al ${vigente.periodo_fin}`;
    document.getElementById("facConsumo").textContent = `${Number(vigente.consumo_kwh).toFixed(2)} kWh`;
    document.getElementById("facVencimiento").textContent = vigente.fecha_vencimiento || "A convenir";
    document.getElementById("facTotal").textContent = `Bs. ${Number(vigente.total_a_pagar_bs).toFixed(2)}`;
    
    facturaActualParaPago = {
      numero: vigente.numero_factura,
      monto: `Bs. ${Number(vigente.total_a_pagar_bs).toFixed(2)}`
    };

    const badge = document.getElementById("facturaEstadoBadge");
    badge.textContent = vigente.estado;
    if (vigente.estado === "PAGADA") {
      badge.className = "badge badge-success";
      document.getElementById("btnPagarFactura").classList.add("hidden");
    } else {
      badge.className = "badge badge-yellow";
      document.getElementById("btnPagarFactura").classList.remove("hidden");
    }

    // Llenar tabla
    tbody.innerHTML = facturas.map(f => {
      const isPagada = f.estado === "PAGADA";
      const statusBadge = isPagada 
        ? `<span class="badge badge-success">Pagada</span>` 
        : `<span class="badge badge-yellow">Pendiente</span>`;

      return `
        <tr>
          <td class="font-mono font-bold text-slate-900">${f.numero_factura}</td>
          <td class="text-xs text-slate-600">${f.periodo_inicio} / ${f.periodo_fin}</td>
          <td class="font-bold text-amber-700">${Number(f.consumo_kwh).toFixed(2)} kWh</td>
          <td class="font-extrabold text-slate-900">Bs. ${Number(f.total_a_pagar_bs).toFixed(2)}</td>
          <td>${statusBadge}</td>
          <td class="text-xs text-slate-500">${typeof BoliviaTime !== 'undefined' ? BoliviaTime.formatDate(f.fecha_emision) : new Date(f.fecha_emision).toLocaleDateString('es-BO', { timeZone: 'America/La_Paz' })}</td>
          <td>
            <div class="flex items-center gap-1.5">
              ${!isPagada 
                ? `<button onclick="abrirPasarelaQR('${f.numero_factura}', 'Bs. ${f.total_a_pagar_bs}')" class="text-xs bg-yellow-400 hover:bg-yellow-500 text-black px-2.5 py-1 rounded font-bold transition flex items-center gap-1 shadow-sm">
                     <i data-lucide="qr-code" class="w-3.5 h-3.5"></i> Pagar QR
                   </button>`
                : `<span class="text-xs text-emerald-600 font-bold flex items-center gap-1"><i data-lucide="check" class="w-3.5 h-3.5"></i> Al día</span>`
              }
              <button onclick="window.MailModule && window.MailModule.abrirModalFactura('${f.numero_factura}')" class="text-xs bg-slate-100 hover:bg-slate-200 text-slate-800 px-2 py-1 rounded font-bold transition flex items-center gap-1 border border-slate-300 shadow-sm" title="Enviar copia a mi correo">
                <i data-lucide="mail" class="w-3.5 h-3.5 text-amber-600"></i> Correo
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join("");

    lucide.createIcons();

  } catch (err) {
    console.error("Error al cargar facturas:", err);
    tbody.innerHTML = `<tr><td colspan="7" class="text-center py-6 text-red-500">Error al consultar facturas.</td></tr>`;
  }
}

// ======================================================
// CONFIGURACIÓN DE PASARELA DE PAGOS QR
// ======================================================
function setupPasarelaPago() {
  const modal = document.getElementById("modalPasarelaPago");
  const btnAbrir = document.getElementById("btnPagarFactura");
  const btnCerrar = document.getElementById("btnCloseModalPago");
  const btnCancelar = document.getElementById("btnCancelarPagoQR");
  const btnConfirmar = document.getElementById("btnConfirmarPagoQR");

  btnAbrir.addEventListener("click", () => {
    abrirPasarelaQR(facturaActualParaPago.numero, facturaActualParaPago.monto);
  });

  const cerrarModal = () => {
    modal.classList.add("hidden");
    modal.classList.remove("flex");
  };

  btnCerrar.addEventListener("click", cerrarModal);
  btnCancelar.addEventListener("click", cerrarModal);
  modal.addEventListener("click", (e) => {
    if (e.target === modal) cerrarModal();
  });

  btnConfirmar.addEventListener("click", () => {
    // Redirigir a la confirmación de pago
    window.location.href = `pago-confirmado.html?factura=${encodeURIComponent(facturaActualParaPago.numero)}&monto=${encodeURIComponent(facturaActualParaPago.monto)}`;
  });
}

// Función global para abrir el QR con datos dinámicos
window.abrirPasarelaQR = function(facturaNum, montoTotal) {
  facturaActualParaPago = { numero: facturaNum, monto: montoTotal };
  const modal = document.getElementById("modalPasarelaPago");
  document.getElementById("qrMontoDisplay").textContent = montoTotal;
  document.getElementById("qrFacturaDisplay").textContent = facturaNum;

  // Generar QR dinámico usando la API de qrserver con datos bancarios simulados de Simple QR
  const qrData = `SIMPLE_QR|VATIO_IOT|FACTURA:${facturaNum}|MONTO:${montoTotal}|BANCO:BCP_BOLIVIA`;
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(qrData)}&margin=10`;
  document.getElementById("qrImage").src = qrUrl;

  modal.classList.remove("hidden");
  modal.classList.add("flex");
  lucide.createIcons();
};
