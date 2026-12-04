// Lógica de Administración VATIO IoT
document.addEventListener("DOMContentLoaded", async () => {
  const user = Session.checkAuth(["ADMIN"]);
  if (!user) return;

  document.getElementById("adminName").textContent = `${user.nombres} - ${user.username}`;
  document.getElementById("btnAdminLogout").addEventListener("click", () => Session.logout());

  setupTabs();
  setupAdminNotificaciones();

  await loadOverviewStats();
  await loadMedidoresTable();
  await loadGlobalReadings();
  await loadAdminFacturas();
  await loadAdminUsuarios();

  setupModalFactura();
  setupModalNuevoUsuario();
  setupFacturacionAutomatica();

  // Escuchar cuando el modo prueba de cualquier medidor emite una factura
  window.addEventListener("factura_simulada_creada", async () => {
    await loadAdminFacturas();
    await loadOverviewStats();
    await loadGlobalReadings();
  });

  // Botón "Nuevo Medidor" en pestaña de medidores abre el asistente de vinculación completa
  const btnMedidor = document.getElementById("btnNuevoMedidorDirecto");
  if (btnMedidor) {
    btnMedidor.addEventListener("click", () => {
      abrirModalNuevoUsuario();
    });
  }
});

// ======================================================
// PESTAÑAS
// ======================================================
function setupTabs() {
  const tabMed = document.getElementById("tabMedidores");
  const tabFac = document.getElementById("tabFacturacion");
  const tabUsu = document.getElementById("tabUsuarios");
  const tabRep = document.getElementById("tabReportes");
  const secMed = document.getElementById("sectionMedidores");
  const secFac = document.getElementById("sectionFacturacion");
  const secUsu = document.getElementById("sectionUsuarios");
  const secRep = document.getElementById("sectionReportes");

  const tabs = [tabMed, tabFac, tabUsu, tabRep].filter(Boolean);
  const secs = [secMed, secFac, secUsu, secRep].filter(Boolean);

  function setActiveTab(activeBtn, activeSec) {
    tabs.forEach(t => {
      t.className = "pb-3 text-slate-700 hover:text-slate-950 flex items-center gap-2 border-b-4 border-transparent transition whitespace-nowrap";
    });
    activeBtn.className = "pb-3 text-amber-700 border-b-4 border-amber-500 flex items-center gap-2 font-black transition whitespace-nowrap";
    secs.forEach(s => s.classList.add("hidden"));
    activeSec.classList.remove("hidden");

    if (activeBtn === tabRep && window.ReportesModule) {
      window.ReportesModule.renderizarVistaCompleta();
    }
  }

  if (tabMed && secMed) tabMed.addEventListener("click", () => setActiveTab(tabMed, secMed));
  if (tabFac && secFac) tabFac.addEventListener("click", () => setActiveTab(tabFac, secFac));
  if (tabUsu && secUsu) tabUsu.addEventListener("click", () => setActiveTab(tabUsu, secUsu));
  if (tabRep && secRep) tabRep.addEventListener("click", () => setActiveTab(tabRep, secRep));
}

// ======================================================
// ESTADÍSTICAS GENERALES
// ======================================================
async function loadOverviewStats() {
  try {
    const { count: medidoresCount } = await supabaseClient.from("medidores").select("*", { count: "exact", head: true });
    const { count: sumCount }       = await supabaseClient.from("suministros").select("*", { count: "exact", head: true });
    const { count: facCount }       = await supabaseClient.from("facturas").select("*", { count: "exact", head: true }).eq("estado", "PENDIENTE");
    document.getElementById("totalMedidores").textContent          = medidoresCount || "0";
    document.getElementById("totalSuministros").textContent        = sumCount || "0";
    document.getElementById("totalFacturasPendientes").textContent = facCount || "0";
  } catch (e) {
    console.error("Error al cargar stats:", e);
  }
}

// ======================================================
// TABLA DE MEDIDORES CON CONTROL INDEPENDIENTE DE PRUEBA
// ======================================================
let listaMedidoresActual = [];

async function loadMedidoresTable() {
  const tbody = document.getElementById("medidoresTableBody");
  try {
    const { data: medidores, error } = await supabaseClient
      .from("medidores")
      .select("id, nro_serie, marca, modelo, estado, suministro_codigo, suministros(estado)");

    if (error) throw error;

    if (!medidores || medidores.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" class="text-center py-6 text-slate-500 font-medium">No se encontraron medidores.</td></tr>`;
      return;
    }

    listaMedidoresActual = medidores;

    // Renderizar filas con estado de hardware y controles de simulación
    tbody.innerHTML = medidores.map(m => {
      const estadoSim = window.ModoPruebaService ? window.ModoPruebaService.obtenerEstado(m.id) : { activo: false, minutos: 3, isESP32Online: false };
      const isOnline = estadoSim.isESP32Online;

      const badgeHardware = isOnline
        ? `<span id="hwBadge_${m.id}" class="badge badge-success flex items-center gap-1 w-max">
             <span class="w-2 h-2 rounded-full bg-emerald-500 animate-ping"></span> ONLINE
           </span>`
        : `<span id="hwBadge_${m.id}" class="badge badge-zinc text-slate-700 flex items-center gap-1 w-max">
             <span class="w-2 h-2 rounded-full bg-slate-400"></span> OFFLINE
           </span>`;

      // Si está ONLINE con ESP32 físico, el modo prueba se deshabilita por completo
      const disabledAttr = isOnline ? "disabled" : "";
      const disabledClass = isOnline ? "opacity-40 cursor-not-allowed" : "";

      return `
        <tr id="rowMedidor_${m.id}">
          <td class="font-mono font-black text-amber-700">${m.id}</td>
          <td class="font-mono font-black text-slate-950">${m.suministro_codigo}</td>
          <td>${badgeHardware}</td>
          <td class="text-xs font-bold text-slate-800">${m.marca || "VATIO"} / ${m.modelo || "IOT-V1"}</td>
          <td>
            <div class="flex items-center gap-2 ${disabledClass}">
              <select 
                id="selectCiclo_${m.id}" 
                ${disabledAttr}
                onchange="cambiarCicloIndividual('${m.id}', this.value)"
                class="text-xs font-bold bg-white border border-slate-300 rounded px-2 py-1 text-slate-900 outline-none"
              >
                <option value="1" ${estadoSim.minutos === 1 ? "selected" : ""}>1 minuto</option>
                <option value="2" ${estadoSim.minutos === 2 ? "selected" : ""}>2 minutos</option>
                <option value="3" ${estadoSim.minutos === 3 ? "selected" : ""}>3 minutos</option>
              </select>
              <span id="countdown_${m.id}" class="font-mono text-xs font-black text-amber-800 min-w-[40px]">
                ${estadoSim.activo ? formatearSegundos(estadoSim.segRestantes) : "--:--"}
              </span>
            </div>
          </td>
          <td>
            ${isOnline 
              ? `<span class="text-xs font-bold text-slate-500 italic">Enlace activo</span>`
              : (estadoSim.activo
                  ? `<button onclick="toggleModoPrueba('${m.id}', '${m.suministro_codigo}')" class="btn-danger text-xs py-1 px-3 flex items-center gap-1">
                       <i data-lucide="square" class="w-3.5 h-3.5"></i> Detener
                     </button>`
                  : `<button onclick="toggleModoPrueba('${m.id}', '${m.suministro_codigo}')" class="btn-yellow text-xs py-1 px-3 flex items-center gap-1">
                       <i data-lucide="play" class="w-3.5 h-3.5"></i> Iniciar
                     </button>`
                )
            }
          </td>
        </tr>`;
    }).join("");

    lucide.createIcons();

    // Iniciar o actualizar monitoreo de conectividad de los medidores
    if (window.ModoPruebaService) {
      window.ModoPruebaService.iniciarMonitoreoConectividad(medidores, (medId, isOnline, estado) => {
        actualizarFilaMedidor(medId, isOnline, estado);
      });
    }

  } catch (e) {
    console.error("Error al cargar medidores:", e);
    tbody.innerHTML = `<tr><td colspan="6" class="text-center py-6 text-red-600 font-bold">Error al consultar medidores.</td></tr>`;
  }
}

function formatearSegundos(s) {
  if (s === undefined || s === null) return "--:--";
  const m = Math.floor(s / 60);
  const seg = s % 60;
  return `${String(m).padStart(2, "0")}:${String(seg).padStart(2, "0")}`;
}

window.cambiarCicloIndividual = function(medidorId, minutos) {
  if (!window.ModoPruebaService) return;
  const estado = window.ModoPruebaService.obtenerEstado(medidorId);
  estado.minutos = parseInt(minutos, 10);
  estado.segRestantes = estado.minutos * 60;
  window.ModoPruebaService.guardarConfiguraciones();

  // Si ya estaba activo, reiniciar el timer con los nuevos minutos
  if (estado.activo) {
    const medObj = listaMedidoresActual.find(m => m.id === medidorId);
    if (medObj) {
      window.ModoPruebaService.iniciarCicloMedidor(medidorId, medObj.suministro_codigo, minutos);
    }
  }
};

window.toggleModoPrueba = function(medidorId, suministroCodigo) {
  if (!window.ModoPruebaService) return;
  const estado = window.ModoPruebaService.obtenerEstado(medidorId);
  const selMin = document.getElementById(`selectCiclo_${medidorId}`);
  const minutos = selMin ? parseInt(selMin.value, 10) : estado.minutos;

  if (estado.activo) {
    window.ModoPruebaService.detenerCicloMedidor(medidorId);
  } else {
    window.ModoPruebaService.iniciarCicloMedidor(medidorId, suministroCodigo, minutos);
  }
  loadMedidoresTable();
};

function actualizarFilaMedidor(medidorId, isOnline, estado) {
  const hwBadge = document.getElementById(`hwBadge_${medidorId}`);
  if (hwBadge) {
    hwBadge.className = isOnline 
      ? "badge badge-success flex items-center gap-1 w-max"
      : "badge badge-zinc text-slate-700 flex items-center gap-1 w-max";
    hwBadge.innerHTML = isOnline 
      ? `<span class="w-2 h-2 rounded-full bg-emerald-500 animate-ping"></span> ONLINE`
      : `<span class="w-2 h-2 rounded-full bg-slate-400"></span> OFFLINE`;
  }

  const sel = document.getElementById(`selectCiclo_${medidorId}`);
  const parentDiv = sel ? sel.parentElement : null;
  const row = document.getElementById(`rowMedidor_${medidorId}`);
  const cellAction = row ? row.children[5] : null;

  if (isOnline) {
    if (sel) sel.disabled = true;
    if (parentDiv) parentDiv.classList.add("opacity-40", "cursor-not-allowed");
    if (cellAction) {
      cellAction.innerHTML = `<span class="text-xs font-bold text-slate-500 italic">Enlace activo</span>`;
    }
  } else {
    if (sel) sel.disabled = false;
    if (parentDiv) parentDiv.classList.remove("opacity-40", "cursor-not-allowed");
    if (cellAction) {
      const medObj = (typeof listaMedidoresActual !== 'undefined' && listaMedidoresActual) 
        ? listaMedidoresActual.find(m => m.id === medidorId) 
        : null;
      const sumCode = medObj ? medObj.suministro_codigo : "";
      if (estado && estado.activo) {
        cellAction.innerHTML = `<button onclick="toggleModoPrueba('${medidorId}', '${sumCode}')" class="btn-danger text-xs py-1 px-3 flex items-center gap-1">
          <i data-lucide="square" class="w-3.5 h-3.5"></i> Detener Prueba
        </button>`;
      } else {
        cellAction.innerHTML = `<button onclick="toggleModoPrueba('${medidorId}', '${sumCode}')" class="btn-yellow text-xs py-1 px-3 flex items-center gap-1">
          <i data-lucide="play" class="w-3.5 h-3.5"></i> Iniciar Prueba
        </button>`;
      }
      if (window.lucide && lucide.createIcons) lucide.createIcons();
    }
  }
}

// Escuchar evento de cuenta regresiva por medidor
window.addEventListener("tick_modo_prueba", (e) => {
  const cd = document.getElementById(`countdown_${e.detail.medidorId}`);
  if (cd) {
    cd.textContent = formatearSegundos(e.detail.segRestantes);
  }
});

// ======================================================
// TELEMETRÍA GLOBAL
// ======================================================
async function loadGlobalReadings() {
  const tbody = document.getElementById("globalReadingsTableBody");
  try {
    const { data: lecturas, error } = await supabaseClient
      .from("lecturas")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(10);

    if (error) throw error;

    if (!lecturas || lecturas.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" class="text-center py-6 text-slate-500 font-medium">Sin lecturas reportadas.</td></tr>`;
      return;
    }

    tbody.innerHTML = lecturas.map(l => `
      <tr>
        <td class="text-xs text-slate-700 font-semibold">${typeof BoliviaTime !== 'undefined' ? BoliviaTime.formatDateTime(l.created_at) : new Date(l.created_at).toLocaleString('es-BO', { timeZone: 'America/La_Paz' })}</td>
        <td class="font-mono text-amber-700 font-black">${l.medidor_id}</td>
        <td class="font-mono text-slate-950 font-bold">${l.suministro_codigo}</td>
        <td class="text-slate-950 font-bold">${Number(l.voltaje || 0).toFixed(1)} V</td>
        <td class="text-slate-950 font-bold">${Number(l.corriente || 0).toFixed(2)} A</td>
        <td class="text-amber-800 font-black">${Number(l.potencia || 0).toFixed(1)} W</td>
        <td class="font-mono text-slate-950 font-bold">${Number(l.energia_kwh_acumulada || 0).toFixed(3)} kWh</td>
      </tr>`).join("");
  } catch (e) {
    console.error("Error al cargar telemetría:", e);
    tbody.innerHTML = `<tr><td colspan="7" class="text-center py-6 text-red-600 font-bold">Error al cargar telemetría.</td></tr>`;
  }
}

// ======================================================
// FACTURAS ADMIN
// ======================================================
async function loadAdminFacturas() {
  const tbody = document.getElementById("adminFacturasTableBody");
  try {
    const { data: facturas, error } = await supabaseClient
      .from("facturas")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw error;

    if (!facturas || facturas.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" class="text-center py-6 text-slate-500 font-medium">No hay facturas registradas.</td></tr>`;
      return;
    }

    tbody.innerHTML = facturas.map(f => `
      <tr>
        <td class="font-mono font-black text-amber-700">${f.numero_factura}</td>
        <td class="font-mono font-bold text-slate-950">${f.suministro_codigo}</td>
        <td class="text-xs font-semibold text-slate-700">${f.periodo_inicio} / ${f.periodo_fin}</td>
        <td class="font-bold text-slate-950">${Number(f.consumo_kwh).toFixed(2)} kWh</td>
        <td class="font-black text-slate-950">Bs. ${Number(f.total_a_pagar_bs).toFixed(2)}</td>
        <td><span class="badge ${f.estado === "PAGADA" ? "badge-success" : "badge-yellow"}">${f.estado}</span></td>
        <td>
          <div class="flex items-center gap-1.5 flex-wrap">
            <button onclick="window.MailModule && window.MailModule.abrirModalFactura('${f.numero_factura}')" class="text-xs bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold px-2 py-1 rounded flex items-center gap-1 shadow-sm" title="Enviar Factura por Correo">
              <i data-lucide="mail" class="w-3.5 h-3.5"></i> Correo
            </button>
            ${f.estado !== "PAGADA"
              ? `<button onclick="window.MailModule && window.MailModule.abrirModalRecordatorio('${f.numero_factura}')" class="text-xs bg-red-100 hover:bg-red-200 text-red-900 font-bold px-2 py-1 rounded flex items-center gap-1 shadow-sm" title="Enviar Recordatorio de Deuda">
                   <i data-lucide="bell-ring" class="w-3.5 h-3.5"></i> Recordatorio
                 </button>
                 <button onclick="marcarFacturaPagada(${f.id})" class="text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-black px-2 py-1 rounded shadow-sm">
                   Pagar
                 </button>`
              : `<span class="text-xs text-emerald-700 font-black">Liquidada</span>`
            }
          </div>
        </td>
      </tr>`).join("");
    lucide.createIcons();
  } catch (e) {
    console.error("Error cargando facturas admin:", e);
  }
}

window.marcarFacturaPagada = async function (id) {
  if (!confirm("¿Marcar factura como PAGADA?")) return;
  try {
    const { error } = await supabaseClient.from("facturas").update({ estado: "PAGADA" }).eq("id", id);
    if (error) throw error;
    alert("Factura marcada como pagada.");
    await loadAdminFacturas();
    await loadOverviewStats();
  } catch (e) {
    alert("Error: " + e.message);
  }
};

// ======================================================
// TABLA DE USUARIOS
// ======================================================
async function loadAdminUsuarios() {
  const tbody = document.getElementById("adminUsuariosTableBody");
  try {
    const { data: usuarios, error } = await supabaseClient
      .from("usuarios")
      .select("id, nombres, apellidos, ci, username, rol_codigo, estado")
      .order("id", { ascending: true });

    if (error) throw error;

    tbody.innerHTML = (usuarios || []).map(u => `
      <tr>
        <td class="text-slate-500 font-mono font-bold">${u.id}</td>
        <td class="font-bold text-slate-950">${u.nombres} ${u.apellidos}</td>
        <td class="font-mono font-semibold text-slate-800">${u.ci || "--"}</td>
        <td class="text-amber-800 font-mono font-bold">${u.username}</td>
        <td><span class="badge ${u.rol_codigo === "ADMIN" ? "badge-yellow" : "badge-zinc"}">${u.rol_codigo}</span></td>
        <td><span class="badge badge-success">${u.estado}</span></td>
      </tr>`).join("");
  } catch (e) {
    console.error("Error cargando usuarios:", e);
  }
}

// ======================================================
// MODAL: EMITIR FACTURA MANUAL
// ======================================================
function setupModalFactura() {
  const modal    = document.getElementById("modalFactura");
  const btnOpen  = document.getElementById("btnNuevaFacturaModal");
  const btnClose = document.getElementById("btnCloseModalFac");
  const btnCancel= document.getElementById("btnCancelFac");
  const form     = document.getElementById("formCrearFactura");

  btnOpen.addEventListener("click", () => { modal.style.display = "flex"; });
  const closeModal = () => { modal.style.display = "none"; };
  btnClose.addEventListener("click", closeModal);
  btnCancel.addEventListener("click", closeModal);
  modal.addEventListener("click", e => { if (e.target === modal) closeModal(); });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const suministro = document.getElementById("facSuministroInput").value.trim();
    const pInicio    = document.getElementById("facInicioInput").value;
    const pFin       = document.getElementById("facFinInput").value;
    const consumo    = parseFloat(document.getElementById("facConsumoInput").value);
    const tarifaCod  = document.getElementById("facTarifaSelect").value;

    const { data: sumCheck } = await supabaseClient.from("suministros").select("codigo").eq("codigo", suministro).maybeSingle();
    if (!sumCheck) {
      alert("El suministro ingresado no existe en el sistema.");
      return;
    }

    const total      = (consumo * 0.85) + 15.00 + 5.00;
    const nroFactura = "FAC-" + Math.floor(100000 + Math.random() * 900000);

    try {
      const { error } = await supabaseClient.from("facturas").insert([{
        numero_factura: nroFactura,
        suministro_codigo: suministro,
        tarifa_codigo: tarifaCod,
        periodo_inicio: pInicio,
        periodo_fin: pFin,
        consumo_kwh: consumo,
        total_a_pagar_bs: total,
        estado: "PENDIENTE"
      }]);
      if (error) throw error;
      alert(`Factura ${nroFactura} emitida por Bs. ${total.toFixed(2)}`);
      closeModal();
      form.reset();
      await loadAdminFacturas();
      await loadOverviewStats();
    } catch (err) {
      alert("Error al emitir factura: " + err.message);
    }
  });
}

// ======================================================
// FACTURACIÓN AUTOMÁTICA MENSUAL (RPC / TRIGGER MANUAL)
// ======================================================
function setupFacturacionAutomatica() {
  const btn = document.getElementById("btnEjecutarFacturacionAuto");

  // Botón Masivo: Enviar Facturas Electrónicas por Correo
  const btnEnvMasivo = document.getElementById("btnEnviarFacturasMasivas");
  if (btnEnvMasivo) {
    btnEnvMasivo.addEventListener("click", () => {
      if (window.MailModule) window.MailModule.enviarFacturasMasivas();
    });
  }

  // Botón Masivo: Enviar Recordatorios de Pago a Suministros con Deuda
  const btnNotifDeuda = document.getElementById("btnNotificarRecordatorios");
  if (btnNotifDeuda) {
    btnNotifDeuda.addEventListener("click", () => {
      if (window.MailModule) window.MailModule.enviarRecordatoriosMasivos();
    });
  }


  if (!btn) return;

  btn.addEventListener("click", async () => {
    const confirmMsg = "Esto generará automáticamente las facturas de todos los suministros activos correspondientes al mes anterior.\n\n¿Deseas continuar?";
    if (!confirm(confirmMsg)) return;

    btn.disabled = true;
    btn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i> Generando facturas...`;

    try {
      // Intentar llamar a la función RPC en Supabase
      const { data, error } = await supabaseClient.rpc("generar_facturas_mensuales");

      if (error) {
        // Si no está instalada la función RPC, ejecutar la lógica cliente como fallback
        console.warn("RPC no disponible, ejecutando generación por cliente:", error.message);
        await ejecutarFacturacionFallback();
      } else {
        alert(`Facturación Automática completada con éxito:\n\nFacturas creadas: ${data.facturas_creadas || 0}\nOmitidas (ya existían): ${data.facturas_omitidas_ya_existian || 0}`);
      }

      await loadAdminFacturas();
      await loadOverviewStats();

      // Preguntar si desea enviar las facturas automáticamente por correo a los clientes
      if (window.MailModule && confirm("¿Deseas enviar las facturas electrónicas recién emitidas por correo a los usuarios ahora?")) {
        window.MailModule.enviarFacturasMasivas();
      }

    } catch (err) {
      console.error(err);
      alert("Error al generar facturación automática: " + err.message);
    } finally {
      btn.disabled = false;
      btn.innerHTML = `<i data-lucide="play-circle" class="w-4 h-4 text-amber-600"></i> Ejecutar Facturación`;
      lucide.createIcons();
    }
  });
}

// Fallback cliente si la función RPC aún no fue ejecutada en Supabase SQL Editor
async function ejecutarFacturacionFallback() {
  const hoy = new Date();
  const primerDiaMesActual = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
  const ultimoDiaMesAnterior = new Date(primerDiaMesActual - 1);
  const primerDiaMesAnterior = new Date(ultimoDiaMesAnterior.getFullYear(), ultimoDiaMesAnterior.getMonth(), 1);

  const pInicio = primerDiaMesAnterior.toISOString().split("T")[0];
  const pFin = ultimoDiaMesAnterior.toISOString().split("T")[0];
  const vencimiento = new Date(Date.now() + 15 * 86400000).toISOString().split("T")[0];

  const { data: suministros } = await supabaseClient.from("suministros").select("codigo").eq("estado", "ACTIVO");
  if (!suministros || suministros.length === 0) return;

  let creadas = 0;
  for (const s of suministros) {
    const { data: facExiste } = await supabaseClient
      .from("facturas")
      .select("id")
      .eq("suministro_codigo", s.codigo)
      .eq("periodo_inicio", pInicio)
      .maybeSingle();

    if (facExiste) continue;

    // Obtener última lectura del suministro
    const { data: lecturas } = await supabaseClient
      .from("lecturas")
      .select("energia_kwh_acumulada")
      .eq("suministro_codigo", s.codigo)
      .order("created_at", { ascending: false })
      .limit(1);

    const consumo = lecturas && lecturas.length > 0 ? (lecturas[0].energia_kwh_acumulada || 0) : 0;
    const total = (consumo * 0.85) + 15.00 + 5.00;
    const nroFac = `FAC-${ultimoDiaMesAnterior.getFullYear()}${String(ultimoDiaMesAnterior.getMonth() + 1).padStart(2, "0")}-${s.codigo}`;

    await supabaseClient.from("facturas").insert([{
      numero_factura: nroFac,
      suministro_codigo: s.codigo,
      tarifa_codigo: "RES-01",
      periodo_inicio: pInicio,
      periodo_fin: pFin,
      consumo_kwh: consumo,
      total_a_pagar_bs: total,
      estado: "PENDIENTE",
      fecha_vencimiento: vencimiento
    }]);

    creadas++;
  }

  alert(`Facturación mensual generada:\n${creadas} facturas emitidas para el periodo ${pInicio} al ${pFin}.`);
}

// ======================================================
// MODAL: ASISTENTE DE CLIENTE EN 4 MÓDULOS
// Módulo 1: Usuario -> Módulo 2: Vivienda -> Módulo 3: Suministro -> Módulo 4: Confirmar
// ======================================================
function setupModalNuevoUsuario() {
  const modal     = document.getElementById("modalNuevoUsuario");
  const btnOpen   = document.getElementById("btnNuevoUsuarioModal");
  const btnClose  = document.getElementById("btnCloseModalUsu");
  const form      = document.getElementById("formNuevoUsuario");
  const alertBox  = document.getElementById("usuAlertBox");

  // Pasos y Tabs
  const modPaso1 = document.getElementById("moduloPaso1");
  const modPaso2 = document.getElementById("moduloPaso2");
  const modPaso3 = document.getElementById("moduloPaso3");
  const modPaso4 = document.getElementById("moduloPaso4");

  const tab1 = document.getElementById("stepTab1");
  const tab2 = document.getElementById("stepTab2");
  const tab3 = document.getElementById("stepTab3");
  const tab4 = document.getElementById("stepTab4");

  window.abrirModalNuevoUsuario = () => {
    modal.style.display = "flex";
    form.reset();
    hideAllFieldErrors();
    alertBox.classList.add("hidden");
    irAlPaso(1);
    lucide.createIcons();
  };

  const closeModal = () => { modal.style.display = "none"; };

  btnOpen.addEventListener("click", window.abrirModalNuevoUsuario);
  btnClose.addEventListener("click", closeModal);
  modal.addEventListener("click", e => { if (e.target === modal) closeModal(); });

  function irAlPaso(paso) {
    [modPaso1, modPaso2, modPaso3, modPaso4].forEach(m => m.classList.add("hidden"));
    [tab1, tab2, tab3, tab4].forEach(t => {
      t.className = "py-2 px-1 rounded-lg bg-slate-100 text-slate-600 border border-slate-300 transition font-bold";
    });

    if (paso === 1) {
      modPaso1.classList.remove("hidden");
      tab1.className = "py-2 px-1 rounded-lg bg-yellow-400 text-black border-2 border-yellow-500 shadow-sm transition font-black";
    } else if (paso === 2) {
      modPaso2.classList.remove("hidden");
      tab2.className = "py-2 px-1 rounded-lg bg-yellow-400 text-black border-2 border-yellow-500 shadow-sm transition font-black";
    } else if (paso === 3) {
      modPaso3.classList.remove("hidden");
      tab3.className = "py-2 px-1 rounded-lg bg-yellow-400 text-black border-2 border-yellow-500 shadow-sm transition font-black";
    } else if (paso === 4) {
      cargarResumenModulo4();
      modPaso4.classList.remove("hidden");
      tab4.className = "py-2 px-1 rounded-lg bg-yellow-400 text-black border-2 border-yellow-500 shadow-sm transition font-black";
    }
    lucide.createIcons();
  }

  // Navegación entre módulos con validación
  document.getElementById("btnIrPaso2").addEventListener("click", async () => {
    const nombres = document.getElementById("uNombres").value.trim();
    const apellidos = document.getElementById("uApellidos").value.trim();
    const ci = document.getElementById("uCI").value.trim();
    const username = document.getElementById("uUsername").value.trim();
    const pass = document.getElementById("uPassword").value;

    if (!nombres || !apellidos || !ci || !username || !pass) {
      showUsuAlert("Por favor completa los campos obligatorios del Módulo 1 de Usuario.", true);
      return;
    }
    if (pass.length < 6) {
      showUsuAlert("La contraseña debe tener al menos 6 caracteres.", true);
      return;
    }

    // Verificar duplicados CI y Username
    const [ciCheck, unCheck] = await Promise.all([
      supabaseClient.from("usuarios").select("ci").eq("ci", ci).maybeSingle(),
      supabaseClient.from("usuarios").select("username").eq("username", username).maybeSingle()
    ]);

    let err = false;
    if (ciCheck.data) { toggleFieldError("ciError", true); err = true; }
    if (unCheck.data) { toggleFieldError("usernameError", true); err = true; }

    if (err) {
      showUsuAlert("El CI o el Username ya están registrados en el sistema.", true);
      return;
    }

    alertBox.classList.add("hidden");
    irAlPaso(2);
  });

  document.getElementById("btnVolverPaso1").addEventListener("click", () => irAlPaso(1));

  document.getElementById("btnIrPaso3").addEventListener("click", () => {
    const calle = document.getElementById("vCalle").value.trim();
    if (!calle) {
      showUsuAlert("Por favor indica la calle de la vivienda.", true);
      return;
    }
    alertBox.classList.add("hidden");
    irAlPaso(3);
  });

  document.getElementById("btnVolverPaso2").addEventListener("click", () => irAlPaso(2));

  document.getElementById("btnIrPaso4").addEventListener("click", async () => {
    const sum = document.getElementById("sSuministro").value.trim();
    const med = document.getElementById("mMedidorId").value.trim();

    if (!sum || !med) {
      showUsuAlert("Por favor ingresa el Código de Suministro y el ID del Medidor.", true);
      return;
    }

    // Verificar duplicados Suministro y Medidor
    const [sumCheck, medCheck] = await Promise.all([
      supabaseClient.from("suministros").select("codigo").eq("codigo", sum).maybeSingle(),
      supabaseClient.from("medidores").select("id").eq("id", med).maybeSingle()
    ]);

    let err = false;
    if (sumCheck.data) { toggleFieldError("suministroError", true); err = true; }
    if (medCheck.data) { toggleFieldError("medidorError", true); err = true; }

    if (err) {
      showUsuAlert("El Suministro o el ID de Medidor ya están registrados.", true);
      return;
    }

    alertBox.classList.add("hidden");
    irAlPaso(4);
  });

  document.getElementById("btnVolverPaso3").addEventListener("click", () => irAlPaso(3));

  // Cargar datos en el Módulo 4 de Resumen
  function cargarResumenModulo4() {
    const n = document.getElementById("uNombres").value.trim();
    const a = document.getElementById("uApellidos").value.trim();
    document.getElementById("resNombre").textContent = `${n} ${a}`;
    document.getElementById("resCI").textContent = document.getElementById("uCI").value.trim();
    document.getElementById("resUsername").textContent = document.getElementById("uUsername").value.trim();
    document.getElementById("resTel").textContent = document.getElementById("uTelefono").value.trim() || "--";

    document.getElementById("resCalle").textContent = document.getElementById("vCalle").value.trim();
    document.getElementById("resZona").textContent = document.getElementById("vZona").value.trim() || "--";
    document.getElementById("resBarrio").textContent = document.getElementById("vBarrio").value.trim() || "--";
    document.getElementById("resPuerta").textContent = document.getElementById("vNroPuerta").value.trim() || "--";

    document.getElementById("resSuministro").textContent = document.getElementById("sSuministro").value.trim();
    document.getElementById("resMedidor").textContent = document.getElementById("mMedidorId").value.trim();
    document.getElementById("resSerie").textContent = document.getElementById("mNroSerie").value.trim() || "Automático";
    document.getElementById("resModelo").textContent = `${document.getElementById("mMarca").value.trim() || 'VATIO'} - ${document.getElementById("mModelo").value.trim() || 'IOT-V1'}`;
  }

  // SUBMIT FINAL: Guardado Atómico y Vinculación
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    alertBox.classList.add("hidden");

    const btnSubmit = document.getElementById("btnSubmitUsu");
    btnSubmit.disabled = true;
    btnSubmit.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i> Registrando Cliente...`;

    const nombres    = document.getElementById("uNombres").value.trim();
    const apellidos  = document.getElementById("uApellidos").value.trim();
    const ci         = document.getElementById("uCI").value.trim();
    const telefono   = document.getElementById("uTelefono").value.trim();
    const email      = document.getElementById("uEmail").value.trim();
    const username   = document.getElementById("uUsername").value.trim();
    const password   = document.getElementById("uPassword").value;
    const zona       = document.getElementById("vZona").value.trim();
    const barrio     = document.getElementById("vBarrio").value.trim();
    const calle      = document.getElementById("vCalle").value.trim();
    const nroPuerta  = document.getElementById("vNroPuerta").value.trim();
    const suministro = document.getElementById("sSuministro").value.trim();
    const medidorId  = document.getElementById("mMedidorId").value.trim();
    const nroSerie   = document.getElementById("mNroSerie").value.trim();
    const marca      = document.getElementById("mMarca").value.trim();
    const modelo     = document.getElementById("mModelo").value.trim();

    try {
      const adminUser = Session.getUser();

      // 1. Insertar USUARIO
      const { data: nuevoUsuario, error: errUsu } = await supabaseClient
        .from("usuarios")
        .insert([{
          rol_codigo:     "CLIENTE",
          ci:             ci,
          nombres:        nombres,
          apellidos:      apellidos,
          telefono:       telefono || null,
          email:          email || null,
          username:       username,
          password_hash:  password,
          estado:         "ACTIVO"
        }])
        .select("id")
        .single();

      if (errUsu) throw new Error("Error al crear usuario: " + errUsu.message);

      // 2. Insertar VIVIENDA
      const { data: nuevaVivienda, error: errViv } = await supabaseClient
        .from("viviendas")
        .insert([{
          usuario_id:    nuevoUsuario.id,
          zona:          zona || null,
          barrio:        barrio || null,
          calle:         calle,
          numero_puerta: nroPuerta || null,
          estado:        "ACTIVO",
          usuario_a:     adminUser?.id || null
        }])
        .select("id")
        .single();

      if (errViv) throw new Error("Error al crear vivienda: " + errViv.message);

      // 3. Insertar SUMINISTRO
      const { error: errSum } = await supabaseClient
        .from("suministros")
        .insert([{
          codigo:      suministro,
          vivienda_id: nuevaVivienda.id,
          estado:      "ACTIVO",
          usuario_a:   adminUser?.id || null
        }]);

      if (errSum) throw new Error("Error al crear suministro: " + errSum.message);

      // 4. Insertar MEDIDOR
      const { error: errMed } = await supabaseClient
        .from("medidores")
        .insert([{
          id:               medidorId,
          suministro_codigo:suministro,
          nro_serie:        nroSerie || null,
          marca:            marca || "VATIO",
          modelo:           modelo || "IOT-V1",
          estado:           "OPERATIVO",
          usuario_a:        adminUser?.id || null
        }]);

      if (errMed) throw new Error("Error al registrar medidor: " + errMed.message);

      showUsuAlert(`✅ Cliente "${nombres} ${apellidos}" registrado con éxito. Suministro: ${suministro} | Medidor: ${medidorId}`, false);

      await Promise.all([
        loadMedidoresTable(),
        loadAdminUsuarios(),
        loadOverviewStats()
      ]);

      setTimeout(() => {
        closeModal();
      }, 2000);

    } catch (err) {
      console.error(err);
      showUsuAlert("Error: " + err.message, true);
    } finally {
      btnSubmit.disabled = false;
      btnSubmit.innerHTML = `<i data-lucide="check-circle" class="w-5 h-5"></i> Confirmar y Registrar Cliente`;
      lucide.createIcons();
    }
  });
}

function toggleFieldError(elementId, show) {
  const el = document.getElementById(elementId);
  if (!el) return;
  el.classList.toggle("hidden", !show);
}

function hideAllFieldErrors() {
  ["ciError", "usernameError", "suministroError", "medidorError"].forEach(id => toggleFieldError(id, false));
}

function showUsuAlert(msg, isError) {
  const box = document.getElementById("usuAlertBox");
  if (!box) return;
  box.textContent = msg;
  box.className = `mb-4 p-3 rounded-lg text-xs font-bold ${
    isError
      ? "bg-red-100 border-2 border-red-400 text-red-700"
      : "bg-emerald-100 border-2 border-emerald-400 text-emerald-800"
  }`;
  box.classList.remove("hidden");
  box.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

// ======================================================
// NOTIFICACIONES DE SEGURIDAD AL ADMINISTRADOR
// ======================================================
function setupAdminNotificaciones() {
  const ADMIN_NOTIF_KEY = "vatio_admin_notificaciones";
  const btn = document.getElementById("btnAdminNotificaciones");
  const panel = document.getElementById("panelAdminNotificaciones");
  const badge = document.getElementById("badgeNotifCount");
  const lista = document.getElementById("listaAdminNotificaciones");
  const btnMarcar = document.getElementById("btnMarcarNotifsLeidas");
  const btnLimpiar = document.getElementById("btnLimpiarNotifs");

  if (!btn || !panel || !lista) return;

  function leerNotifs() {
    try {
      return JSON.parse(localStorage.getItem(ADMIN_NOTIF_KEY) || "[]");
    } catch (e) {
      return [];
    }
  }

  function renderNotifs() {
    const notifs = leerNotifs();
    const noLeidas = notifs.filter(n => !n.leida).length;

    if (noLeidas > 0) {
      badge.textContent = noLeidas > 99 ? "99+" : String(noLeidas);
      badge.classList.remove("hidden");
    } else {
      badge.classList.add("hidden");
    }

    if (notifs.length === 0) {
      lista.innerHTML = `<div class="p-4 text-center text-xs text-slate-500">Sin notificaciones nuevas.</div>`;
      return;
    }

    lista.innerHTML = notifs.map(n => {
      const fechaStr = new Date(n.fecha).toLocaleString("es-BO");
      const bgClass = n.leida ? "bg-white" : "bg-amber-50/70";
      return `
        <div class="p-3 ${bgClass} hover:bg-slate-50 transition text-xs space-y-1">
          <div class="flex items-center justify-between gap-2">
            <span class="font-black text-slate-900 flex items-center gap-1.5">
              <span class="w-2 h-2 rounded-full ${n.leida ? "bg-slate-300" : "bg-red-500"}"></span>
              Recuperación de Cuenta
            </span>
            <span class="text-[10px] text-slate-500 font-mono">${fechaStr}</span>
          </div>
          <p class="text-slate-700 leading-snug">${n.mensaje}</p>
          <p class="text-[11px] text-slate-500 font-mono">${n.username} - ${n.email}</p>
        </div>
      `;
    }).join("");
  }

  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    panel.classList.toggle("hidden");
    renderNotifs();
  });

  document.addEventListener("click", (e) => {
    if (!panel.contains(e.target) && !btn.contains(e.target)) {
      panel.classList.add("hidden");
    }
  });

  if (btnMarcar) {
    btnMarcar.addEventListener("click", () => {
      const notifs = leerNotifs().map(n => ({ ...n, leida: true }));
      localStorage.setItem(ADMIN_NOTIF_KEY, JSON.stringify(notifs));
      renderNotifs();
    });
  }

  if (btnLimpiar) {
    btnLimpiar.addEventListener("click", () => {
      localStorage.removeItem(ADMIN_NOTIF_KEY);
      renderNotifs();
    });
  }

  // Actualizar en vivo si hay cambios desde otra pestaña
  window.addEventListener("storage", (e) => {
    if (e.key === ADMIN_NOTIF_KEY) renderNotifs();
  });

  renderNotifs();
}
