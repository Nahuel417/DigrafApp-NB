# Reglas de dominio — Digraf

Leer esta guía antes de modificar roles, pedidos, tablero, pagos, caja, catálogos, imágenes, historial o anulaciones.

## Roles

| Capacidad | Super admin | Admin | Atención | Empleado |
| --- | ---: | ---: | ---: | ---: |
| Control técnico total | Sí | No | No | No |
| Crear cuenta y asignar contraseña temporal | Sí | No | No | No |
| Activar/desactivar cualquier usuario | Sí | No | No | No |
| Desactivar Atención y Empleado | Sí | Sí | No | No |
| Cambiar rol entre Atención y Empleado | Sí | Sí | No | No |
| Restablecer contraseña de cualquier usuario | Sí | No | No | No |
| Crear pedido manual | Sí | Sí | Sí | No |
| Administrar etapas y catálogos | Sí | Sí | No | No |
| Mover pedido | Sí | Sí | Sí | Sí, excepto Pagado -> Entregado |
| Confirmar pago | Sí | Sí | Sí | No |
| Ver y operar caja | Sí | Sí | Sí | No |
| Cerrar caja | Sí | Sí | No | No |
| Consultar métricas | Sí | Sí | No | No |
| Comentar pedido | Sí | Sí | Sí | Sí |
| Editar datos sensibles | Sí | Sí | Sí | No |
| Purgar manualmente pedido anulado | Sí | Sí | No | No |
| Importar y administrar precios, cotizar y descargar PDF | Sí | Sí | Sí | No |
| Crear telas, registrar compras y salidas | Sí | Sí | No | Sí |
| Renombrar, anular y activar/desactivar telas | Sí | Sí | No | No |
| Consultar el saldo actual del stock | Sí | Sí | Sí | Sí |
| Consultar el historial de movimientos del stock | Sí | Sí | Sí | No |
| Ver precios de compra por rollo | Sí | Sí | No | No |

`super_admin`, `admin`, `attention` y `employee` son códigos estables. No deducir permisos de etiquetas de UI ni del estado de un store cliente.

Solo Super admin crea credenciales. Define el email y una contraseña temporal, la comunica fuera de la aplicación y el usuario debe cambiarla en su primer ingreso. Super admin puede restablecer la contraseña de cualquier cuenta; cada restablecimiento vuelve a exigir el cambio en el siguiente ingreso. Admin no crea cuentas ni asigna o restablece contraseñas.

Nadie puede elevar su propio privilegio. Admin solo puede cambiar roles entre `attention` y `employee` y desactivar usuarios con esos roles. Super admin puede administrar cualquier rol, pero el sistema debe impedir desactivar o degradar al último `super_admin` activo.

## Stock de telas

- El stock es un registro manual e independiente de pedidos, pagos y Caja. En esta entrega solo se administran telas, aunque la navegación usa el nombre general `Stock`.
- Super admin y Admin pueden crear y renombrar telas, registrar compras y consumos, anular movimientos con motivo, y desactivar o reactivar telas. Empleado puede crear telas, registrar compras y consumos; no puede renombrar, anular, activar ni desactivar. La desactivación solo se permite con saldo cero; no se borran telas ni movimientos.
- Todas las cantidades son rollos enteros o medios. Cada material nuevo requiere nombre, cantidad inicial fechada y precio positivo en ARS por rollo, incluso si la cantidad inicial es cero. La cantidad se carga con dígitos y admite medios rollos; no acepta letras ni notación científica. Las aperturas históricas sin precio permanecen así; no se completan ni se backfillean. Cada compra conserva su fecha y precio positivo por rollo. Las fechas admiten hoy o días anteriores, nunca futuras.
- Para el material seleccionado se muestran solo sus dos movimientos registrados más recientes, ordenados por hora de registro del servidor y luego ID; los anulados permanecen visibles y todo el historial sigue conservado en base de datos. Compras y consumo comparten un formulario adaptativo; solo las compras solicitan precio.
- La salida que excedería el saldo se rechaza. Las anulaciones conservan el movimiento original y agregan una reversión con actor y hora de servidor; tampoco pueden dejar saldo negativo.
- Cada acción de Stock se notifica únicamente mediante toast; no se agregan avisos de éxito inline. Los errores de campo permanecen junto a su input.
- Todo rol operativo activo puede consultar el saldo actual. Solo Super admin, Admin y Atención pueden consultar el historial de movimientos y fechas. Empleado no puede consultar el historial, ni siquiera el de sus propias operaciones. Empleado puede ingresar el precio por rollo al crear una tela o registrar una compra, pero no puede consultar precios históricos. Solo Super admin y Admin pueden consultar precios; RLS protege una relación separada de precios y el historial, sin incluirlos en las respuestas de lectura de otros roles. La interfaz no muestra quién registró cada operación.

Las contraseñas se almacenan únicamente en Supabase Auth y nunca en perfiles, auditorías o logs. Toda autorización debe exigir un perfil activo para bloquear a un usuario desactivado aunque conserve una sesión previa.

## Operaciones sensibles

- Toda acción sensible iniciada desde la interfaz usa dos pasos y confirma mediante `AlertDialog`. Incluye activar o desactivar usuarios, cambiar permisos, restablecer credenciales, anular, eliminar y operaciones equivalentes.
- La confirmación identifica la entidad afectada, explica la consecuencia y declara si puede revertirse. Una acción destructiva se distingue visualmente de cancelar o continuar.
- Cerrar el diálogo restaura el foco al disparador. Mientras una mutación está pendiente se impide el doble envío.
- Toda mutación comunica éxito o error mediante toast accesible. Los errores de campos y resultados que deban releerse permanecen también inline; el toast no los reemplaza.
- La confirmación de interfaz no sustituye autorización, atomicidad, idempotencia ni auditoría de servidor/base de datos.
- No se implementan borrados físicos cuando las reglas exigen archivo, anulación, retención o conservación de auditoría. Las eliminaciones expresamente permitidas conservan sus condiciones de dominio.
- La limpieza compensatoria de una identidad Auth creada durante un fallo parcial no es una eliminación operativa: conserva el contrato específico de bootstrap/creación y no habilita borrado de usuarios administrables.

## Bootstrap inicial

La primera cuenta `super_admin` de cada entorno es una excepción inicial: un desarrollador autorizado la crea mediante un script administrativo manual. El script crea el usuario en Supabase Auth y el perfil asociado con `role = 'super_admin'`, `is_active = true` y `must_change_password = true`.

- Recibe email y contraseña temporal por variables de entorno o entrada interactiva; nunca los persiste en Git, migraciones, perfiles, auditorías o logs.
- Usa una clave privilegiada solo durante la ejecución administrativa server-side; nunca llega al navegador ni a variables públicas.
- Confirma el email automáticamente. M1 no implementa confirmación por email ni recuperación pública.
- Ante un fallo parcial, informa el `user_id` y el estado de Auth/perfil. La reparación debe reintentar el perfil o eliminar el usuario Auth únicamente con confirmación explícita; no debe ocultar usuarios huérfanos.
- Solo se crea un Super admin sintético en el entorno local de pruebas. Crear usuarios reales en desarrollo remoto o producción exige autorización explícita.

## Pedidos y tablero

Desde PR 1A un pedido nuevo tiene uno o más renglones posicionados. Cada renglón
es una prenda individual, conjunto, bandera, bolso o escudo; el conjunto conserva
sus partes superior e inferior dentro de la configuración del mismo renglón y
usa una cantidad común. El pedido mantiene un único importe total.

Un pedido se representa como tarjeta Kanban. Se puede crear manualmente por Super admin, Admin o Atención. Empleado no puede crear pedidos manuales.

Etapas iniciales:

1. Pedido recibido.
2. Diseño.
3. Corte.
4. Estampado.
5. Costura.
6. Control de calidad.
7. Pagado.
8. Entregado.

Super admin y Admin pueden crear, renombrar, reordenar y retirar etapas. Las nuevas etapas ordinarias se crean activas al final y su código estable lo asigna el servidor; luego se pueden reordenar. Las reglas no deben depender del texto visible: `received`, `paid` y `delivered` permanecen activas, no se retiran y sus códigos no cambian. El retiro se rechaza si la etapa tiene pedidos y debe conservarse al menos una etapa ordinaria activa.

Los pedidos pueden moverse hacia adelante y atrás. Cada movimiento debe registrar pedido, etapa anterior, etapa siguiente, actor y timestamp del servidor. El drag and drop debe manejar rechazo del servidor y revertir su estado optimista.

La única transición permitida desde `paid` es `paid` -> `delivered`, ejecutable por Super admin, Admin y Atención. Empleado no puede ejecutarla. Toda otra salida desde `paid` y toda entrada a `paid` mediante movimiento se rechazan; llegar a `paid` continúa siendo exclusivo de la confirmación de pago. Las demás etapas pueden recorrerse hacia adelante o atrás según los permisos generales; llegar a `delivered` no implica pago.

Cada movimiento nuevo conserva el snapshot de los nombres de etapa de origen y destino junto con sus identificadores. Los eventos anteriores a esta regla no tienen snapshot y muestran el nombre actual de la etapa; no se los presenta como nombres históricos.

Un pedido pagado puede no estar entregado. No derivar uno de otro.

## Campos del pedido

Campos mínimos:

- Cliente, equipo y teléfono como textos separados y obligatorios en pedidos nuevos.
- Los pedidos históricos pueden conservar `customer_name` como referencia y tener los tres campos nuevos en NULL hasta su próxima edición.
- La cantidad total se deriva de los renglones.
- Tipo de pedido: conjunto o prenda individual para históricos compatibles; los pedidos nuevos pueden combinar tipos de renglón.
- Fecha de pedido y fecha prometida de entrega.
- Tipo de prenda, cuello, molde, tela y extras desde catálogos.
- Cada renglón puede llevar un nombre libre opcional de hasta 200 caracteres para distinguirlo dentro del pedido; si falta, se muestra el tipo de renglón o el producto. El nombre se edita en línea y se guarda al salir del campo; no invalida una edición completa pendiente del mismo pedido.
- Descripción libre.
- Colección privada de 0 a 3 imágenes de diseño, con una primaria opcional.
- Monto total manual, monto de seña y estado de seña pagada.

Los catálogos son listas sin precio, organizadas por secciones y productos. Banderas, bolsos y escudos tienen secciones propias y los tres se administran como productos simples por nombre. Las opciones de producto son opcionales y admiten selección simple o múltiple.

El tablero de pedidos filtra por tela según las telas presentes en los pedidos que cumplen los demás filtros. La tela se toma de la opción clásica y de las opciones de catálogo llamadas Tela o Fabric; un pedido coincide si al menos uno de sus renglones usa esa tela.

La matriz de especificaciones del alta manual es:

- Conjunto: una prenda superior, una prenda inferior, cuello, molde superior, molde inferior y tela.
- Prenda individual superior: una prenda superior, cuello, molde superior y tela.
- Prenda individual inferior: una prenda inferior, molde inferior y tela; no lleva cuello.
- Cualquier tipo puede tener cero o más extras.

La imagen de diseño queda nullable y fuera del alta de M3; se incorpora en M7.

Los importes del pedido se almacenan como `numeric(14,2)`:

- `total_amount` es obligatorio y no puede ser negativo.
- `deposit_amount` es obligatorio, puede ser `0` y no puede superar `total_amount`.
- `deposit_paid` indica si la seña fue abonada; una seña no pagada puede tener monto `0`.
- `saldo_visible` se calcula y no se persiste: si la seña fue pagada, es `total_amount - deposit_amount`; si no, es `total_amount`.
- Registrar la seña no genera caja. Al confirmar el estado `Pagado`, caja registra un único ingreso por `total_amount`.

Solo Super admin, Admin y Atención pueden crear el pedido manual. Solo Super admin y Admin pueden administrar catálogos. Empleado no obtiene permisos adicionales en M3. Los importes son visibles para Super admin, Admin y Atención; Empleado no puede leerlos.

M13/M14: Super admin, Admin y Atención pueden importar, crear, editar, activar, desactivar y eliminar definitivamente precios, armar cotizaciones y descargar/imprimir su PDF. Empleado, anónimos, perfiles inactivos y perfiles con cambio obligatorio de contraseña no pueden leer ni mutar esta superficie.

Los productos, opciones y valores se desactivan en lugar de borrarse destructivamente. Los pedidos conservan snapshots de productos, escudos, opciones y valores, por lo que cambios posteriores del catálogo no alteran su historia.

Solo Super admin, Admin y Atención pueden cambiar cliente, cantidad, fechas, especificaciones e importes después del alta. La fecha prometida debe quedar auditada. Todos los roles operativos pueden modificar descripción y gestionar la colección de imágenes mediante altas, reemplazos, eliminaciones y selección o limpieza explícita de la primaria.

Decisión durable PR2: Atención recibe la autoridad equivalente a Admin únicamente para la edición aprobada del pedido, la gestión de imágenes y la reversión de pagos. Empleado recibe la misma autoridad operativa sobre imágenes, sin permisos para la edición sensible ni administración no relacionada, como administrar catálogos, etapas, usuarios o cerrar caja. El servidor y RLS son la frontera final de autorización.

- El MVP conserva hasta tres imágenes actuales de diseño, sin orden manual ni interfaz de historial. La primera imagen se selecciona automáticamente como principal; las siguientes no reemplazan esa selección. La primaria puede cambiarse o limpiarse manualmente, por lo que sigue siendo opcional. Tablero y vista rápida solo pueden proyectarla o mostrar un placeholder, y el detalle puede mostrar la colección privada completa.

## Incidencias del pedido

- Cada pedido admite incidencias independientes, visibles únicamente en su detalle. Cada una conserva fecha de carga del servidor, un tipo (`internal`, `complaint_without_return` o `complaint_with_return`) y uno o varios motivos fijos: Falla de costura, Diseño, Pedido incompleto, Problema en calandrado y Atención al público (`customer_service`). Se pueden seleccionar hasta los cinco motivos, sin cambiar los permisos por tipo. No hay notas, adjuntos ni campo de quién detectó la falla.
- Empleado registra únicamente incidencias internas en pedidos que ya puede consultar. Super admin, Admin y Atención registran cualquier tipo y pueden corregir tipo y motivos; cada revisión conserva los valores anteriores, actor técnico y hora de servidor. Empleado no puede corregir. No hay eliminación de incidencias.
- Se pueden cargar en cualquier etapa operativa, sin modificar etapas, pagos ni caja. Los entregados archivados admiten carga y corrección para los roles con acceso actual; no se amplía el acceso de Empleado al Archivo. Anulados y purgados rechazan toda carga o corrección.
- Las incidencias y sus revisiones se conservan vinculadas al tombstone del pedido tras la purga, sin copiar datos del cliente. En métricas cada incidencia cuenta una vez en el total por fecha de carga. El contador de devoluciones y su desglose incluyen solo incidencias `complaint_with_return`, contando una vez cada motivo elegido en ellas; las incidencias internas y los reclamos sin devolución no aportan motivos a ese desglose. Las correcciones no crean incidencias adicionales y no se registran unidades devueltas.
- La RPC `save_order_incident` usa el actor autenticado, idempotencia por solicitud y revisión esperada. El bloqueo del pedido serializa las escrituras con anulación/purga; una corrección desactualizada se rechaza sin perder la revisión vigente. Tablas y revisiones no admiten escrituras directas de usuarios autenticados.

## Pago y caja

Al mover a `Pagado`, Super admin/Admin/Atención deben confirmar explícitamente el cobro. El movimiento, la confirmación y la creación del ingreso automático deben ocurrir como una operación atómica e idempotente.

Decisión confirmada:

- La seña se guarda como dato informativo del pedido y no crea un movimiento de caja.
- Al confirmar `Pagado`, caja registra un único ingreso automático por el monto total completo del pedido.

No cambiar esta regla para registrar seña y saldo por separado sin aprobación explícita.

M12 agrega una única entrada de servidor para la reversión: `reverse_order_payment`. Super admin, Admin y Atención pueden ejecutarla, con reconfirmación explícita y las mismas validaciones; Empleado y las llamadas directas sin actor autenticado son rechazados. Esta excepción de Atención no modifica ninguna semántica financiera.

- La reversión exige que el pedido esté en `paid` y restaura exactamente la etapa previa registrada en la confirmación. Luego permite reconfirmar el pago mediante un nuevo pago activo.
- Si el importe es positivo, la caja correspondiente debe estar abierta. Se crea una contrapartida `expense` enlazada al pago, sin borrar el ingreso original. El motivo es opcional.
- Si el importe es cero, no se exige caja ni se crea movimiento de caja.
- Se mantienen las protecciones M10: los movimientos vinculados a pagos no se pueden corregir ni anular.

## Caja diaria

- Cada día operativo tiene como máximo una sesión de caja abierta en `America/Argentina/Cordoba`; las sesiones cerradas del mismo día se conservan como historial.
- Admin/Atención cargan el saldo inicial y pueden editarlo mientras la caja está abierta.
- La edición de saldo inicial requiere auditoría de valor anterior, valor nuevo, actor y timestamp; incluir motivo cuando corresponda.
- Saldo final = saldo inicial + ingresos válidos − egresos válidos.
- Métricas de caja usan movimientos efectivos por fecha de movimiento, excluyen anulaciones y saldos de apertura; el neto de ingresos y egresos no representa ganancia.
- Admin/Atención pueden crear ingresos y egresos manuales.
- Egresos iniciales: materiales/insumos, sueldos, servicios, mantenimiento/equipos y otros. Admin puede sumar categorías.
- Movimientos manuales se editan solo con caja abierta.
- Cualquiera de los dos Admin puede cerrar caja manualmente. Atención no puede cerrarla.
- Al iniciar el día siguiente, la caja anterior se cierra automáticamente si sigue abierta.
- Si la caja del día está cerrada, un cobro positivo crea una nueva sesión abierta con saldo inicial `0`; la sesión cerrada no se reabre ni se modifica.
- La caja cerrada bloquea toda edición y debe mostrar un mensaje claro.
- Los movimientos anulados se conservan con actor y timestamp de anulación.
- El historial diferencia ingresos por pedido, ingresos manuales y egresos manuales.
- Un comprobante de pago es una constancia interna no fiscal. Se descarga desde el detalle de un pedido en cualquier etapa por Super admin, Admin o Atención, aunque no exista un pago activo. Usa el identificador `PED-XXXXXX`, muestra total, estado y monto de seña, pagado y saldo pendiente; un pago revertido no se toma como pago vigente. Los comprobantes no persisten el PDF.

## Comentarios, imágenes y auditoría

Todos los roles internos pueden comentar tarjetas. Las imágenes de diseño se almacenan en un bucket privado con policies que reflejan los permisos del pedido; los cuatro roles internos pueden gestionar la colección y conservar la lectura interna autorizada.

La galería del detalle no renueva URLs firmadas por el paso del tiempo. Conserva la renovación manual mediante `Renovar vista` y la recuperación ante errores de carga; cada renovación mantiene la autorización del servidor y la vigencia de cinco minutos, sin agregar caché compartida ni modificar los originales.

Cada carga o reemplazo genera en el servidor una preview WebP privada de hasta 480 px, sin ampliar imágenes pequeñas. Se verifican bytes, tipo JPEG/PNG/WebP real y un máximo de 40 megapíxeles antes de procesar; las previews de archivos animados muestran el primer fotograma y el original permanece intacto. Tablero, vista rápida y galería usan la preview disponible; el original se abre solo mediante una acción explícita y autorizada. Las previews nuevas se guardan con `cacheControl: "0"`, sin extender mediante caché HTTP la vigencia del enlace firmado. Las imágenes anteriores sin preview conservan el original como respaldo, sin conversión durante la lectura. Reemplazo, eliminación, reconciliación y purga incluyen las previews derivadas.

Las URLs de previews solo se reutilizan en memoria de la vista del tablero, dentro del mismo usuario y rol, hasta su vencimiento y por versión de imagen. El cambio de identidad descarta la caché; no se usa almacenamiento persistente ni caché compartida en el servidor. Los movimientos ordinarios exitosos devuelven el parche de la tarjeta sin invalidar rutas ni refrescar todo el tablero; el detalle consulta datos dinámicos y los conflictos conservan la reconciliación autorizada. Los enlaces privados de detalle y edición en la vista rápida no hacen prefetch.

Si el RPC de movimiento responde sin error pero sin resultado, la operación queda con resultado desconocido: no se repite la mutación y se consulta el estado canónico. Una lectura válida actualiza la posición y versión sin atribuir éxito o rechazo al movimiento original. Si la lectura falta o falla, se muestra `Estado no confirmado. Recargá el tablero para verificar el movimiento.`; la posición optimista no se revierte como si el servidor hubiera rechazado la operación. Los rechazos explícitos y conflictos conservan su tratamiento previo.

Toda operación sensible registra el actor autenticado y la hora del servidor. No confiar en timestamps o identificadores de actor provenientes del navegador.

## Pedidos anulados

- M15 permite a Admin/Atención/Super admin anular un pedido indicando un motivo normalizado de 2 a 500 caracteres; un pago activo debe revertirse primero mediante M12.
- La anulación conserva el pedido en `orders` con `lifecycle_state = cancelled`, excluye el pedido del tablero y congela las operaciones normales. Archivo deriva de ese estado y no es una transición adicional.
- Los anulados se ven en un Archivo histórico para Admin/Atención/Super admin. Esos tres roles comparten las operaciones de Archivo: consultar, restaurar, archivar/desarchivar entregados y purgar anulados. El acceso directo no autorizado responde como recurso no accesible.
- La restauración devuelve el pedido a su etapa operativa previa antes de `cancelled_at + 30×24 horas` en UTC. La fecha exacta de vencimiento ya no admite restauración.
- M15 conserva relaciones, eventos append-only, finanzas, imágenes y Storage; no elimina ni purga datos y nunca escribe caja.
- M16 permite la purga manual inmediata a Admin/Atención/Super admin sobre `lifecycle_state = cancelled`, con motivo recortado solo en los extremos y de 2 a 500 caracteres. El actor, la hora y la fuente se derivan en servidor; la auditoría conserva el motivo completo y un snapshot inmutable para replay.
- La purga automática de M16 sigue siendo exclusiva de `service_role` y solo procede desde `cancelled_at + 30×24 horas` en UTC. La purga conserva el tombstone de `orders`, finanzas, pagos, caja y auditoría; elimina únicamente los datos operativos permitidos y deja los fallos de Storage en reintento durable.

## Board bulk actions and Moldería

- Super admin, Admin and Atención can select board cards and separately archive delivered orders or cancel selected orders with one shared reason. Existing per-order permissions, payment restrictions, audit and idempotency still apply. Employee cannot use bulk lifecycle actions.
- Orders in `delivered` cannot be cancelled until moved to another stage. Orders in `paid`, or with an active payment, cannot be cancelled until payment reversal. These conditions are enforced by `cancel_order` using stable stage codes under the existing order lock; rejection must leave the order and audit unchanged. Selecting any ineligible order disables cancellation for the entire selection. Archival remains restricted to `delivered`, never `paid`.
- Each order is processed independently: successful orders leave the board; failed orders remain selected with a readable result. Only the `delivered` stage is eligible for archival. Both actions require confirmation and block duplicate submissions while pending.
- Board filters, selection controls and stage navigation remain visible during scrolling. Success feedback uses a compact filter-like surface and a softly tinted circular icon, alongside the toast. Bulk result errors use the same compact structure with error styling. Both success and bulk result notices dismiss after the existing four-second toast duration; form and non-bulk errors retain their existing behavior.
- Entry into Moldería requires at least one current design image; the primary image may be unset. Rejected entry must not change stage or audit. Movement, payment reversal into that stage and restoration into that stage enforce the same requirement.
- The stage is bound by `workflow_stages.requires_design_image`, not by its mutable display name during operations. Provisioning may bind a unique existing Moldería once; a missing or ambiguous match requires review before deployment is considered configured. Removing an image from an order already in Moldería is not prohibited by this entry rule.
- Local seed appends Moldería without reordering existing stages; its position is not a business requirement. Staging creation is separate and explicitly authorized; production must bind the existing stage, never create another. `node scripts/configure-molderia.mjs --help` documents print-only provisioning; it does not connect to or change a database. Generated SQL requires review and separate remote authorization.

## Fuera del MVP

No implementar sin aprobación explícita:

- Formulario público con enlace único para clientes. Será la siguiente fase tras el MVP; su objetivo es crear o completar un pedido e ingresarlo al Kanban.
- Integración automática de pagos.
- Cuenta corriente de clientes.
- Proveedores y cuentas por pagar.
- Reportes avanzados, gráficos o exportaciones.
