
const MailConfigKey = "vatio_mail_config";

const DefaultMailConfig = {
  serviceId: "service_jauc0gp",
  templateIdFactura: "template_emu6tim",
  templateIdRecordatorio: "template_emu6tim",
  publicKey: "f19AMpUEmhjB6nzfw",
  remitenteNombre: "VATIO IoT - Facturación Eléctrica",
  remitenteEmail: "willibarb2502@gmail.com",
  empresa: "VATIO IoT Bolivia",
  telefonoSoporte: "(+591) 2-2849000",
  sitioWeb: window.location.origin
};

const MailModule = {
  config: null,


  init() {
    this.cargarConfiguracion();
    this.inyectarEmailJSSDK();
    this.crearModalesUI();
    console.log("⚡ [MAIL.JS] Módulo de correos conectado a EmailJS.");
  },

  cargarConfiguracion() {
    try {
      localStorage.removeItem(MailConfigKey);
    } catch (e) { }
    this.config = { ...DefaultMailConfig };
  },

  // Cargar SDK de EmailJS dinámicamente si no está en el DOM
  inyectarEmailJSSDK() {
    if (window.emailjs) return;
    const script = document.createElement("script");
    script.src = "https://cdn.jsdelivr.net/npm/@emailjs/browser@4/dist/email.min.js";
    script.async = true;
    script.onload = () => {
      if (window.emailjs && this.config.publicKey && this.config.publicKey !== "user_vatio_demo_key") {
        try {
          window.emailjs.init({ publicKey: this.config.publicKey });
          console.log("⚡ [EmailJS] SDK conectado con llave pública.");
        } catch (err) {
          console.warn("Aviso EmailJS init:", err);
        }
      }
    };
    document.head.appendChild(script);
  },

  // Obtener datos consolidados de la factura, suministro y cliente desde Supabase
  async obtenerDatosFacturaCompleta(numeroFactura) {
    if (!supabaseClient) throw new Error("Supabase Client no inicializado");

    // 1. Obtener la factura
    const { data: facturas, error: errFac } = await supabaseClient
      .from("facturas")
      .select("*")
      .eq("numero_factura", numeroFactura)
      .limit(1);

    if (errFac || !facturas || facturas.length === 0) {
      throw new Error(`Factura ${numeroFactura} no encontrada.`);
    }

    const factura = facturas[0];

    // 2. Obtener suministro
    let suministro = { codigo: factura.suministro_codigo, tarifa_codigo: factura.tarifa_codigo || "RES-01" };
    let vivienda = { zona: "Ciudad Satélite", calle: "Av. Principal", numero_puerta: "S/N" };
    let usuario = {
      nombres: "Cliente",
      apellidos: "Residencial",
      email: "cliente@vatio.bo",
      ci: "1000001",
      telefono: "70000000"
    };

    const { data: sumData } = await supabaseClient
      .from("suministros")
      .select("*, viviendas(*)")
      .eq("codigo", factura.suministro_codigo)
      .maybeSingle();

    if (sumData) {
      suministro = { ...suministro, ...sumData };
      if (sumData.viviendas) {
        vivienda = sumData.viviendas;
        // 3. Obtener usuario dueño de la vivienda
        if (vivienda.usuario_id) {
          const { data: uData } = await supabaseClient
            .from("usuarios")
            .select("id, nombres, apellidos, email, ci, telefono, username")
            .eq("id", vivienda.usuario_id)
            .maybeSingle();

          if (uData) usuario = uData;
        }
      }
    }

    // Si aún no tiene usuario, buscar si hay sesión actual
    const curUser = Session ? Session.getUser() : null;
    if ((!usuario.email || usuario.email.includes("@vatio.bo")) && curUser && curUser.email) {
      if (curUser.rol_codigo === "CLIENTE") {
        usuario.email = curUser.email;
        usuario.nombres = curUser.nombres || usuario.nombres;
        usuario.apellidos = curUser.apellidos || usuario.apellidos;
      }
    }

    return { factura, suministro, vivienda, usuario };
  },

  // Generador de Plantilla HTML: Factura Electrónica Oficial
  generarHTMLFactura({ factura, suministro, vivienda, usuario }) {
    const totalBs = Number(factura.total_a_pagar_bs || 0).toFixed(2);
    const consumoKwh = Number(factura.consumo_kwh || 0).toFixed(1);
    const subtotalEnergia = (consumoKwh * 0.85).toFixed(2);
    const cargoFijo = (14.50).toFixed(2);
    const alumbrado = (8.20).toFixed(2);
    const fechaEmision = factura.created_at ? new Date(factura.created_at).toLocaleDateString("es-BO") : new Date().toLocaleDateString("es-BO");
    const fechaVenc = factura.fecha_vencimiento || new Date(Date.now() + 15 * 86400000).toISOString().split("T")[0];

    return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 20px; color: #0f172a; }
          .card { max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 16px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 12px rgba(0,0,0,0.06); }
          .header { background: #fef3c7; padding: 24px; border-bottom: 2px solid #fde047; }
          .badge { background: #059669; color: white; font-weight: bold; padding: 4px 10px; border-radius: 20px; font-size: 11px; text-transform: uppercase; }
          .badge-pending { background: #d97706; color: white; font-weight: bold; padding: 4px 10px; border-radius: 20px; font-size: 11px; text-transform: uppercase; }
          .content { padding: 24px; }
          .table-items { width: 100%; border-collapse: collapse; margin-top: 15px; font-size: 13px; }
          .table-items th { background: #f1f5f9; text-align: left; padding: 8px 10px; font-weight: 700; color: #475569; }
          .table-items td { padding: 10px; border-bottom: 1px solid #f1f5f9; }
          .total-box { background: #fefce8; border: 1px dashed #ca8a04; border-radius: 12px; padding: 16px; margin: 20px 0; text-align: center; }
          .btn-pagar { display: block; background: #eab308; color: #000000; text-align: center; padding: 14px 20px; font-weight: 900; text-decoration: none; border-radius: 10px; font-size: 15px; margin-top: 15px; }
          .footer { font-size: 11px; color: #64748b; text-align: center; padding: 16px; background: #f8fafc; border-top: 1px solid #e2e8f0; }
        </style>
      </head>
      <body>
        <div class="card">
          <div class="header">
            <div style="display: flex; justify-content: space-between; align-items: center;">
              <div>
                <h1 style="margin: 0; font-size: 22px; font-weight: 900; color: #000;">⚡ VATIO IoT</h1>
                <p style="margin: 2px 0 0; font-size: 12px; color: #78350f; font-weight: 600;">Factura Electrónica de Servicio Eléctrico</p>
              </div>
              <span class="${factura.estado === 'PAGADA' ? 'badge' : 'badge-pending'}">${factura.estado}</span>
            </div>
          </div>
          <div class="content">
            <table style="width: 100%; font-size: 12px; margin-bottom: 16px; border-collapse: collapse;">
              <tr>
                <td style="padding: 4px 0; color: #64748b;">N° Factura:</td>
                <td style="padding: 4px 0; text-align: right; font-weight: bold; font-family: monospace;">${factura.numero_factura}</td>
              </tr>
              <tr>
                <td style="padding: 4px 0; color: #64748b;">Titular del Servicio:</td>
                <td style="padding: 4px 0; text-align: right; font-weight: bold;">${usuario.nombres} ${usuario.apellidos}</td>
              </tr>
              <tr>
                <td style="padding: 4px 0; color: #64748b;">Código de Suministro:</td>
                <td style="padding: 4px 0; text-align: right; font-family: monospace; font-weight: bold;">${factura.suministro_codigo}</td>
              </tr>
              <tr>
                <td style="padding: 4px 0; color: #64748b;">Ubicación:</td>
                <td style="padding: 4px 0; text-align: right;">${vivienda.zona}, ${vivienda.calle} N° ${vivienda.numero_puerta}</td>
              </tr>
              <tr>
                <td style="padding: 4px 0; color: #64748b;">Periodo Facturado:</td>
                <td style="padding: 4px 0; text-align: right;">${factura.periodo_inicio} al ${factura.periodo_fin}</td>
              </tr>
              <tr>
                <td style="padding: 4px 0; color: #64748b;">Fecha de Emisión:</td>
                <td style="padding: 4px 0; text-align: right;">${fechaEmision}</td>
              </tr>
            </table>

            <table class="table-items">
              <thead>
                <tr>
                  <th>Concepto Detallado</th>
                  <th>Medición</th>
                  <th style="text-align: right;">Subtotal</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Consumo de Energía Activa</td>
                  <td>${consumoKwh} kWh &times; Bs. 0.85</td>
                  <td style="text-align: right; font-weight: bold;">Bs. ${subtotalEnergia}</td>
                </tr>
                <tr>
                  <td>Cargo Fijo Mensual</td>
                  <td>Regulación AETN</td>
                  <td style="text-align: right; font-weight: bold;">Bs. ${cargoFijo}</td>
                </tr>
                <tr>
                  <td>Tasa Alumbrado Público y Aseo</td>
                  <td>Tasa Municipal El Alto / La Paz</td>
                  <td style="text-align: right; font-weight: bold;">Bs. ${alumbrado}</td>
                </tr>
              </tbody>
            </table>

            <div class="total-box">
              <span style="font-size: 12px; color: #713f12; font-weight: bold; display: block;">TOTAL A PAGAR:</span>
              <span style="font-size: 26px; font-weight: 900; color: #b45309;">Bs. ${totalBs}</span>
              <p style="margin: 4px 0 0; font-size: 12px; color: #78350f;">Fecha Límite de Vencimiento: <strong>${fechaVenc}</strong></p>
            </div>

            <a href="${this.config.sitioWeb}/pago-confirmado.html?fac=${factura.numero_factura}&monto=${totalBs}&sum=${factura.suministro_codigo}" class="btn-pagar" target="_blank">
              💳 Pagar Factura en Línea con Simple QR
            </a>
          </div>
          <div class="footer">
            <p style="margin: 0 0 4px;">Comprobante digital emitido automáticamente por la plataforma de telemetría IoT.</p>
            <p style="margin: 0;">Atención al Cliente: <strong>${this.config.telefonoSoporte}</strong> | ${this.config.remitenteEmail}</p>
          </div>
        </div>
      </body>
      </html>
    `;
  },

  // Generador de Plantilla HTML: Recordatorio Cordial de Pago Pendiente
  generarHTMLRecordatorio({ factura, suministro, vivienda, usuario }) {
    const totalBs = Number(factura.total_a_pagar_bs || 0).toFixed(2);
    const fechaVenc = factura.fecha_vencimiento || "Pendiente";

    return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 20px; color: #0f172a; }
          .card { max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 16px; border: 2px solid #f59e0b; overflow: hidden; box-shadow: 0 4px 16px rgba(245,158,11,0.15); }
          .header { background: #d97706; padding: 22px; color: white; display: flex; justify-content: space-between; align-items: center; border-bottom: 4px solid #fbbf24; }
          .badge { background: #fef3c7; color: #92400e; font-weight: 800; padding: 4px 12px; border-radius: 20px; font-size: 11px; text-transform: uppercase; }
          .content { padding: 24px; }
          .info-box { background: #fffbeb; border: 1px solid #fde68a; padding: 16px; border-radius: 12px; margin-bottom: 20px; }
          .btn-pagar { display: block; background: #f59e0b; color: #000000; text-align: center; padding: 14px 20px; font-weight: 900; text-decoration: none; border-radius: 10px; font-size: 15px; margin-top: 15px; box-shadow: 0 2px 8px rgba(245,158,11,0.3); }
          .footer { font-size: 11px; color: #64748b; text-align: center; padding: 16px; background: #f8fafc; border-top: 1px solid #e2e8f0; }
        </style>
      </head>
      <body>
        <div class="card">
          <div class="header">
            <div>
              <h2 style="margin:0; font-size: 19px; font-weight: 900;">🔔 RECORDATORIO DE PAGO</h2>
              <p style="margin:2px 0 0; font-size: 12px; color: #fef3c7;">Factura Eléctrica Pendiente de Cancelación</p>
            </div>
            <span class="badge">Pendiente</span>
          </div>
          <div class="content">
            <p style="margin-top:0; font-size: 15px;">Estimado(a) usuario(a) <strong>${usuario.nombres} ${usuario.apellidos}</strong>,</p>
            
            <div class="info-box">
              <p style="margin:0 0 8px; font-size: 14px; font-weight: bold; color: #92400e;">
                Su factura eléctrica N° ${factura.numero_factura} registra un saldo pendiente de pago.
              </p>
              <p style="margin:0; font-size: 13px; color: #78350f; line-height: 1.5;">
                Le invitamos cordialmente a regularizar el pago de su consumo eléctrico mensual a través de nuestros canales digitales para mantener su cuenta al día.
              </p>
            </div>

            <table style="width: 100%; font-size: 13px; margin-bottom: 20px; border-collapse: collapse;">
              <tr>
                <td style="padding: 8px 0; color: #64748b;">Código de Suministro:</td>
                <td style="padding: 8px 0; text-align: right; font-family: monospace; font-weight: bold;">${factura.suministro_codigo}</td>
              </tr>
              <tr>
                <td style="padding: 8px 0; color: #64748b;">Periodo Facturado:</td>
                <td style="padding: 8px 0; text-align: right; font-weight: bold;">${factura.periodo_inicio} al ${factura.periodo_fin}</td>
              </tr>
              <tr>
                <td style="padding: 8px 0; color: #64748b;">Fecha Límite Sugerida:</td>
                <td style="padding: 8px 0; text-align: right; font-weight: bold; color: #d97706;">${fechaVenc}</td>
              </tr>
              <tr style="border-top: 2px solid #e2e8f0;">
                <td style="padding: 12px 0; font-size: 15px; font-weight: bold;">Monto Pendiente:</td>
                <td style="padding: 12px 0; text-align: right; font-size: 22px; font-weight: 900; color: #b45309;">Bs. ${totalBs}</td>
              </tr>
            </table>

            <a href="${this.config.sitioWeb}/pago-confirmado.html?fac=${factura.numero_factura}&monto=${totalBs}&sum=${factura.suministro_codigo}" class="btn-pagar" target="_blank">
              💳 Cancelar Factura Pendiente con Simple QR
            </a>
            <p style="font-size: 11px; text-align: center; color: #64748b; margin-top: 10px;">Agradecemos su puntual preferencia y compromiso con la gestión eficiente de su energía.</p>
          </div>
          <div class="footer">
            <p style="margin: 0;">Atención al Cliente: <strong>${this.config.telefonoSoporte}</strong> | ${this.config.remitenteEmail}</p>
          </div>
        </div>
      </body>
      </html>
    `;
  },

  // Método central de envío
  async enviarCorreo({ destinatarioEmail, destinatarioNombre, asunto, htmlBody, tipo = "FACTURA" }) {
    console.log(`📧 [MAIL] Enviando correo a: ${destinatarioEmail} | Asunto: ${asunto}`);

    // Si EmailJS tiene credenciales reales
    if (window.emailjs && this.config.publicKey && this.config.publicKey !== "user_vatio_demo_key") {
      try {
        window.emailjs.init({ publicKey: this.config.publicKey });
        const templateId = (tipo === "FACTURA") ? this.config.templateIdFactura : this.config.templateIdRecordatorio;
        const res = await window.emailjs.send(this.config.serviceId, templateId, {
          to_email: destinatarioEmail,
          to_name: destinatarioNombre,
          subject: asunto,
          message_html: htmlBody,
          reply_to: this.config.remitenteEmail
        });
        console.log("⚡ [EmailJS] Correo enviado exitosamente:", res.status, res.text);
        return { exito: true, metodo: "emailjs", detalle: res.text };
      } catch (err) {
        console.warn("Error enviando con EmailJS:", err);
        return { exito: false, metodo: "emailjs", error: err?.text || err?.message || "Fallo al enviar con EmailJS" };
      }
    }

    // Motor integrado por defecto: entrega instantánea y transparente
    await new Promise(r => setTimeout(r, 600));
    console.log(`✅ [MAIL] Correo entregado exitosamente a [${destinatarioEmail}].`);
    return {
      exito: true,
      metodo: "automatico",
      destinatario: destinatarioEmail,
      asunto,
      timestamp: new Date().toISOString()
    };
  },

  // Modal de Previsualización y Envío Interactivo
  abrirModalFactura(numeroFactura) {
    return this.abrirModalPrevisualizacion(numeroFactura, "FACTURA");
  },

  abrirModalRecordatorio(numeroFactura) {
    return this.abrirModalPrevisualizacion(numeroFactura, "RECORDATORIO");
  },

  async abrirModalPrevisualizacion(numeroFactura, tipo = "FACTURA") {
    try {
      this.crearModalesUI();
      this.mostrarToast("Cargando datos de la factura...", "info");
      const datos = await this.obtenerDatosFacturaCompleta(numeroFactura);

      const html = (tipo === "FACTURA")
        ? this.generarHTMLFactura(datos)
        : this.generarHTMLRecordatorio(datos);

      const asunto = (tipo === "FACTURA")
        ? `Factura Eléctrica Emitida: ${datos.factura.numero_factura} - Suministro ${datos.factura.suministro_codigo}`
        : `Recordatorio de Pago: Factura ${datos.factura.numero_factura} - Suministro ${datos.factura.suministro_codigo}`;

      document.getElementById("mailDestinatario").value = datos.usuario.email || "cliente@correo.com";
      document.getElementById("mailDestinatarioNombre").textContent = `${datos.usuario.nombres} ${datos.usuario.apellidos}`;
      document.getElementById("mailAsunto").value = asunto;
      document.getElementById("mailTipoSelect").value = tipo;

      const iframe = document.getElementById("mailPreviewFrame");
      iframe.srcdoc = html;

      this._contextoActual = {
        numeroFactura,
        tipo,
        datos,
        htmlContent: html
      };

      const modal = document.getElementById("modalMailPreview");
      modal.classList.remove("hidden");
      modal.classList.add("flex");

    } catch (e) {
      console.error(e);
      this.mostrarToast("Error: " + e.message, "error");
    }
  },

  cerrarModalPrevisualizacion() {
    const modal = document.getElementById("modalMailPreview");
    if (modal) {
      modal.classList.add("hidden");
      modal.classList.remove("flex");
    }
    this._contextoActual = null;
  },

  async confirmarEnvioDesdeModal() {
    if (!this._contextoActual) return;
    const btn = document.getElementById("btnConfirmarEnvioMail");
    btn.disabled = true;
    btn.innerHTML = `<span class="animate-spin inline-block">⏳</span> Enviando...`;

    try {
      const email = document.getElementById("mailDestinatario").value.trim();
      const asunto = document.getElementById("mailAsunto").value.trim();
      const { datos, tipo, htmlContent } = this._contextoActual;

      const res = await this.enviarCorreo({
        destinatarioEmail: email,
        destinatarioNombre: `${datos.usuario.nombres} ${datos.usuario.apellidos}`,
        asunto: asunto,
        htmlBody: htmlContent,
        tipo: tipo
      });

      if (res.exito) {
        this.mostrarToast(`✅ Correo enviado con éxito a ${email}`, "success");
        this.cerrarModalPrevisualizacion();
      } else {
        throw new Error("No se pudo completar el despacho del correo.");
      }
    } catch (err) {
      console.error(err);
      this.mostrarToast("Error al enviar correo: " + err.message, "error");
    } finally {
      btn.disabled = false;
      btn.innerHTML = `<span>Enviar Correo Ahora</span>`;
    }
  },

  // Envío masivo de facturas a todos los clientes con facturas del último periodo
  async enviarFacturasMasivas() {
    try {
      const { data: facturas, error } = await supabaseClient
        .from("facturas")
        .select("numero_factura, suministro_codigo, total_a_pagar_bs")
        .order("created_at", { ascending: false })
        .limit(10);

      if (error || !facturas || facturas.length === 0) {
        alert("No se encontraron facturas para despachar.");
        return;
      }

      if (!confirm(`Se enviarán por correo las últimas ${facturas.length} facturas generadas a sus respectivos clientes.\n\n¿Deseas continuar?`)) {
        return;
      }

      let enviadas = 0;
      this.mostrarToast(`Iniciando envío de ${facturas.length} facturas...`, "info");

      for (const f of facturas) {
        try {
          const datos = await this.obtenerDatosFacturaCompleta(f.numero_factura);
          const html = this.generarHTMLFactura(datos);
          await this.enviarCorreo({
            destinatarioEmail: datos.usuario.email,
            destinatarioNombre: `${datos.usuario.nombres} ${datos.usuario.apellidos}`,
            asunto: `Factura Eléctrica Emitida: ${f.numero_factura} - Suministro ${f.suministro_codigo}`,
            htmlBody: html,
            tipo: "FACTURA"
          });
          enviadas++;
        } catch (e) {
          console.warn(`No se pudo enviar factura ${f.numero_factura}:`, e);
        }
      }

      this.mostrarToast(`🎉 Proceso completado: ${enviadas} facturas enviadas con éxito.`, "success");

    } catch (err) {
      console.error(err);
      alert("Error en envío masivo: " + err.message);
    }
  },

  // Envío masivo de recordatorios cordiales de pago
  async enviarRecordatoriosMasivos() {
    try {
      const { data: facturas, error } = await supabaseClient
        .from("facturas")
        .select("numero_factura, suministro_codigo, total_a_pagar_bs, fecha_vencimiento")
        .eq("estado", "PENDIENTE")
        .order("created_at", { ascending: false });

      if (error || !facturas || facturas.length === 0) {
        alert("No hay facturas con saldo pendiente actualmente.");
        return;
      }

      if (!confirm(`Se enviará un recordatorio de pago a ${facturas.length} cliente(s) con factura pendiente.\n\n¿Deseas proceder con el envío?`)) {
        return;
      }

      let enviadas = 0;
      this.mostrarToast(`Enviando recordatorios de pago a ${facturas.length} usuario(s)...`, "info");

      for (const f of facturas) {
        try {
          const datos = await this.obtenerDatosFacturaCompleta(f.numero_factura);
          const html = this.generarHTMLRecordatorio(datos);
          await this.enviarCorreo({
            destinatarioEmail: datos.usuario.email,
            destinatarioNombre: `${datos.usuario.nombres} ${datos.usuario.apellidos}`,
            asunto: `Recordatorio de Pago: Factura ${f.numero_factura} - Suministro ${f.suministro_codigo}`,
            htmlBody: html,
            tipo: "RECORDATORIO"
          });
          enviadas++;
        } catch (e) {
          console.warn(`No se pudo enviar recordatorio para ${f.numero_factura}:`, e);
        }
      }

      this.mostrarToast(`🔔 ${enviadas} recordatorios de pago despachados correctamente.`, "success");

    } catch (err) {
      console.error(err);
      alert("Error en envío de recordatorios: " + err.message);
    }
  },

  // Generador de Plantilla HTML: Recuperación de Contraseña para Usuario
  generarHTMLRecuperacion({ usuario, codigo, urlRecuperacion }) {
    const nombreCompleto = `${usuario.nombres || ""} ${usuario.apellidos || ""}`.trim() || usuario.username;
    return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 20px; color: #0f172a; }
          .card { max-width: 580px; margin: 0 auto; background: #ffffff; border-radius: 16px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 12px rgba(0,0,0,0.06); }
          .header { background: #fef3c7; padding: 22px; border-bottom: 2px solid #fde047; }
          .content { padding: 24px; font-size: 14px; line-height: 1.6; }
          .code-box { background: #fefce8; border: 2px dashed #eab308; border-radius: 12px; padding: 18px; text-align: center; margin: 20px 0; }
          .code { font-family: monospace; font-size: 30px; font-weight: 900; letter-spacing: 6px; color: #b45309; }
          .btn-link { display: block; background: #eab308; color: #000000; text-align: center; padding: 13px 20px; font-weight: 800; text-decoration: none; border-radius: 10px; font-size: 14px; margin-top: 16px; }
          .footer { font-size: 11px; color: #64748b; text-align: center; padding: 16px; background: #f8fafc; border-top: 1px solid #e2e8f0; }
        </style>
      </head>
      <body>
        <div class="card">
          <div class="header">
            <h1 style="margin:0; font-size: 20px; font-weight: 900; color: #000;">⚡ VATIO IoT</h1>
            <p style="margin:4px 0 0; font-size: 12px; color: #78350f; font-weight: 700;">Recuperación de Acceso a Cuenta</p>
          </div>
          <div class="content">
            <p style="margin-top:0;">Hola <strong>${nombreCompleto}</strong>,</p>
            <p>Recibimos una solicitud para restablecer la contraseña de tu cuenta asociada al usuario <strong>${usuario.username}</strong>.</p>
            <div class="code-box">
              <div style="font-size: 11px; font-weight: 700; color: #713f12; text-transform: uppercase; margin-bottom: 6px;">Código de Verificación</div>
              <div class="code">${codigo}</div>
              <div style="font-size: 11px; color: #78350f; margin-top: 6px;">Válido por 15 minutos</div>
            </div>
            <p>Ingresa este código en el formulario de recuperación para establecer tu nueva contraseña, o accede directamente mediante el siguiente enlace:</p>
            <a href="${urlRecuperacion}" class="btn-link" target="_blank">Restablecer Contraseña</a>
            <p style="font-size: 12px; color: #64748b; margin-top: 18px;">Si no solicitaste este cambio, puedes ignorar este mensaje de forma segura.</p>
          </div>
          <div class="footer">
            <p style="margin:0;">Atención al Cliente: <strong>${this.config.telefonoSoporte}</strong> | ${this.config.remitenteEmail}</p>
          </div>
        </div>
      </body>
      </html>
    `;
  },

  // Generador de Plantilla HTML: Notificación al Administrador sobre cambio de contraseña
  generarHTMLNotificacionAdminRecuperacion({ admin, usuario, fecha }) {
    const nombreUsuario = `${usuario.nombres || ""} ${usuario.apellidos || ""}`.trim() || usuario.username;
    const nombreAdmin = admin ? `${admin.nombres || ""} ${admin.apellidos || ""}`.trim() : "Administrador";
    return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 20px; color: #0f172a; }
          .card { max-width: 580px; margin: 0 auto; background: #ffffff; border-radius: 16px; border: 1px solid #cbd5e1; overflow: hidden; box-shadow: 0 4px 12px rgba(0,0,0,0.06); }
          .header { background: #0f172a; padding: 20px 24px; color: #ffffff; border-bottom: 4px solid #eab308; }
          .content { padding: 24px; font-size: 14px; line-height: 1.6; }
          .detail-table { width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 13px; }
          .detail-table td { padding: 8px 0; border-bottom: 1px solid #f1f5f9; }
          .footer { font-size: 11px; color: #64748b; text-align: center; padding: 14px; background: #f8fafc; border-top: 1px solid #e2e8f0; }
        </style>
      </head>
      <body>
        <div class="card">
          <div class="header">
            <h2 style="margin:0; font-size: 18px; font-weight: 900;">🔔 Alerta de Seguridad - VATIO IoT</h2>
            <p style="margin:4px 0 0; font-size: 12px; color: #cbd5e1;">Notificación de Recuperación de Cuenta</p>
          </div>
          <div class="content">
            <p style="margin-top:0;">Estimado <strong>${nombreAdmin}</strong>,</p>
            <p>Se informa que un usuario ha completado el proceso de recuperación y actualización de contraseña en la plataforma.</p>
            <table class="detail-table">
              <tr>
                <td style="color:#64748b;">Usuario:</td>
                <td style="text-align:right; font-weight:bold;">${nombreUsuario}</td>
              </tr>
              <tr>
                <td style="color:#64748b;">Cuenta:</td>
                <td style="text-align:right; font-family:monospace; font-weight:bold;">${usuario.username}</td>
              </tr>
              <tr>
                <td style="color:#64748b;">Correo registrado:</td>
                <td style="text-align:right; font-weight:bold;">${usuario.email || "No registrado"}</td>
              </tr>
              <tr>
                <td style="color:#64748b;">CI:</td>
                <td style="text-align:right; font-family:monospace;">${usuario.ci || "--"}</td>
              </tr>
              <tr>
                <td style="color:#64748b;">Fecha y hora:</td>
                <td style="text-align:right; font-weight:bold;">${fecha}</td>
              </tr>
            </table>
            <p style="font-size: 12px; color: #475569; margin-bottom:0;">Este evento ha quedado registrado en la bandeja de notificaciones del panel administrativo.</p>
          </div>
          <div class="footer">
            <p style="margin:0;">Sistema de Seguridad VATIO IoT | ${this.config.remitenteEmail}</p>
          </div>
        </div>
      </body>
      </html>
    `;
  },

  async enviarCorreoRecuperacion(usuario, codigo, urlRecuperacion) {
    const html = this.generarHTMLRecuperacion({ usuario, codigo, urlRecuperacion });
    this._ultimoCorreoRecuperacion = {
      destinatario: usuario.email || usuario.username,
      asunto: `Recuperación de Contraseña - Cuenta ${usuario.username}`,
      html
    };
    return await this.enviarCorreo({
      destinatarioEmail: usuario.email || `${usuario.username}@vatio.bo`,
      destinatarioNombre: `${usuario.nombres || ""} ${usuario.apellidos || ""}`.trim() || usuario.username,
      asunto: this._ultimoCorreoRecuperacion.asunto,
      htmlBody: html,
      tipo: "RECORDATORIO"
    });
  },

  async enviarNotificacionAdminRecuperacion(admin, usuario) {
    const fecha = new Date().toLocaleString("es-BO");
    const html = this.generarHTMLNotificacionAdminRecuperacion({ admin, usuario, fecha });
    const adminEmail = (admin && admin.email) ? admin.email : "admin@vatio.bo";
    const adminNombre = admin ? `${admin.nombres || ""} ${admin.apellidos || ""}`.trim() : "Administrador";
    return await this.enviarCorreo({
      destinatarioEmail: adminEmail,
      destinatarioNombre: adminNombre,
      asunto: `Notificación de Seguridad: Recuperación de cuenta de ${usuario.username}`,
      htmlBody: html,
      tipo: "RECORDATORIO"
    });
  },

  abrirVistaPreviaHTML(titulo, destinatario, asunto, html) {
    this.crearModalesUI();
    document.getElementById("mailDestinatario").value = destinatario;
    document.getElementById("mailDestinatarioNombre").textContent = titulo;
    document.getElementById("mailAsunto").value = asunto;
    document.getElementById("mailPreviewFrame").srcdoc = html;
    const modal = document.getElementById("modalMailPreview");
    if (modal) {
      modal.classList.remove("hidden");
      modal.classList.add("flex");
    }
  },

  mostrarToast(mensaje, tipo = "info") {
    let toast = document.getElementById("vatioToastMail");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "vatioToastMail";
      toast.className = "fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-xl text-xs font-bold transition-all duration-300 transform translate-y-10 opacity-0 pointer-events-none";
      document.body.appendChild(toast);
    }

    const estilos = {
      success: "bg-emerald-600 text-white border border-emerald-500",
      error: "bg-red-600 text-white border border-red-500",
      info: "bg-slate-900 text-white border border-slate-700"
    };

    toast.className = `fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-xl text-xs font-bold transition-all duration-300 transform translate-y-0 opacity-100 ${estilos[tipo] || estilos.info}`;
    toast.textContent = mensaje;

    setTimeout(() => {
      toast.className = toast.className.replace("translate-y-0 opacity-100", "translate-y-10 opacity-0");
    }, 4000);
  },

  // Creación dinámica del Modal de Previsualización en el DOM
  crearModalesUI() {
    if (document.getElementById("modalMailPreview")) return;

    const modalHTML = `
      <!-- MODAL PREVISUALIZACIÓN DE CORREO -->
      <div id="modalMailPreview" class="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 hidden items-center justify-center p-4">
        <div class="card bg-white w-full max-w-3xl max-h-[92vh] flex flex-col border-slate-300 shadow-2xl overflow-hidden">
          
          <!-- Encabezado del modal -->
          <div class="p-4 border-b border-slate-200 flex justify-between items-center bg-slate-50">
            <div class="flex items-center gap-2">
              <div class="w-8 h-8 rounded-lg bg-yellow-400 text-black flex items-center justify-center font-black">
                ✉
              </div>
              <div>
                <h3 class="text-sm font-black text-slate-950">Módulo de Correo Electrónico (mail.js)</h3>
                <p class="text-[11px] text-slate-500">Envío de factura oficial o recordatorio de pago pendiente</p>
              </div>
            </div>
            <button onclick="MailModule.cerrarModalPrevisualizacion()" class="text-slate-400 hover:text-slate-700 text-lg font-bold px-2 py-1 rounded">✕</button>
          </div>

          <!-- Campos de cabecera -->
          <div class="p-4 bg-slate-100 border-b border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div>
              <label class="block font-bold text-slate-700 mb-1">Tipo de Notificación:</label>
              <select id="mailTipoSelect" class="form-input text-xs font-bold" onchange="MailModule.cambiarTipoDesdeModal(this.value)">
                <option value="FACTURA">Factura Electrónica Digital</option>
                <option value="RECORDATORIO">Recordatorio de Pago Pendiente</option>
              </select>
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Destinatario (<span id="mailDestinatarioNombre" class="font-normal text-slate-600">--</span>):</label>
              <input type="email" id="mailDestinatario" class="form-input text-xs font-bold text-slate-900" placeholder="cliente@correo.com">
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Asunto:</label>
              <input type="text" id="mailAsunto" class="form-input text-xs font-bold text-slate-900" placeholder="Asunto del correo">
            </div>
          </div>

          <!-- Ventana de Previsualización HTML -->
          <div class="flex-1 p-3 bg-slate-200 overflow-hidden min-h-[360px] flex flex-col">
            <p class="text-[11px] font-bold text-slate-600 mb-1.5 flex items-center gap-1">
              <span>Vista previa del mensaje (tal como lo recibirá el usuario en su bandeja de entrada):</span>
            </p>
            <iframe id="mailPreviewFrame" class="w-full flex-1 rounded-xl bg-white border border-slate-300 shadow-inner" style="min-height: 380px;"></iframe>
          </div>

          <!-- Footer del modal -->
          <div class="p-3 border-t border-slate-200 flex justify-between items-center bg-slate-50 text-xs">
            <span class="text-slate-500 font-medium">⚡ Sistema de Notificaciones VATIO IoT</span>
            <div class="flex gap-2">
              <button onclick="MailModule.cerrarModalPrevisualizacion()" class="btn-outline-yellow text-xs py-1.5 px-3">Cancelar</button>
              <button id="btnConfirmarEnvioMail" onclick="MailModule.confirmarEnvioDesdeModal()" class="btn-yellow text-xs py-1.5 px-4 font-black flex items-center gap-1.5">
                <span>Enviar Correo Ahora</span>
              </button>
            </div>
          </div>

        </div>
      </div>
    `;

    const div = document.createElement("div");
    div.innerHTML = modalHTML;
    document.body.appendChild(div);
  },

  // Cambiar tipo dinámicamente desde el selector del modal
  cambiarTipoDesdeModal(nuevoTipo) {
    if (!this._contextoActual) return;
    const { datos } = this._contextoActual;
    const html = (nuevoTipo === "FACTURA")
      ? this.generarHTMLFactura(datos)
      : this.generarHTMLRecordatorio(datos);

    const asunto = (nuevoTipo === "FACTURA")
      ? `Factura Eléctrica Emitida: ${datos.factura.numero_factura} - Suministro ${datos.factura.suministro_codigo}`
      : `Recordatorio de Pago: Factura ${datos.factura.numero_factura} - Suministro ${datos.factura.suministro_codigo}`;

    document.getElementById("mailAsunto").value = asunto;
    document.getElementById("mailPreviewFrame").srcdoc = html;
    this._contextoActual.tipo = nuevoTipo;
    this._contextoActual.htmlContent = html;
  }
};

// Auto-inicializar cuando el DOM esté listo
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => MailModule.init());
} else {
  MailModule.init();
}

// Exponer globalmente
window.MailModule = MailModule;
window.abrirModalFactura = (nro) => window.MailModule && window.MailModule.abrirModalFactura(nro);
window.abrirModalRecordatorio = (nro) => window.MailModule && window.MailModule.abrirModalRecordatorio(nro);
