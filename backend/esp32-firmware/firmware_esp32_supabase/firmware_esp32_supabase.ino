#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <Adafruit_ADS1X15.h>
#include <WiFi.h>
#include <HTTPClient.h>

// ==============================================================================
// FIRMWARE ESP32 (30 PINES) - TELEMETRÍA DE VOLTAJE & SALIDA LCD I2C
// ==============================================================================
// Tu ESP32 utiliza DOS buses I2C separados:
//
// 1. Bus I2C Primario (Wire) para PANTALLA LCD 16x2:
//    SDA_LCD -> GPIO 18
//    SCL_LCD -> GPIO 19
//    Dirección I2C típica: 0x27 (o 0x3F)
//
// 2. Bus I2C Secundario (Wire1) para MÓDULO ADS1115:
//    SDA_ADS -> GPIO 21
//    SCL_ADS -> GPIO 22
//    Dirección I2C: 0x48
//
// Sensor ZMPT101B conectado al canal A1 del ADS1115.
//
// El LCD actúa como pantalla de estado / monitor de terminal:
//   Fila 1: Estado WiFi / Estado Supabase
//   Fila 2: Lectura de Voltaje RMS en tiempo real (ej: "V: 220.5 V")
// ==============================================================================

// ------------------------------------------------------------------------------
// PINES I2C
// ------------------------------------------------------------------------------
#define SDA_LCD 18
#define SCL_LCD 19

#define SDA_ADS 21
#define SCL_ADS 22

// ------------------------------------------------------------------------------
// OBJETOS I2C
// ------------------------------------------------------------------------------
LiquidCrystal_I2C lcd(0x27, 16, 2);
Adafruit_ADS1115 ads;

// ------------------------------------------------------------------------------
// CREDENCIALES WIFI
// ------------------------------------------------------------------------------
const char* WIFI_SSID     = "Cudy-EC5D";
const char* WIFI_PASSWORD = "72505545";

// ------------------------------------------------------------------------------
// CREDENCIALES SUPABASE
// ------------------------------------------------------------------------------
const char* SUPABASE_URL = "https://nyiyxiwlbhnkbmxncsyc.supabase.co";

const char* SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im55aXl4aXdsYmhua2JteG5jc3ljIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYyNjY1OTIsImV4cCI6MjExMTg0MjU5Mn0.Mr0osLbKUoYzDhIZB3yIwquHtDLiVqqBZbI_Uvmm_u4";

const char* MEDIDOR_ID        = "ELE-0417-LP";
const char* SUMINISTRO_CODIGO = "7734021";

// ------------------------------------------------------------------------------
// CALIBRACIÓN ZMPT101B (Canal A1 de ADS1115)
// ------------------------------------------------------------------------------
const int CANAL_ZMPT   = 1;
const int NUM_MUESTRAS = 200;
const float LSB_ADS    = 0.000125f; // Ganancia GAIN_ONE (+/-4.096V)
float CAL_ZMPT         = 451.25f;
const float UMBRAL_RUIDO = 10.0f;

// Tiempos de muestreo y envío
const unsigned long INTERVALO_ENVIO_MS = 5000;
unsigned long ultimoEnvio = 0;
bool ultimoEnvioExitoso = false;
bool adsConectado = false;

// ==============================================================================
// FUNCIÓN: MEDIR VOLTAJE RMS DESDE ZMPT101B
// ==============================================================================
float medirVoltajeRMS() {
  if (!adsConectado) {
    return 0.0f;
  }

  double suma = 0.0;
  double suma2 = 0.0;

  for (int n = 0; n < NUM_MUESTRAS; n++) {
    int16_t adc = ads.readADC_SingleEnded(CANAL_ZMPT);
    float v = (float)adc * LSB_ADS;

    suma += v;
    suma2 += ((double)v * (double)v);
    delayMicroseconds(50);
  }

  double offset = suma / NUM_MUESTRAS;
  double varianza = (suma2 / NUM_MUESTRAS) - (offset * offset);

  if (varianza < 0.0) {
    varianza = 0.0;
  }

  float vrmsSensor = sqrt(varianza);
  float voltaje = vrmsSensor * CAL_ZMPT;

  if (voltaje < UMBRAL_RUIDO) {
    voltaje = 0.0f;
  }

  return voltaje;
}

// ==============================================================================
// FUNCIÓN: ACTUALIZAR PANTALLA LCD (Terminal de Estado)
// ==============================================================================
void actualizarLCD(float voltaje, bool wifiOk, bool supabaseOk) {
  // Fila 0: Estado del sistema y red
  lcd.setCursor(0, 0);
  if (!wifiOk) {
    lcd.print("WiFi: Conectando");
  } else if (supabaseOk) {
    lcd.print("WiFi:OK | Sube:OK");
  } else {
    lcd.print("WiFi:OK | Sube:--");
  }

  // Fila 1: Lectura directa de Voltaje
  lcd.setCursor(0, 1);
  char linea2[17];
  snprintf(linea2, sizeof(linea2), "V: %5.1f V RMS  ", voltaje);
  lcd.print(linea2);
}

// ==============================================================================
// FUNCIÓN: ENVIAR VOLTAJE A SUPABASE
// ==============================================================================
bool enviarLecturaVoltaje(float voltaje) {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("[WiFi] No conectado. Omitiendo envio a Supabase.");
    return false;
  }

  HTTPClient http;
  String url = String(SUPABASE_URL) + "/rest/v1/lecturas";

  http.begin(url);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("apikey", SUPABASE_ANON_KEY);
  http.addHeader("Authorization", String("Bearer ") + SUPABASE_ANON_KEY);
  http.addHeader("Prefer", "return=minimal");

  String json = "{";
  json += "\"medidor_id\":\"" + String(MEDIDOR_ID) + "\",";
  json += "\"suministro_codigo\":\"" + String(SUMINISTRO_CODIGO) + "\",";
  json += "\"voltaje\":" + String(voltaje, 2) + ",";
  json += "\"lectura_actual_kwh\":0.0,";
  json += "\"consumo_kwh\":0.0,";
  json += "\"estado\":\"REGISTRADO\"";
  json += "}";

  int codigoHTTP = http.POST(json);
  bool exito = (codigoHTTP >= 200 && codigoHTTP < 300);

  if (exito) {
    Serial.printf("[Supabase] Lectura enviada -> %5.1f V | HTTP %d\n", voltaje, codigoHTTP);
  } else {
    Serial.printf("[Supabase] Error HTTP %d: %s\n", codigoHTTP, http.getString().c_str());
  }

  http.end();
  return exito;
}

// ==============================================================================
// SETUP
// ==============================================================================
void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.println("\n==========================================");
  Serial.println("  VATIO IoT - ESP32 Medidor de Luz        ");
  Serial.println("==========================================");

  // 1. INICIALIZAR BUS I2C PRIMARIO (WIRE) EN GPIO 18 y 19 PARA LA PANTALLA LCD
  Wire.begin(SDA_LCD, SCL_LCD, 100000);
  delay(100);

  // Inicializar LCD con secuencia limpia anti-bloqueos
  lcd.init();
  delay(100);
  lcd.backlight();
  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("VATIO IoT INICIO");
  lcd.setCursor(0, 1);
  lcd.print("ESP32 Listo...");
  Serial.println("[Hardware] LCD inicializado en GPIO 18 (SDA) y 19 (SCL).");
  delay(1500);

  // 2. INICIALIZAR BUS I2C SECUNDARIO (WIRE1) EN GPIO 21 y 22 PARA EL ADS1115
  Wire1.begin(SDA_ADS, SCL_ADS, 100000);
  delay(200);

  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("Detectando ADS..");

  adsConectado = false;
  uint8_t dirEncontrada = 0x48;

  // Intentar hasta 5 veces en 0x48 y 0x49 con pausas para estabilización
  for (int intento = 1; intento <= 5; intento++) {
    Serial.printf("[Hardware] Buscando ADS1115 (Intento %d de 5)...\n", intento);
    
    // Probar dirección predeterminada 0x48 (ADDR a GND)
    if (ads.begin(0x48, &Wire1)) {
      adsConectado = true;
      dirEncontrada = 0x48;
      break;
    }
    
    // Probar dirección alternativa 0x49 (si ADDR fue conectado a VDD)
    if (ads.begin(0x49, &Wire1)) {
      adsConectado = true;
      dirEncontrada = 0x49;
      break;
    }

    delay(300);
  }

  if (!adsConectado) {
    Serial.println("[ERROR] No se detecto ADS1115 en 0x48 ni en 0x49 (GPIO 21/22).");
    lcd.setCursor(0, 0);
    lcd.print("ALERTA ADS1115!");
    lcd.setCursor(0, 1);
    lcd.print("Revise ADDR y I2C");
    delay(3000);
  } else {
    ads.setGain(GAIN_ONE);
    ads.setDataRate(RATE_ADS1115_860SPS);
    Serial.printf("[Hardware] ADS1115 OK en 0x%02X sobre Wire1 (GPIO 21/22).\n", dirEncontrada);
    lcd.setCursor(0, 1);
    char buf[17];
    snprintf(buf, sizeof(buf), "ADS: OK (0x%02X)", dirEncontrada);
    lcd.print(buf);
    delay(1200);
  }

  // 3. CONECTAR WIFI
  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("Conectando WiFi:");
  lcd.setCursor(0, 1);
  lcd.print(WIFI_SSID);

  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  int intentos = 0;
  while (WiFi.status() != WL_CONNECTED && intentos < 20) {
    delay(500);
    Serial.print(".");
    intentos++;
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\n[WiFi] Conectado exitosamente.");
    Serial.print("[WiFi] IP asignada: ");
    Serial.println(WiFi.localIP());

    lcd.clear();
    lcd.setCursor(0, 0);
    lcd.print("WiFi CONECTADO");
    lcd.setCursor(0, 1);
    lcd.print(WiFi.localIP().toString());
    delay(1500);
  } else {
    Serial.println("\n[WiFi] Sin conexion inmediata. Reintentando en segundo plano...");
    lcd.clear();
    lcd.setCursor(0, 0);
    lcd.print("WiFi PENDIENTE");
    lcd.setCursor(0, 1);
    lcd.print("Modo Offline");
    delay(1200);
  }

  lcd.clear();
}

// ==============================================================================
// LOOP PRINCIPAL
// ==============================================================================
void loop() {
  // Reintento de WiFi automático si se pierde
  if (WiFi.status() != WL_CONNECTED) {
    WiFi.reconnect();
  }

  // Intentar reconectar el ADS1115 si hubo fallo en el arranque
  if (!adsConectado) {
    if (ads.begin(0x48, &Wire1) || ads.begin(0x49, &Wire1)) {
      adsConectado = true;
      ads.setGain(GAIN_ONE);
      ads.setDataRate(RATE_ADS1115_860SPS);
      Serial.println("[Hardware] ADS1115 auto-recuperado con exito.");
    }
  }

  bool wifiOk = (WiFi.status() == WL_CONNECTED);

  // Muestreo y actualización periódica
  if (millis() - ultimoEnvio >= INTERVALO_ENVIO_MS) {
    ultimoEnvio = millis();

    float voltajeRMS = medirVoltajeRMS();

    Serial.printf("[Lectura] Voltaje RMS: %5.1f V | WiFi: %s\n", 
                  voltajeRMS, wifiOk ? "OK" : "DESCONECTADO");

    // Enviar a Supabase si hay red
    if (wifiOk) {
      ultimoEnvioExitoso = enviarLecturaVoltaje(voltajeRMS);
    } else {
      ultimoEnvioExitoso = false;
    }

    // Actualizar visualización en el LCD (Terminal)
    actualizarLCD(voltajeRMS, wifiOk, ultimoEnvioExitoso);
  }

  delay(40);
}
