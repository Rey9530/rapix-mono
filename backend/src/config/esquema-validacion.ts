import Joi from 'joi';

// Variables validadas al arranque. Cada tarea suma las suyas:
//   1.1  → NODE_ENV, PORT, API_PREFIX, FRONTEND_URL, DATABASE_URL
//   1.3  → JWT_ACCESS_SECRET, JWT_ACCESS_EXPIRES, JWT_REFRESH_SECRET, JWT_REFRESH_EXPIRES
//   1.10 → REDIS_HOST, REDIS_PORT, THROTTLE_TTL, THROTTLE_LIMIT
// Mapbox, SMTP, MinIO, Firebase, WhatsApp se añaden cuando su tarea llega.
export const esquemaValidacionEnv = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'staging', 'production', 'test')
    .required(),
  PORT: Joi.number().default(3000),
  API_PREFIX: Joi.string().default('api/v1'),
  FRONTEND_URL: Joi.string().optional().allow(''),
  DATABASE_URL: Joi.string().required(),

  JWT_ACCESS_SECRET: Joi.string().min(32).required(),
  JWT_ACCESS_EXPIRES: Joi.string().default('15m'),
  JWT_REFRESH_SECRET: Joi.string().min(32).required(),
  JWT_REFRESH_EXPIRES: Joi.string().default('7d'),

  REDIS_HOST: Joi.string().default('localhost'),
  REDIS_PORT: Joi.number().default(6379),
  THROTTLE_TTL: Joi.number().default(60),
  THROTTLE_LIMIT: Joi.number().default(100),

  // Fase 8 — Mapas (proxy Mapbox Optimization). Opcional al arranque:
  // si falta o queda como placeholder, el endpoint responde 500 con mensaje claro.
  MAPBOX_TOKEN: Joi.string().optional().allow(''),
  // Máximo de cálculos de ruta con Mapbox por usuario y día. Al superarlo, o
  // si falta el token, el endpoint responde con una ruta aproximada (orden
  // por cercanía y trazado en línea recta). Es el tope de costo.
  MAPAS_LIMITE_DIARIO_POR_USUARIO: Joi.number().integer().min(0).default(300),

  // Fase 6 — Notificaciones (todas opcionales: el adapter degrada
  // a FALLIDO con `mensajeError = CANAL_NO_CONFIGURADO` si faltan).
  // WhatsApp Cloud API: las usa la coordinación de entrega cuando
  // COORDINACION_ENTREGA_CANAL=cloud-api (ver más abajo). El canal WHATSAPP de
  // las notificaciones sigue enviando por Baileys.
  WHATSAPP_API_VERSION: Joi.string().default('v20.0'),
  WHATSAPP_PHONE_NUMBER_ID: Joi.string().optional().allow(''),
  WHATSAPP_ACCESS_TOKEN: Joi.string().optional().allow(''),
  SMTP_HOST: Joi.string().default('localhost'),
  SMTP_PORT: Joi.number().default(1025),
  SMTP_SECURE: Joi.boolean().truthy('true').falsy('false').default(false),
  SMTP_USER: Joi.string().optional().allow(''),
  SMTP_PASSWORD: Joi.string().optional().allow(''),
  SMTP_FROM_EMAIL: Joi.string().email().default('no-reply@delivery.com'),
  SMTP_FROM_NAME: Joi.string().default('Rapix'),

  // Driver de correo: 'mailgun' (default) usa la API HTTP de Mailgun;
  // 'smtp' deja activo el adaptador nodemailer legacy como fallback.
  // SMTP se removera en una tarea posterior una vez Mailgun este estable.
  MAIL_DRIVER: Joi.string().valid('mailgun', 'smtp').default('mailgun'),
  MAILGUN_API_KEY: Joi.string().when('MAIL_DRIVER', {
    is: 'mailgun',
    then: Joi.string().min(1).required(),
    otherwise: Joi.string().optional().allow(''),
  }),
  MAILGUN_DOMAIN: Joi.string().when('MAIL_DRIVER', {
    is: 'mailgun',
    then: Joi.string().hostname().required(),
    otherwise: Joi.string().optional().allow(''),
  }),
  MAILGUN_REGION: Joi.string().valid('us', 'eu').default('us'),
  MAILGUN_FROM: Joi.string().when('MAIL_DRIVER', {
    is: 'mailgun',
    then: Joi.string().min(1).required(),
    otherwise: Joi.string().optional().allow(''),
  }),
  MAILGUN_SANDBOX: Joi.boolean().truthy('true').falsy('false').default(false),

  // Recuperación de contraseña — código corto enviado por correo (Fase 1).
  RECUPERACION_CONTRASENA_TTL_MINUTOS: Joi.number()
    .integer()
    .min(1)
    .default(15),
  RECUPERACION_CONTRASENA_MAX_INTENTOS: Joi.number()
    .integer()
    .min(1)
    .default(5),

  FIREBASE_PROJECT_ID: Joi.string().optional().allow(''),
  FIREBASE_PRIVATE_KEY: Joi.string().optional().allow(''),
  FIREBASE_CLIENT_EMAIL: Joi.string().optional().allow(''),
  NOTIFICACIONES_LIMITE_HORA: Joi.number().default(20),

  // Fase 8 — WhatsApp Baileys.
  WHATSAPP_BAILEYS_HABILITADO: Joi.boolean()
    .truthy('true')
    .falsy('false')
    .default(true),
  WHATSAPP_BAILEYS_NAVEGADOR_NOMBRE: Joi.string().default('Rapix'),
  WHATSAPP_BAILEYS_TASA_MAX_POR_SEG: Joi.number().default(1),
  WHATSAPP_BAILEYS_RAFAGA_MAX: Joi.number().default(5),
  WHATSAPP_BAILEYS_LOG_LEVEL: Joi.string()
    .valid('trace', 'debug', 'info', 'warn', 'error', 'fatal', 'silent')
    .default('warn'),

  // Confirmacion de entrega por IA (OpenAI). OPENAI_API_KEY queda opcional:
  // si falta, el clasificador degrada a AMBIGUO con respuesta generica y
  // el backend levanta igual (util en dev/test).
  OPENAI_API_KEY: Joi.string().min(1).optional().allow(''),
  OPENAI_MODEL_CONFIRMACION_ENTREGA: Joi.string().default('gpt-4o-mini'),
  CONFIRMACION_ENTREGA_TIMEOUT_MINUTOS: Joi.number()
    .integer()
    .min(1)
    .max(1440)
    .default(60),

  // «Escanear viñeta» (IA de vision de Anthropic). Sin ANTHROPIC_API_KEY el
  // endpoint responde 503 y el backend levanta igual. ANTHROPIC_BASE_URL solo
  // se usa en pruebas locales, para apuntar a un servidor simulado.
  ANTHROPIC_API_KEY: Joi.string().optional().allow(''),
  ANTHROPIC_BASE_URL: Joi.string().uri().optional().allow(''),
  ANTHROPIC_MODELO_VINETAS: Joi.string().default('claude-sonnet-5-5'),
  ESCANEO_VINETA_TIEMPO_MAXIMO_MS: Joi.number()
    .integer()
    .min(1000)
    .max(60000)
    .default(20000),

  // Coordinación de entrega con el destinatario al pasar a RECOGIDO.
  //   baileys   → flujo anterior (módulo confirmacion-entrega, WhatsApp Web).
  //   cloud-api → flujo nuevo (módulo coordinacion-entrega, WhatsApp Cloud API).
  //   apagado   → no se escribe al destinatario.
  COORDINACION_ENTREGA_CANAL: Joi.string()
    .valid('baileys', 'cloud-api', 'apagado')
    .default('baileys'),
  // Minutos sin respuesta para el recordatorio y para cerrar «sin respuesta».
  COORDINACION_ENTREGA_RECORDATORIO_MINUTOS: Joi.number()
    .integer()
    .min(1)
    .max(1440)
    .default(30),
  COORDINACION_ENTREGA_CIERRE_MINUTOS: Joi.number()
    .integer()
    .min(2)
    .max(2880)
    .default(60),
  // Modelo que interpreta las respuestas del destinatario (solo clasifica).
  ANTHROPIC_MODELO_COORDINACION: Joi.string().default('claude-haiku-5-5'),
  // WhatsApp Cloud API. Usa también WHATSAPP_PHONE_NUMBER_ID,
  // WHATSAPP_ACCESS_TOKEN y WHATSAPP_API_VERSION (más arriba).
  //   WHATSAPP_APP_SECRET: valida la firma de los webhooks entrantes.
  //   WHATSAPP_WEBHOOK_VERIFY_TOKEN: el que se escribe al registrar el webhook.
  //   WHATSAPP_CLOUD_URL_BASE: solo para pruebas contra un servidor simulado.
  //   WHATSAPP_LISTA_BLANCA: teléfonos (con código de país, separados por
  //     coma) a los que sí se envía. Fuera de producción es obligatoria: sin
  //     ella no sale nada aunque MODO_SALIENTE sea `real`.
  WHATSAPP_APP_SECRET: Joi.string().optional().allow(''),
  WHATSAPP_WEBHOOK_VERIFY_TOKEN: Joi.string().optional().allow(''),
  WHATSAPP_CLOUD_URL_BASE: Joi.string()
    .uri()
    .default('https://graph.facebook.com'),
  WHATSAPP_LISTA_BLANCA: Joi.string().optional().allow(''),

  // Aviso por Telegram cuando una coordinación pasa a una persona (W2).
  //   TELEGRAM_BOT_TOKEN: token del bot (@BotFather). Vacío → no se avisa.
  //   TELEGRAM_CHAT_ID: identificador del grupo del equipo donde está el bot.
  //   URL_PANEL_ADMIN: dirección del panel, sin barra final, para el enlace
  //     a la conversación. No sirve FRONTEND_URL: es la lista de orígenes CORS.
  TELEGRAM_BOT_TOKEN: Joi.string().optional().allow(''),
  TELEGRAM_CHAT_ID: Joi.string().optional().allow(''),
  URL_PANEL_ADMIN: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .optional()
    .allow(''),

  // Interruptor global de envios salientes (push, correo, WhatsApp, SMS).
  // `dry-run` registra en el log lo que se habria enviado y no envia nada.
  // Sin valor: `real` solo si NODE_ENV=production; en cualquier otro entorno,
  // `dry-run`. Ver comun/compuerta-saliente.
  MODO_SALIENTE: Joi.string().valid('real', 'dry-run').optional(),
  // `false` apaga las tareas programadas (@Cron).
  CRON_HABILITADO: Joi.boolean().truthy('true').falsy('false').default(true),
});
