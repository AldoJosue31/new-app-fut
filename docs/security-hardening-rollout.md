# Endurecimiento de Supabase, RLS y CORS

## Contrato de acceso

| Recurso | Anonimo | Usuario autenticado activo | Service role |
| --- | --- | --- | --- |
| Pagina publica de torneo | RPC `get_public_tournament_bundle` | Mismo RPC | Acceso interno |
| Tablas de liga, division y competencia | Sin privilegios de tabla | Solo ligas administradas o delegadas | Acceso completo |
| Tablas sensibles | Sin privilegios de tabla | RLS existente por rol, liga, equipo o identidad | Acceso completo |
| Bucket `logos` | Lectura del bucket publico | Escritura limitada por ruta y RLS | Acceso interno |
| Escaneres OCR | No permitido | JWT activo y cuota por usuario | No es un flujo de usuario |

La migracion `20260731233143_harden_public_access_and_edge_rate_limits.sql`
mantiene intactos los permisos DML de `authenticated`. Solo elimina la lectura
anonima directa y sustituye las lecturas publicas incondicionales por alcance de
liga. Esto evita cambiar las operaciones de administradores y delegados.

## Configuracion Edge

Definir estos secretos antes de desplegar las funciones:

```text
EDGE_ALLOWED_ORIGINS=https://preview-estable.example,https://app.example,http://localhost:3000
```

`EDGE_ALLOWED_ORIGINS` acepta origenes exactos separados por comas. Si el
frontend local invoca las Edge Functions remotas, los origenes locales que se
usen en los puertos 3000, 4173 y 5173 deben agregarse al mismo secreto. Evitar comodines.

Los limites de ventana fija son:

- `procesar-cedula`: 20 solicitudes por usuario activo cada 10 minutos.
- `procesar-rol-juego`: 10 solicitudes por usuario activo cada 10 minutos.

Las cuotas se aplican siempre. Si falla la comprobación, se deniega la lectura remota. Al excederlas, se devuelve 429 con Retry-After.

## Orden de despliegue

1. Crear o reutilizar una rama Supabase aislada.
2. Aplicar la migracion y ejecutar `supabase/tests/security_access_matrix.sql`.
3. Probar como admin, manager y delegate: dashboard, equipos, jugadores,
   torneos, jornadas, resultados y exportaciones.
4. Probar como anonimo un torneo publico y uno privado mediante el RPC. Confirmar
   que las consultas REST directas a tablas respondan 401/403.
5. Configurar un alias Preview estable en `EDGE_ALLOWED_ORIGINS` y desplegar las
   tres Edge Functions con `verify_jwt = true`.
6. Comprobar respuestas 401, 403, 429, 5xx y volumen de llamadas en pruebas aisladas.
7. Autorizar por separado cualquier despliegue a producción.
8. Ejecutar los asesores de seguridad y rendimiento de Supabase.

## Reversión

Usar solo versiones compatibles con las claves modernas y el almacenamiento privado. Nunca abrir acceso entre ligas ni desactivar cuotas para revertir.

## Retiro de la funcion heredada

`manage-delegate-account` se mantiene como artefacto de rollback mientras tenga
trafico. No debe eliminarse hasta observar cero invocaciones funcionales durante
una ventana acordada y comprobar que `/api/delegates/account` conserva cambios
de Auth, auditoria y notificaciones. Mientras exista, comparte la misma lista
CORS exacta y conserva `verify_jwt = true`.
