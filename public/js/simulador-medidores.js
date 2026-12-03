// ==============================================================================
// SIMULADOR DE MODO PRUEBA / CICLO INDEPENDIENTE POR MEDIDOR - VATIO IoT
// Proyecto de Grado / Fines Demostrativos
// 
// Reglas:
// 1. Cada medidor tiene su propia configuración independiente (1 min, 2 min, 3 min o inactivo).
// 2. Si el medidor físico ESP32 está conectado (lecturas recientes < 45 seg con usuario_a = NULL),
//    se marca ONLINE y se deshabilita por completo el modo prueba en ese medidor.
// 3. Si no hay lecturas del ESP32, se muestra OFFLINE y se habilita el botón / switch de modo prueba.
// 4. Toda la telemetría y facturas simuladas se guardan en Supabase (tablas 'lecturas' y 'facturas').
// ==============================================================================

class GestorModoPrueba {
  constructor() {
    this.estadoMedidores = {}; // { 'ELE-XXXX': { activo: bool, minutos: 1|2|3, timer: id, segRestantes: int, isESP32Online: bool } }
    this.timerChequeoConectividad = null;
    this.inicializarConfiguraciones();
  }

  inicializarConfiguraciones() {
    try {
      const guardado = localStorage.getItem("vatio_modo_prueba_config");
      if (guardado) {
        this.estadoMedidores = JSON.parse(guardado);
      }
    } catch (e) {
      console.warn("Error leyendo config de simulador:", e);
    }
  }

  guardarConfiguraciones() {
    try {
      localStorage.setItem("vatio_modo_prueba_config", JSON.stringify(this.estadoMedidores));
    } catch (e) {
      console.warn("Error guardando config de simulador:", e);
    }
  }

  obtenerEstado(medidorId) {
    if (!this.estadoMedidores[medidorId]) {
      this.estadoMedidores[medidorId] = {
        activo: false,
        minutos: 3,
        segRestantes: 180,
        isESP32Online: false,
        timerLecturas: null,
        timerCountdown: null
      };
    }
    return this.estadoMedidores[medidorId];
  }

  // Verifica si un medidor tiene un ESP32 enviando datos en tiempo real (hace menos de 90 seg)
  async verificarConectividadESP32(medidorId) {
    if (!supabaseClient) return false;
    try {
      const { data, error } = await supabaseClient
        .from("lecturas")
        .select("created_at, usuario_a")
        .eq("medidor_id", medidorId)
        .order("created_at", { ascending: false })
        .limit(1);

      if (error || !data || data.length === 0) return false;

      const ultimaLectura = data[0];
      const lecturaTime = new Date(ultimaLectura.created_at).getTime();
      const now = Date.now();

      // Diferencia real en segundos entre la lectura y el momento actual
      const diffSeg = (now - lecturaTime) / 1000;

      // Solo está en línea si la última lectura física se recibió hace menos de 90 segundos
      const isOnline = diffSeg >= 0 && diffSeg <= 90 && (ultimaLectura.usuario_a === null || ultimaLectura.usuario_a === undefined);
      console.log(`[CONECTIVIDAD] Medidor ${medidorId}: antigüedad=${diffSeg.toFixed(0)}s, en línea=${isOnline}`);
      return isOnline;
    } catch (e) {
      console.warn("Error verificando conectividad de " + medidorId, e);
      return false;
    }
  }

  // Inicia la simulación para un medidor específico
  iniciarCicloMedidor(medidorId, suministroCodigo, minutos = 3) {
    const estado = this.obtenerEstado(medidorId);
    
    // Si el ESP32 está conectado, no permitir modo prueba
    if (estado.isESP32Online) {
      console.warn(`[PRUEBA] No se puede iniciar prueba en ${medidorId}: ESP32 físico conectado.`);
      return false;
    }

    estado.activo = true;
    estado.minutos = parseInt(minutos, 10);
    estado.segRestantes = estado.minutos * 60;
    this.guardarConfiguraciones();

    // Detener timers anteriores si había
    this.detenerTimers(medidorId);

    // 1. Enviar una lectura inicial
    this.generarLecturaSimulada(medidorId, suministroCodigo);

    // 2. Intervalo de telemetría continua (cada 20s)
    estado.timerLecturas = setInterval(() => {
      this.generarLecturaSimulada(medidorId, suministroCodigo);
    }, 20000);

    // 3. Cuenta regresiva para facturación
    estado.timerCountdown = setInterval(() => {
      estado.segRestantes--;
      
      // Disparar evento para actualizar la UI en vivo
      window.dispatchEvent(new CustomEvent("tick_modo_prueba", {
        detail: { medidorId, segRestantes: estado.segRestantes, minutos: estado.minutos }
      }));

      if (estado.segRestantes <= 0) {
        estado.segRestantes = estado.minutos * 60;
        this.generarFacturaSimulada(medidorId, suministroCodigo);
      }
    }, 1000);

    console.log(`⚡ [PRUEBA] Modo prueba activado para ${medidorId} (ciclo: ${minutos} min)`);
    return true;
  }

  detenerCicloMedidor(medidorId) {
    const estado = this.obtenerEstado(medidorId);
    estado.activo = false;
    this.detenerTimers(medidorId);
    this.guardarConfiguraciones();
    console.log(`⚡ [PRUEBA] Modo prueba desactivado para ${medidorId}`);

    window.dispatchEvent(new CustomEvent("cambio_modo_prueba", {
      detail: { medidorId, activo: false }
    }));
  }

  detenerTimers(medidorId) {
    const estado = this.obtenerEstado(medidorId);
    if (estado.timerLecturas) clearInterval(estado.timerLecturas);
    if (estado.timerCountdown) clearInterval(estado.timerCountdown);
    estado.timerLecturas = null;
    estado.timerCountdown = null;
  }

  async generarLecturaSimulada(medidorId, suministroCodigo) {
    if (!supabaseClient) return;
    try {
      const voltaje = Number((218 + Math.random() * 7).toFixed(1));
      const corriente = Number((1.5 + Math.random() * 4.2).toFixed(2));
      const potencia = Number((voltaje * corriente * 0.92).toFixed(1));

      const { data: ultimas } = await supabaseClient
        .from("lecturas")
        .select("energia_kwh_acumulada")
        .eq("medidor_id", medidorId)
        .order("created_at", { ascending: false })
        .limit(1);

      let kwhAcum = ultimas && ultimas.length > 0 && ultimas[0].energia_kwh_acumulada 
        ? Number(ultimas[0].energia_kwh_acumulada) 
        : 110.0;

      const inc = Number((0.08 + Math.random() * 0.12).toFixed(4));
      kwhAcum = Number((kwhAcum + inc).toFixed(4));

      await supabaseClient.from("lecturas").insert([{
        medidor_id: medidorId,
        suministro_codigo: suministroCodigo,
        lectura_anterior_kwh: Number((kwhAcum - inc).toFixed(4)),
        lectura_actual_kwh: kwhAcum,
        consumo_kwh: inc,
        voltaje: voltaje,
        corriente: corriente,
        potencia: potencia,
        energia_kwh_acumulada: kwhAcum,
        estado: "REGISTRADO",
        usuario_a: 999999 // Identificador especial para distinguir simulación de ESP32 real
      }]);

    } catch (e) {
      console.warn("Error generando lectura simulada para " + medidorId, e);
    }
  }

  async generarFacturaSimulada(medidorId, suministroCodigo) {
    if (!supabaseClient) return;
    try {
      // Consumo simulado del mes (~80 - 150 kWh)
      const consumoMes = Number((75 + Math.random() * 65).toFixed(2));
      const total = Number(((consumoMes * 0.85) + 15.00 + 5.00).toFixed(2));
      const timestamp = Date.now();
      const nroFactura = `FAC-PRUEBA-${medidorId.substring(4, 8)}-${timestamp.toString().slice(-5)}`;

      const fin = new Date();
      const inicio = new Date(fin.getTime() - (30 * 24 * 60 * 60 * 1000));
      const vencimiento = new Date(fin.getTime() + (15 * 24 * 60 * 60 * 1000));

      const { error } = await supabaseClient.from("facturas").insert([{
        numero_factura: nroFactura,
        suministro_codigo: suministroCodigo,
        tarifa_codigo: "RES-01",
        periodo_inicio: inicio.toISOString().split("T")[0],
        periodo_fin: fin.toISOString().split("T")[0],
        consumo_kwh: consumoMes,
        total_a_pagar_bs: total,
        estado: "PENDIENTE",
        fecha_emision: new Date().toISOString(),
        fecha_vencimiento: vencimiento.toISOString().split("T")[0]
      }]);

      if (!error) {
        console.log(`⚡ [PRUEBA] Factura simulada generada para ${medidorId}: ${nroFactura} - Total: Bs. ${total}`);
        window.dispatchEvent(new CustomEvent("factura_simulada_creada", { 
          detail: { medidor: medidorId, factura: nroFactura, total } 
        }));

        // Despacho automático de la factura electrónica por correo al cliente
        if (window.MailModule) {
          window.MailModule.obtenerDatosFacturaCompleta(nroFactura).then(datos => {
            const html = window.MailModule.generarHTMLFactura(datos);
            window.MailModule.enviarCorreo({
              destinatarioEmail: datos.usuario.email,
              destinatarioNombre: `${datos.usuario.nombres} ${datos.usuario.apellidos}`,
              asunto: `Factura Electrónica Emitida: ${nroFactura} - Suministro ${suministroCodigo}`,
              htmlBody: html,
              tipo: "FACTURA"
            });
            window.MailModule.mostrarToast(`📧 Factura ${nroFactura} enviada automáticamente al correo del usuario`, "success");
          }).catch(e => console.warn("Auto-envío correo:", e));
        }
      }
    } catch (e) {
      console.warn("Error emitiendo factura simulada para " + medidorId, e);
    }
  }

  // Monitor continuo de conectividad para todos los medidores
  iniciarMonitoreoConectividad(medidores = [], callbackActualizarUI = null) {
    const revisar = async () => {
      for (const m of medidores) {
        const medId = m.id || m.medidor_id;
        if (!medId) continue;
        const isOnline = await this.verificarConectividadESP32(medId);
        const estado = this.obtenerEstado(medId);
        estado.isESP32Online = isOnline;

        // Registrar evento en bitácora de Reportes y Auditoría si hubo cambio
        if (window.ReportesModule) {
          window.ReportesModule.procesarCambioConectividad(medId, m.suministro_codigo || "7734021", isOnline);
        }

        // Si se conectó el ESP32 y estaba activa la prueba, apagarla de inmediato
        if (isOnline && estado.activo) {
          console.log(`⚡ [ALERTA] ESP32 detectado en ${medId}. Inhabilitando Modo Prueba.`);
          this.detenerCicloMedidor(medId);
        }

        if (callbackActualizarUI) {
          callbackActualizarUI(medId, isOnline, estado);
        }
      }
    };

    revisar();
    if (this.timerChequeoConectividad) {
      clearInterval(this.timerChequeoConectividad);
    }
    this.timerChequeoConectividad = setInterval(revisar, 10000); // Chequea cada 10 segundos
  }
}

// Instancia global
window.ModoPruebaService = new GestorModoPrueba();
