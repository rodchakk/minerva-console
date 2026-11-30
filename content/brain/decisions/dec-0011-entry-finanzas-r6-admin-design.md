# DEC-0011 — ENTRY Finanzas R6: aprobación de diseño administrativo

- Fecha: 2026-11-29
- Estado: aprobado para diseño y referencia de implementación; no constituye autorización de producción.
- Relacionado: PRJ-0001, DEC-0010.

## Nombre y arquitectura visual
El nombre visible oficial es **ENTRY Finanzas**, reemplazando Facturación y Tesorería en las superficies visibles del módulo. El nombre técnico Billing puede conservarse. Espacio de trabajo dedicado de escritorio, accesible desde ENTRY Admin, con regreso al panel, sin duplicar autenticación ni permisos. Conservar la identidad de Admin Web: fondo claro, barra lateral morada, tablas familiares, botones y drawers oscuros. Reutilizar componentes reales del producto. Resumen ligero; cuentas, cuotas, transferencias, caja y jornadas, proyectos e historial; configuración separada. No agregar gráficos ni información decorativa.

## Interacciones aprobadas
- Cuentas: búsqueda por unidad o inquilino principal; drawer con resumen, cuotas/saldos y movimientos; unidades vinculadas solo como contexto, sin combinar pagos automáticamente.
- Transferencias: drawer amplio, imagen y datos lado a lado; aprobación administrativa tras verificar ingreso bancario, no por la imagen sola.
- Caja y jornadas: modal central amplio oscuro, con exactamente tres pestañas independientes: Resumen, Movimientos y Conciliación. Mantener contexto y datos del formulario al cambiar de pestaña. Separar efectivo declarado y transferencias reportadas. Registrar efectivo recibido, diferencia y observación cuando corresponda. Solo administración concilia; jornadas activas o conciliadas no admiten nueva conciliación. Una diferencia no equivale a una jornada conciliada. Jornadas anteriores pendientes no bloquean una nueva jornada del cobrador.
- Proyectos comunitarios: nombre, meta monetaria, descripción opcional y monto previo recaudado opcional con origen. Aportaciones voluntarias separadas de mantenimiento y morosidad; progreso y faltante sobre aportaciones confirmadas, pendientes aparte. Permitir origen unidad específica, anónimo u otra fuente; unidad no obligatoria. Buscador compacto por unidad o inquilino principal sin sugerencias antes de escribir, máximo cinco, cerrar al seleccionar, sin saldos de mantenimiento. Comprobante opcional con posibilidad de adjuntarlo posteriormente, incluso después de confirmar. Modales oscuros con paleta y contraste de drawers. Drawer de proyecto muestra solo pendientes de verificar/conciliar, confirmadas salen de esa lista; historial completo paginado (ocho por página en prototipo) permite detalle, confirmación pendiente y agregar comprobante sin volver al drawer. Importes en HNL con separadores de miles y dos decimales.
- Conservar la aprobación móvil DEC-0010. La lectura inteligente de comprobantes (OCR) es una iniciativa pendiente, no una autorización de implementación ni de gasto; nunca sustituye la verificación bancaria.

## Referencia preservada
El HTML exacto aprobado de escritorio está en la Library privada bajo ENTRY-R6-admin-tesoreria-jornadas-APROBADO.html. El archivo conserva la etiqueta anterior Tesorería; el cambio de nombre visible a ENTRY Finanzas es una decisión explícita posterior y debe aplicarse al implementar. No publicar HTML completo ni datos operativos en Brain.

## Límites
Prototipo con datos ficticios y operaciones simuladas. No modificar R5 ni producción como consecuencia de esta aprobación. Pendientes: integración real, permisos y aislamiento, reconciliación, adelantos, integridad contable y de proyectos, Auth/PostgREST/Storage, restauración y certificación. Minerva Console no queda aprobada por esta decisión. No confundir aprobación visual con GO productivo.
