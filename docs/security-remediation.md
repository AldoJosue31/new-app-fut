# Bracket Unity · Evidencias de remediación

23 de diciembre de 2026 · Rama local `security/bracket-unity-remediation-f78e18ef` · Base `f78e18ef`

**Estado de lanzamiento — pendiente de contención.** La rama está preparada para evaluación aislada. No se ha aplicado ningún cambio a la infraestructura ni se han revocado claves, reescrito el historial o publicado despliegues. El [plan de contención](security-containment.md) detalla responsables, dependencias y secuencia.

## Estado por hallazgo

| Prioridad | Evidencia de esta rama | Pendiente para cerrar |
|---|---|---|
| Crítica · secretos | Se verificó por metadatos que existen una clave publicable, una secreta y dos heredadas en el proyecto Supabase. Las dos modernas tienen el nombre default esperado por Edge. El código de ejecución de Next y Edge ya no consulta claves heredadas. Las pruebas comprueban separación de claves, selección por nombre, configuración inválida y denegación sin sesión. Se inspeccionaron los 144 archivos JavaScript estáticos de la compilación local sin encontrar los patrones privilegiados buscados. | La existencia de claves nuevas no demuestra que estén en uso ni que las antiguas estén desactivadas. La asignación en Vercel sigue siendo la anterior. El proyecto conectado solo tiene main. Preview queda en espera por decisión del propietario. El navegador disponible no tiene sesión en Hugging Face y el conector no expuso gestión de tokens. No se pudo atribuir inequívocamente el token histórico. |
| Alta · componentes | Next 16.5.3, sharp 0.35.6, cross-spawn 7.1.2, Zod instalado 4.6.7, ws 8.23.4 y protobufjs 7.6.6 en los locks de escaneo. npm pasó de 13 paquetes señalados a 0 en el árbol completo y de 11 a 0 en producción. Los cuatro locks Deno terminaron sin avisos. | IMG.LY 1.7.0 incorpora Zod 3.24.2 en su distribución. El override de npm actualiza la dependencia instalada y no altera esa copia. El adaptador solo admite Blob de imagen y no pasa opciones de usuario al validador. Pendiente versión corregida del proveedor o reemplazo funcional verificado. Comprobar el modelo real y la eliminación de fondo antes de promocionar. [Aviso de Zod](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5). |
| Alta · fotos | La migración 20261223090000 crea un bucket privado y restringe cargas antiguas. La ruta en app/api/player-photos consulta el permiso del equipo mediante el cliente de usuario. El servidor recodifica WebP, evita almacenar firmas y no publica el original. Solo libera sin sesión el recorte referenciado por el jugador del mismo equipo. Las pruebas cubren dos ligas, perfil inactivo, rol anónimo, delegado, original, propuesta pendiente y recorte autorizado. | Aplicar primero en un entorno aislado. Probar carga, edición, aprobación, exportación, limpieza y retirada de objetos existentes con el procedimiento inferior. La política de publicación de recortes oficiales conserva la visibilidad anterior. |
| Alta · autorización | El workspace exige requireManager y conserva la condición de propietario. SSR, estado de cliente y actualizaciones de sesión rechazan perfiles eliminados. Se comprobó el rechazo antes de usar el cliente administrativo y el bloqueo de perfiles eliminados. | Confirmar revocación de sesiones existentes en Auth y aislamiento con identidades reales de prueba. Se mantiene la regla existente de suspensión diferenciada del administrador. |
| Media · contraseñas | Mínimo de ocho en altas y cambios revisados, reglas locales de Auth y recuperación alineadas. Se activó secure_password_change en la configuración local. | La comprobación de contraseñas filtradas es una opción del proveedor. Debe habilitarse y verificarse en el proyecto real o implementarse una alternativa equivalente. No se activó MFA ni se cambió el flujo de confirmación administrativa. |
| Media · SQL y despliegues | La matriz inspecciona las funciones públicas y las internas de result_approval. PGlite ejecutó los tres scripts SQL y los controles de fotos usando un esquema mínimo y migraciones seleccionadas. CI incorpora estos tests, auditorías y exclusión de archivos de entorno. | Reconstruir el esquema completo de la instancia aislada y reconciliar la versión 20260922064400. Revalidar fuentes desplegadas de Edge. No se modificó el historial remoto de migraciones. |

### Límites adicionales

Se incorporaron restricciones de marcos, base URI, objetos, MIME y referencias. No se validó la configuración final del CDN ni una CSP completa de scripts. El adaptador privado delega la lectura del JSON al controlador y limita los cuerpos a 64 KiB. Las cuotas Edge ya no admiten desactivación mediante variables y los orígenes deben declararse individualmente. Los scripts de OCR requieren una sesión efímera normal y consumen cuota. No se enviaron documentos a terceros.

Las observaciones y configuración incluidas en el torneo público, y el alcance de calendarios y plantillas compartidos en una división, requieren decisiones de publicación del propietario. Se mantuvieron los contratos existentes. Los tests locales no acreditan esos criterios ni la retención de datos de IA, integridad de backups, exhaustividad de logs o ausencia de abuso histórico.

## Transición de fotografías existentes

1. Probar en un proyecto desechable con datos sintéticos. La migración bloquea las nuevas escrituras del cliente antiguo en logos/players. Coordinar la aplicación con el cambio del cliente para evitar interrumpir altas. El bucket nuevo requiere la ruta de servidor y la clave secreta nueva.
2. Con autorización específica para el destino, inyectar en el proceso NEXT_PUBLIC_SUPABASE_URL y SUPABASE_SECRET_KEY mediante el gestor de secretos. No introducir valores en argumentos. Ejecutar `node scripts/migrate-player-photos.mjs` para un inventario de referencias de jugadores y solicitudes. Solo informa recuentos. Comparar por separado con el inventario de Storage para identificar huérfanos y rutas heredadas fuera del patrón.
3. Con respaldo verificado, autorización de escritura y ventana coordinada, definir APPROVED_PHOTO_TARGET con el hostname exacto y usar la opción `--copy-and-relink`. La herramienta recodifica las imágenes, compara los bytes de destino y actualiza solo registros sin cambios concurrentes. Cada fallo incrementa review. Conservar copias antiguas hasta validar el resultado. Un conflicto puede dejar objetos privados huérfanos. Revisarlos antes de cualquier limpieza.
4. Repetir inventario, resolver registros no reconocidos, revisar cambios de equipo y probar enlaces. Confirmar que una sesión de otra liga no obtiene originales y que las propuestas pendientes no se entregan a visitantes. Verificar recortes registrados en fichas y exportaciones.
5. La herramienta no borra objetos públicos ni invalida cachés. Autorizar y ejecutar su retirada por separado tras comprobar referencias, copias y retención. Incluir solicitudes rechazadas y huérfanos. No considerar cerrada la exposición hasta verificar la retirada.

## Reproducción local

- Node 24.14.0, npm 11.6.2 y Deno 2.9.0. Pruebas de Next con destino local y claves sintéticas. Se excluyeron credenciales de producción de los flujos de prueba.
- Ejecutar los comandos de lint, test:unit y test:next-api de package.json, y Deno con `test --config deno.json --cached-only --frozen --allow-env supabase/functions` tras preparar la caché. El contrato de Edge está incluido en esa ejecución.
- Los scripts SQL se ejecutan mediante `tests/securitySql.test.js` en memoria. El esquema de `tests/fixtures/security-schema.sql` no intenta replicar todos los objetos o políticas de producción.
- Compilar con Next y Webpack. Ejecutar Playwright con la configuración general y por separado las configuraciones auth-recovery, password-recovery y tournament-views. Estas suites especializadas usan sesiones simuladas y requieren puertos locales libres.
- Revisar `npm audit` con y sin desarrollo y `deno audit --frozen` sobre la raíz y cada lock de función. La auditoría de dependencias no detecta necesariamente código incluido dentro de otro paquete.

## Resultados finales de verificación

| Grupo | Evidencia |
|---|---|
| Node | 429 pasaron, incluidas las pruebas SQL y las de migración de fotos. |
| Next API | 45 pasaron, incluidas las de rechazo previo a leer el cuerpo y las de permisos de las fotos. |
| Deno | 115 pasaron. El contrato de cuenta de delegado también pasó por separado en sus seis casos. Las tres entradas Edge superaron deno check con sus locks congelados. |
| Compilación y calidad | Build de producción local correcto tras apartar la caché previa de Webpack. ESLint sin errores ni advertencias. npm ci --dry-run correcto. YAML de CI válido. |
| Navegadores | La primera ejecución general pasó los 104 casos habilitados. En la compilación final pasaron 103 de 104 al primer intento. WebKit agotó cinco segundos al esperar una notificación. El archivo de tres pruebas pasó tres veces consecutivas de forma aislada, 9/9, sin modificar las esperas. Queda una señal de inestabilidad. |
| Suites específicas | Recuperación de sesión 9 correctas y 1 omitida, recuperación de contraseña 22 correctas, torneos 38 correctas y 4 omitidas. La ejecución general omite 148 combinaciones condicionadas por configuración. Las suites específicas se ejecutaron en sus navegadores configurados. |
| Secretos | Revisión dirigida de 62 archivos modificados y nuevos sin coincidencias con los formatos de credenciales examinados. No sustituye un análisis exhaustivo de todo el historial. |

Las pruebas unitarias de las antiguas excepciones de service_role y del modo shadow se sustituyeron por pruebas de denegación y selección de claves modernas. El total entre Node, Next API y Deno es 589, sin sumar repeticiones. La suite de navegador cubrió 173 casos habilitados distintos contando las configuraciones específicas, uno de ellos exitoso solo tras repetir sobre la compilación final. No se ejecutaron las verificaciones externas de OCR ni se procesaron fotografías reales.
