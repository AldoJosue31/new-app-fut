# Llaves de acceso

Entra con tu cuenta habitual y abre **Configuración → Llaves de acceso → Crear llave de acceso**. La próxima vez, usa **Usar llave de acceso** en el login. El dispositivo puede confirmar con Face ID, huella o PIN. Desde Configuración también puedes eliminar una llave registrada. El acceso por correo y contraseña, Google y la recuperación de contraseña siguen disponibles.

## Producción

Supabase Auth tiene activadas las passkeys para `https://futbolapp.vercel.app`, con `futbolapp.vercel.app` como identificador WebAuthn. La aplicación muestra los controles en ese origen de forma predeterminada. Si cambia el dominio, actualiza el origen en Supabase y configura `NEXT_PUBLIC_PASSKEY_ORIGIN` antes de compilar. Cambiar el identificador WebAuthn requiere que los usuarios registren de nuevo sus llaves. [Configuración de passkeys en Supabase](https://supabase.com/docs/guides/auth/passkeys)

## Pruebas locales

Usa el Supabase local de este repositorio y apunta el cliente de Next.js a ese proyecto. Define `NEXT_PUBLIC_PASSKEY_ORIGIN=http://localhost:3000` y abre ese mismo origen en el navegador. El identificador del Supabase local es `localhost`. Para probar en un teléfono, usa un despliegue HTTPS con el origen autorizado en su proyecto de Supabase.
