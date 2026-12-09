-- NEUTRALIZACIÓN de la copia local del respaldo de producción.
-- Segunda barrera contra envíos reales: aunque fallara el interruptor MODO_SALIENTE,
-- no quedaría ningún token push, teléfono, correo ni sesión de WhatsApp real a quien escribir.
-- Se ejecuta UNA vez, justo después de restaurar, y solo contra la base local rapix_dic.
-- Este archivo no contiene datos reales: todo se genera a partir del orden de las filas.

\set ON_ERROR_STOP on
BEGIN;

-- Candado: se niega a correr en cualquier base que no sea la copia local.
DO $$
BEGIN
  IF current_database() <> 'rapix_dic' THEN
    RAISE EXCEPTION 'neutralizar.sql solo se ejecuta en rapix_dic (actual: %)', current_database();
  END IF;
END $$;

-- 1. Tokens de dispositivo (push) y de sesión/recuperación/verificación.
TRUNCATE tokens_dispositivo,
         tokens_refresco,
         tokens_recuperacion_contrasena,
         tokens_verificacion_correo;

-- 2. WhatsApp: credenciales de la sesión vinculada, chats, contactos y mensajes,
--    y las conversaciones del bot que cuelgan de esos chats.
TRUNCATE auth_state_whatsapp,
         sesiones_whatsapp,
         reacciones_mensaje_whatsapp,
         confirmacion_entrega_intercambios,
         confirmaciones_entrega_conversacion,
         mensajes_whatsapp,
         participantes_grupo_whatsapp,
         chats_whatsapp,
         contactos_whatsapp
         CASCADE;

-- 3. Usuarios: correo y teléfono ficticios, únicos y estables.
WITH numerados AS (
  SELECT id, row_number() OVER (ORDER BY "creadoEn", id) AS n FROM usuarios
)
UPDATE usuarios u
   SET email    = 'usuario-' || lpad(numerados.n::text, 4, '0') || '@example.com',
       telefono = CASE WHEN u.telefono IS NULL THEN NULL
                       ELSE '+5032000' || lpad(numerados.n::text, 4, '0') END
  FROM numerados
 WHERE numerados.id = u.id;

UPDATE perfiles_repartidor
   SET "telefonoEmergencia" = '+50320009999'
 WHERE "telefonoEmergencia" IS NOT NULL;

-- 4. Destinatarios de los pedidos.
WITH numerados AS (
  SELECT id, row_number() OVER (ORDER BY "creadoEn", id) AS n FROM pedidos
)
UPDATE pedidos p
   SET "telefonoCliente" = '+5032100' || lpad(numerados.n::text, 4, '0'),
       "emailCliente"    = NULL
  FROM numerados
 WHERE numerados.id = p.id;

-- 5. Notificaciones históricas: el destino guarda correos o teléfonos E.164,
--    y los datos pueden incluir códigos de recuperación.
UPDATE notificaciones SET destino = NULL WHERE destino IS NOT NULL;
UPDATE notificaciones SET datos = '{}'::jsonb WHERE canal = 'EMAIL';

-- 6. Cuentas bancarias: número ficticio de 10 dígitos.
WITH numerados AS (
  SELECT id, row_number() OVER (ORDER BY creado_en, id) AS n FROM cuentas_bancarias
)
UPDATE cuentas_bancarias c
   SET numero_cuenta = '9' || lpad(numerados.n::text, 9, '0')
  FROM numerados
 WHERE numerados.id = c.id;

-- 7. Auditoría: los metadatos pueden arrastrar correos, teléfonos o IP.
UPDATE registros_auditoria SET metadatos = NULL WHERE metadatos IS NOT NULL;

COMMIT;

-- Comprobación: todo debe salir en 0.
SELECT 'tokens_dispositivo' AS comprobacion, count(*) AS restantes FROM tokens_dispositivo
UNION ALL SELECT 'sesiones_whatsapp', count(*) FROM sesiones_whatsapp
UNION ALL SELECT 'auth_state_whatsapp', count(*) FROM auth_state_whatsapp
UNION ALL SELECT 'correos no ficticios', count(*) FROM usuarios WHERE email NOT LIKE '%@example.com'
UNION ALL SELECT 'telefonos de usuario no ficticios', count(*) FROM usuarios WHERE telefono IS NOT NULL AND telefono NOT LIKE '+5032000%'
UNION ALL SELECT 'telefonos de destinatario no ficticios', count(*) FROM pedidos WHERE "telefonoCliente" NOT LIKE '+5032100%'
UNION ALL SELECT 'correos de destinatario', count(*) FROM pedidos WHERE "emailCliente" IS NOT NULL
UNION ALL SELECT 'destinos en notificaciones', count(*) FROM notificaciones WHERE destino IS NOT NULL;
