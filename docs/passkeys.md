# Llaves de acceso

Entra con tu cuenta habitual y abre **Configuración → Llaves de acceso → Crear llave de acceso**. La próxima vez, usa **Usar llave de acceso** en el login. El dispositivo puede confirmar con Face ID, huella o PIN. Desde Configuración también puedes eliminar una llave registrada. El acceso por correo y contraseña, Google y la recuperación de contraseña siguen disponibles.

## Producción y transición

| Ajuste | Dominio canónico | Reversión |
| --- | --- | --- |
| Supabase `webauthn_rp_id` | `bracketunity.com` | `futbolapp.vercel.app` |
| Supabase `webauthn_rp_origins` y origen del cliente | `https://bracketunity.com` | `https://futbolapp.vercel.app` |
| Despliegue de Vercel del 26 de diciembre de 2026 | `dpl_Hk9iJzTwBWTa3H5rkN5M5GzXs1L8` | `dpl_8VT67MJPJAPNRXMEPUk8bb1415po` |

La aplicación utiliza exclusivamente las [passkeys nativas de Supabase](https://supabase.com/docs/guides/auth/passkeys). Cada llave queda vinculada a su RP ID. Solo un origen muestra los controles por compilación. El Site URL sigue en `https://bracketunity.com` durante la transición y la reversión. Mantener operativo el alias anterior sin 308.

La versión de transición usa la base publicada `56dba35` con los cambios de `src/lib/auth/passkeys.js` y `src/components/organismos/auth/PasskeySettings.jsx`. La rama local de auditoría es anterior a varias correcciones de seguridad. Integrar esos dos archivos en la rama vigente antes de futuros despliegues. Evitar publicar la rama de auditoría completa.

Las variables públicas se fijan al compilar. El despliegue de transición usó `NEXT_PUBLIC_PASSKEY_ORIGIN=https://bracketunity.com` y `NEXT_PUBLIC_PASSKEY_PROTECT_BEFORE=2026-12-26T22:54:07Z`. Conservar el mismo límite en las siguientes compilaciones mientras se necesite la protección. Esta fecha impide eliminar desde la interfaz las entradas anteriores al corte. Es una precaución de interfaz, sin cambios de permisos en Auth. La fecha no acredita el RP de una credencial. Conservar la llave antigua también en el dispositivo.

### Criterios antes y después del corte

1. Verificar que el titular entra por contraseña o Google en el dominio canónico y que la sesión nueva pertenece al UUID de la llave anterior. Mantener abierta esa sesión durante la operación. Registrar la versión anterior, sus dos ajustes de WebAuthn, el inventario y las referencias de permisos y datos sin exportar identificadores de credenciales.
2. Probar la compilación aislada. Suspender el cambio ante diferencias de código ajenas a la migración, cambios de titular, sesiones sin validar o errores de autenticación. Coordinar la promoción de la versión preparada con el cambio exclusivo de los dos campos de WebAuthn. Leerlos de nuevo.
3. Recargar Configuración en la sesión alternativa, crear la nueva llave y probarla en una ventana privada independiente. Verificar la nueva fecha de uso y la sesión por passkey del mismo UUID. Comprobar el perfil, los permisos, la información del panel, las políticas RLS, la firma ES256 y las tres funciones con CORS. Conservar ambas credenciales.

### Reversión coordinada

Si falla el registro o el acceso independiente, o cambian las autorizaciones, detener el alta de nuevas llaves y mantener abierta la sesión alternativa. Confirmar que la versión activa es la de esta transición para no sobrescribir una versión posterior.

1. Restaurar juntos los dos campos de WebAuthn de la columna de reversión en Supabase Auth. Mantener passkeys habilitadas, sin tocar el emisor, las claves JWT, las URL de retorno ni otros métodos.
2. Promover el despliegue anterior con `vercel promote dpl_8VT67MJPJAPNRXMEPUk8bb1415po --scope team_3SqKOVvifkZJjITLfxobVQPm` en el proyecto `new-app-fut`. Comprobar los dos alias y los dos ajustes efectivos. Si falla un paso, reconciliar ambos sistemas antes de repetirlo.
3. Probar la llave anterior en su dominio, la sesión alternativa en el canónico y los controles de acceso. Las llaves del dominio nuevo quedan inactivas durante la reversión. No borrar ninguna entrada ni alterar DNS o redirecciones.

## Pruebas locales

Ejecutar `node --test tests/passkeys.test.js` y `npx playwright test --config=playwright.passkeys.config.js` con Chromium disponible. La segunda orden compila con valores ficticios. Usa un autenticador virtual CTAP2, los componentes reales, el SDK de Supabase y respuestas de servidor simuladas. Todas las páginas de prueba se sirven desde loopback. No usar esa compilación para desplegar. La prueba de un dispositivo real sigue siendo necesaria.

Usa el Supabase local de este repositorio y apunta el cliente de Next.js a ese proyecto. Define `NEXT_PUBLIC_PASSKEY_ORIGIN=http://localhost:3000` y abre ese mismo origen en el navegador. El identificador del Supabase local es `localhost`. Para probar en un teléfono, usa un despliegue HTTPS con el origen autorizado en su proyecto de Supabase.
