# Contención urgente de credenciales · Bracket Unity

Estado inicial del 23 de diciembre de 2026. **Incidente abierto.** La clave heredada de administración apareció en el historial público y coincide con la local. El token histórico de Hugging Face difiere del local. No se ha confirmado abuso ni revocación. No guardar valores, huellas, JWT, capturas de consolas ni respuestas de Auth en incidencias o CI.

## Orden de actuación

1. Con autorización del propietario, preservar registros de Auth, administración, Storage, facturación, Edge y Hugging Face desde febrero de 2026. Registrar periodos sin datos. Revisar cambios de usuarios, roles, objetos y volumen de llamadas. Limitar accesos operativos al responsable del incidente. No reutilizar la credencial antigua para comprobarla.
2. Identificar el token histórico en la cuenta emisora por inventario privado. Revocar de inmediato con autorización, sin esperar la migración de Supabase. No se encontraron consumidores actuales de VITE_HF_API_KEY en la aplicación. Si hay consumidores externos, sustituir por un token independiente de alcance mínimo, únicamente en servidor. Si no se puede atribuir inequívocamente, acordar con el propietario la rotación del conjunto afectado. Verificar retirada en el panel y revisar uso y cargos.
3. En Supabase comprobar disponibilidad de claves modernas. Crear un secreto de servidor dedicado por consumidor y separar los proyectos de producción y pruebas. La existencia de una clave publicable no certifica la existencia ni el uso de la secreta. Nunca introducir secretos en variables NEXT_PUBLIC, VITE, argumentos CLI, informes o chats.
4. Con autorización de infraestructura, preparar los destinos indicados abajo. Probar en un entorno aislado. Ante indicios de abuso activo, priorizar la retirada urgente incluso si requiere una ventana de indisponibilidad acordada. No esperar al saneamiento del historial.
5. Previa autorización explícita, desplegar Edge y Next con las nuevas claves. Validar sesión, renovación, administración, consulta pública, Storage y OCR con datos sintéticos. Revisar tareas programadas, webhooks, integraciones externas, vistas previas y despliegues que podrían reactivarse. Sustituir los consumidores heredados y excluir versiones antiguas de la reversión.
6. Con autorización de revocación, desactivar en Supabase las claves heredadas anon y service_role. Confirmar estado desactivado en el panel, registrar fecha, responsable y pruebas posteriores con claves nuevas. No confundir la desactivación con la rotación del secreto de firma JWT. Si el proveedor requiere acciones adicionales para invalidar tokens o sesiones, evaluar el impacto y obtener autorización específica. Eliminar las variables heredadas locales y remotas tras verificar el cambio.
7. Revisar copias, artefactos, forks y cachés. Reescribir historial solo con autorización diferenciada y coordinación de colaboradores. No restaurar claves comprometidas en una reversión. Revertir únicamente a compilaciones compatibles con claves nuevas.

## Matriz de configuración

| Entorno | Preparación | Evidencia de cierre |
|---|---|---|
| Next en Vercel | Reemplazar VITE_APP_SUPABASE_URL y VITE_APP_SUPABASE_ANON_KEY por NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY. Sustituir SUPABASE_SERVICE_ROLE_KEY por SUPABASE_SECRET_KEY sensible y solo de servidor. Los tres nombres antiguos estaban presentes al revisar. | Compilación nueva. Producción y Preview con destinos distintos. Ningún secreto privilegiado en el cliente. |
| Desarrollo | Configuración moderna en .env.local ignorado. Retirar el .env histórico tras la sustitución. Las pruebas usan valores sintéticos. | Pruebas sobre proyecto desechable. |
| Edge | SUPABASE_URL y mapas JSON SUPABASE_PUBLISHABLE_KEYS y SUPABASE_SECRET_KEYS inyectados por la plataforma. Usar el nombre default o seleccionar con APP_PUBLISHABLE_KEY_NAME y APP_SECRET_KEY_NAME. Solo manage-delegate-account requiere secreto. Los dos escáneres usan la clave pública y el JWT de usuario. Mantener verify_jwt, cuotas obligatorias y orígenes exactos por entorno. | Probar las tres funciones con sesión de usuario vigente y cuentas inactivas. Comprobar CORS, límites y que no se aceptan claves de API como sesión. |
| Verificación de OCR | Inyectar EDGE_VERIFY_ACCESS_TOKEN de usuario efímero en el proceso de prueba junto con las variables públicas modernas. Sin privilegios de servicio. No guardar el token en archivos. | Usar documentos sintéticos. No imprimir cabeceras o cuerpos de error del proveedor. |

## Referencias de operación

[Migración de Supabase](https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys) · [Gestión de tokens de Hugging Face](https://huggingface.co/docs/hub/security-tokens) · [Entornos de Vercel](https://vercel.com/docs/environment-variables) · [Retirada de datos sensibles en GitHub](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository).
