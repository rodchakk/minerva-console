# DEC-0012 — ENTRY Finanzas R6: aprobación de Minerva Console

Fecha: 2026-11-29
Estado: aprobado para diseño e implementación; no es GO productivo.
Relacionados: PRJ-0001, DEC-0010, DEC-0011.

## Alcance
Minerva Console administra la disponibilidad, configuración, permisos y diagnóstico del módulo por comunidad. Los patronatos operan sus propias cuentas, pagos, verificaciones, conciliaciones y proyectos desde ENTRY Finanzas. No duplicar operaciones financieras ni mostrar fondos de clientes en la vista global. Mantener Console en inglés y reutilizar el workspace ENTRY, navegación, tokens violeta/oscuros, botones dimensionales y componentes existentes.

## Flujo aprobado
- Pestaña Finance en detalle de comunidad; estado Enabled/Disabled separado de la completitud de configuración. Desactivación conserva configuración, cuentas, movimientos y auditoría. Reactivación explícita.
- Alta inicial mediante Set up Finance: cinco pasos (General configuration; Participating units; Financial personnel; Opening balances; Review and activate). Cuota base, vencimiento, período inicial; HNL; generación manual; recurrencia deshabilitada. Participación/excepciones y cuotas especiales por unidad, sin fusionar cuentas vinculadas.
- Personal: asignar permisos a usuarios existentes elegibles; administradores financieros, tesoreros y cobradores. Separar registro de cobros de verificación y conciliación administrativa según reglas de autorización.
- Saldos iniciales: comenzar en cero o preparar saldos existentes; después de activación, consulta histórica protegida. Las correcciones requieren un proceso contable certificado, no edición directa.
- Tras configurar, cada sección muestra una marca verde Configured; pendientes identificadas como Pending setup. Review abre exclusivamente la sección elegida, en solo lectura por defecto, con campos bloqueados. Edit section desbloquea únicamente la sección editable; Save changes guarda esa sección; cancelar conserva los datos previos. No reabrir el asistente completo para modificar una configuración ya guardada. La consulta de saldos históricos no concede permiso para editarlos.
- Community projects opcional por comunidad; OCR pendiente, sin implementación autorizada; diagnóstico distingue configuración de certificación técnica y autoridad financiera.

## Artefacto aprobado
Library privada: ENTRY-R6-minerva-console-finance-APROBADO.html (snapshot exacto de ENTRY-R6-minerva-console-finance-corregido.html, file_000000007a2c822fb761ec4722a7de9c; library_file_id libfile_c3235a3d33ac8191a9a1aaa2b8354b42).
La aprobación explícita del director corresponde a la versión corregida posterior al fallo del botón Set up Finance, no a la versión final anterior defectuosa.

## Cierre visual R6
Las cuatro superficies (residente móvil, cobrador móvil, Admin Web y Minerva Console) quedan aprobadas como referencias visuales y funcionales de prototipo. No modificar diseños aprobados sin autorización. El HTML usa datos sintéticos y operaciones simuladas. Implementación real, seguridad backend, autorización, aislamiento, integridad contable, restauración y certificación siguen pendientes. No habilitar Finanzas en producción ni alterar R5 por esta decisión.
