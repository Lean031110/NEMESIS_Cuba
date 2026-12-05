# 63 — Modelo territorial, institucional, bancario y económico provincial

**Estado:** DECISIÓN DE DISEÑO APROBADA POR EL PROPIETARIO (NC-098); implementación pendiente.  
**Ámbito:** arquitectura nacional de NÉMESIS CUBA.  
**Precedencia:** este documento gobierna el diseño territorial e institucional. El ledger de Fase 2 debe respetarlo antes de crear tablas o servicios productivos.

---

## 1. Decisión ejecutiva

NÉMESIS CUBA tendrá **un solo país y un solo mundo compartido**, organizado mediante un Gobierno Central y administraciones provinciales autónomas dentro de las competencias que delegue el nivel nacional.

La estructura institucional obligatoria será:

1. Un Gobierno Central para todo el país.
2. Un gobierno autónomo para cada una de las 15 provincias.
3. Una administración territorial equivalente para el municipio especial Isla de la Juventud. No se renombra como provincia.
4. Un único Banco Central Némesis (BCN), autoridad monetaria nacional.
5. Un banco provincial por cada una de las 15 provincias y una institución bancaria territorial equivalente para Isla de la Juventud. La red comercial se denomina **Némesis Bank**.
6. Una Tesorería Nacional y una tesorería por provincia, más una tesorería territorial equivalente para Isla de la Juventud.
7. Una sola moneda nacional CUP, con libros contables, balances, presupuestos, reservas e indicadores regionales separados por institución y territorio.
8. Estadísticas provinciales/territoriales y estadísticas nacionales consolidadas.
9. Reglas económicas provinciales configurables, versionadas y aisladas por territorio, subordinadas a las reglas nacionales.
10. Comercio, transferencias, compensación y otras relaciones económicas entre provincias mediante operaciones explícitas, auditables y liquidables.

Esta decisión fija la arquitectura. **No declara que estas instituciones ya estén implementadas.**

## 2. Geografía institucional

La unidad territorial se toma de `docs/05_WORLD_MAP_AND_PROVINCES.md`:

- 15 provincias.
- Municipio especial Isla de la Juventud.

Por tanto, para banca y administración se modelan **16 jurisdicciones subnacionales**: 15 provinciales y una territorial especial.

No se debe crear un “Gobierno Provincial de Isla de la Juventud” ni etiquetar la isla como provincia. Se utilizarán nombres de tipo territorial, por ejemplo:
- Gobierno Provincial de Camagüey.
- Banco Provincial de Camagüey.
- Tesorería Provincial de Camagüey.
- Administración Territorial de Isla de la Juventud.
- Banco Territorial de Isla de la Juventud.
- Tesorería Territorial de Isla de la Juventud.

Los nombres comerciales visibles pueden adaptarse, pero los tipos y las relaciones institucionales deben permanecer inequívocos.

## 3. Organigrama y competencias

```text
PAÍS: NÉMESIS CUBA
│
├── GOBIERNO CENTRAL (uno)
│   ├── fija el marco legal y las competencias nacionales
│   ├── aprueba el presupuesto nacional
│   ├── coordina proyectos entre territorios
│   └── recibe rendición de cuentas de gobiernos subnacionales
│
├── BANCO CENTRAL NÉMESIS (uno)
│   ├── autoridad monetaria nacional
│   ├── supervisa los 16 bancos territoriales
│   ├── administra política monetaria y reservas del sistema
│   └── opera reglas nacionales de compensación/liquidación
│
├── TESORERÍA NACIONAL (una)
│   ├── presupuesto, ingresos y gastos nacionales
│   ├── deuda y obligaciones nacionales
│   └── transferencias intergubernamentales autorizadas
│
└── 16 JURISDICCIONES SUBNACIONALES
    ├── 15 provincias
    │   ├── gobierno provincial autónomo
    │   ├── banco provincial Némesis Bank
    │   └── tesorería provincial
    └── Isla de la Juventud (municipio especial)
        ├── administración territorial equivalente
        ├── banco territorial equivalente
        └── tesorería territorial equivalente
```

### 3.1 Gobierno Central

Es la única autoridad de gobierno nacional. Le corresponden:

- Las reglas comunes y el marco de competencias de las provincias.
- Las instituciones y servicios nacionales.
- El presupuesto y los programas nacionales.
- Los proyectos que involucren dos o más territorios.
- Las reglas mínimas de seguridad, derechos, privacidad y funcionamiento del mundo.
- La publicación de estadísticas consolidadas y la rendición de cuentas nacional.

No se crearán gobiernos centrales paralelos ni autoridades nacionales independientes por provincia.

### 3.2 Gobiernos provinciales

Cada provincia tendrá un gobierno propio, dirigido por un gobernador, presidente provincial o cargo equivalente. El título final y el método de selección quedan configurables y pendientes de una decisión específica; la existencia de la institución no queda pendiente.

Competencias posibles, siempre que estén delegadas por el marco nacional:

- Preparar y ejecutar su presupuesto aprobado.
- Priorizar obras, mantenimiento y servicios dentro de sus fondos.
- Proponer planes de empleo, formación, producción y desarrollo local.
- Configurar incentivos y parámetros económicos expresamente delegados.
- Gestionar servicios e infraestructura de competencia provincial.
- Publicar indicadores y rendir cuentas al Gobierno Central.

El gobierno provincial **no puede**:

- Crear CUP, NEM ni CUP-R por su cuenta.
- Modificar saldos de bancos o de jugadores.
- Utilizar fondos de otra provincia sin una transferencia autorizada.
- Alterar leyes o límites nacionales.
- Imponer obligaciones retroactivas.
- Cambiar o borrar transacciones confirmadas.
- Ordenar a un banco conceder un préstamo a un jugador concreto ni interferir en decisiones individuales de crédito fuera de la política pública autorizada.

### 3.3 Administración de Isla de la Juventud

Tendrá funciones equivalentes a un gobierno subnacional, ajustadas a su condición de municipio especial. Participará en presupuestos, estadísticas, comercio y relaciones nacionales como jurisdicción propia.

### 3.4 Método de selección de autoridades

La arquitectura reserva los cargos de Gobierno Central y gobiernos provinciales. No fija todavía si cada cargo será elegido por jugadores, designado por otra autoridad o cubierto temporalmente por un NPC.

La elección de representantes de barrio/municipio descrita en el documento 29 no se debe confundir automáticamente con la selección de gobernadores o del presidente nacional. Cada mecanismo necesita reglas, elegibilidad, mandato, auditoría y apelación propias.

## 4. Red bancaria

### 4.1 Némesis Bank: una red, 16 instituciones territoriales

**Némesis Bank** es la marca/red bancaria comercial del país. No es un único balance compartido. La red contiene:

- 15 bancos provinciales, uno por provincia.
- 1 banco territorial equivalente para Isla de la Juventud.

Cada institución tendrá identidad estable, jurisdicción, dirección, cuentas de sistema, libro contable propio, balance, capital, depósitos, cartera de préstamos, liquidez, ingresos, gastos, riesgos y estadísticas.

Un ejemplo de nombres:

- Némesis Bank Camagüey.
- Némesis Bank La Habana.
- Némesis Bank Santiago de Cuba.
- Némesis Bank Isla de la Juventud (institución territorial especial).

Las sucursales y agencias municipales son puntos de servicio del banco que corresponde a su jurisdicción; no crean nuevos bancos ni balances independientes, salvo decisión futura expresa.

### 4.2 Banco Central Némesis

Existe un solo BCN para todo el país. Es la autoridad monetaria y supervisora, no un banco minorista para jugadores.

Responsabilidades:

- Política monetaria nacional.
- Autorización y límites de emisión de moneda cuando corresponda.
- Reservas y liquidez del sistema bancario.
- Supervisión prudencial de los bancos territoriales.
- Reglas nacionales para depósitos, crédito, riesgo y compensación.
- Liquidación y conciliación de operaciones interbancarias.
- Estadísticas agregadas del sistema financiero.
- Medidas de emergencia sujetas a reglas, límites y auditoría.

El BCN no debe mezclar sus cuentas con los depósitos de los jugadores ni con el presupuesto de las tesorerías.

### 4.3 Autonomía bancaria limitada y supervisada

Cada banco provincial administra su propia institución y sus clientes. Puede tener exposición, liquidez, depósitos, cartera y resultados distintos de otros bancos.

La autonomía bancaria opera dentro de la regulación nacional. El BCN puede imponer límites comunes, requisitos, mecanismos de supervisión y medidas prudenciales. Un gobierno provincial no puede editar el ledger del banco ni apropiarse de sus reservas.

Una dificultad de liquidez en un banco no se resuelve ocultándola dentro de un balance nacional agregado. Debe identificarse, registrarse y gestionarse mediante mecanismos explícitos del BCN.

## 5. Tesorerías y separación entre banca y gobierno

Habrá:

- Una Tesorería Nacional.
- 15 tesorerías provinciales.
- Una tesorería territorial equivalente para Isla de la Juventud.

La Tesorería Nacional administra presupuesto, ingresos, gastos, deuda y obligaciones nacionales. Cada tesorería provincial/territorial administra el presupuesto de su jurisdicción.

**La Tesorería no es el banco provincial.** Son instituciones diferentes, con libros, permisos, cuentas de sistema y conciliaciones diferentes.

Ejemplos:
- El impuesto nacional ingresa a una cuenta de la Tesorería Nacional.
- Un tributo provincial expresamente autorizado ingresa a la tesorería de esa provincia.
- Un salario público se paga desde la tesorería que tenga asignada la responsabilidad presupuestaria.
- Némesis Bank ejecuta el movimiento bancario del pagador al beneficiario, pero no se queda automáticamente el impuesto ni decide su destino.

Las transferencias desde el presupuesto nacional a un gobierno provincial serán operaciones explícitas, presupuestadas, autorizadas y auditables. No serán una modificación directa del saldo provincial.

## 6. Una moneda nacional, balances territoriales separados

### 6.1 CUP

Existe **una sola moneda CUP para todo el país**. Un CUP tiene el mismo valor nominal y unidad de cuenta en Camagüey, La Habana, Santiago, Holguín, Isla de la Juventud y cualquier otro territorio.

La separación provincial no crea monedas locales, tipos de cambio provinciales ni conversiones automáticas.

Lo que se separa es:

- El libro de cada banco.
- Los balances de cada institución.
- Las cuentas y obligaciones de cada tesorería.
- Los presupuestos públicos.
- Las estadísticas, riesgos, reservas y resultados regionales.
- Las reglas económicas locales permitidas.

Por tanto, “la economía de cada provincia por separado” significa **autonomía administrativa, contabilidad segregada y parámetros territoriales**, no dieciséis monedas desconectadas.

### 6.2 NEM y CUP-R

Esta decisión no altera el modelo vigente de monedas:

- CUP: moneda económica nacional.
- NEM: saldo premium sujeto a los gates de legalidad/proveedor/territorio.
- CUP-R: saldo restringido según los documentos 25 y 41.

Los libros y reglas de NEM/CUP-R siguen separados de CUP. Ninguna provincia puede emitir NEM ni convertir CUP en NEM. Ningún gobierno provincial puede ampliar por su cuenta el catálogo CUP-R.

## 7. Libros contables y liquidación entre bancos

### 7.1 Un libro por institución y moneda

El diseño del ledger debe identificar, como mínimo:

- `country_id`.
- `territory_id` o `province_id`, según la geografía.
- `institution_id`.
- `ledger_book_id`.
- `currency`.
- `transaction_id` e `idempotency_key`.

Cada banco y tesorería mantiene sus libros separados. Las operaciones deben cuadrar en el libro y moneda que les corresponda. Las estadísticas nacionales consolidan resultados sin fusionar ni borrar la contabilidad de origen.

### 7.2 Transferencias intraprovinciales

Una transferencia entre dos clientes del mismo banco se registra en el libro de ese banco, con doble partida, idempotencia y recibo.

### 7.3 Transferencias interprovinciales

Una transferencia entre clientes de bancos diferentes es una operación coordinada:

1. Se valida la orden, titularidad, permisos, saldo, límites e idempotencia.
2. Se registra el movimiento en el banco de origen.
3. Se registra la contrapartida y el abono en el banco de destino.
4. La compensación/liquidación interbancaria se ejecuta mediante las cuentas de liquidación y reglas del BCN.
5. Los libros participantes quedan conciliables por separado y el sistema conserva un identificador común de liquidación.

No se permite cambiar el saldo de una cuenta de otro banco escribiendo directamente en su tabla o libro. No existe una transferencia interprovincial “mágica” que no genere asientos en las instituciones participantes.

Los detalles de la secuencia contable, las cuentas de compensación, los estados intermedios, los fallos y las reversas deben diseñarse y probarse antes de habilitar el servicio.

## 8. Reglas económicas territoriales

Cada provincia tendrá configuración propia, versionada y auditable. La configuración debe estar identificada por territorio y por versión, con fecha de vigencia y autor/aprobadores.

Ámbitos configurables cuando el Gobierno Central los delegue:

- Tasas locales o componentes tributarios autorizados.
- Incentivos y subsidios con presupuesto.
- Prioridades de gasto e inversión local.
- Parámetros de servicios y capacidad.
- Condiciones territoriales de producción y abastecimiento.
- Reglas de mercado local dentro del marco nacional.
- Programas de empleo y formación financiados.

Reglas de aislamiento:

1. Una modificación provincial solo afecta a esa provincia, salvo que la regla sea explícitamente nacional.
2. Ninguna provincia puede cambiar la configuración de otra.
3. Una regla nacional establece el marco y los límites obligatorios.
4. Una provincia puede elegir valores dentro de las bandas delegadas; no puede desactivar restricciones nacionales.
5. Los cambios tienen versión, motivo, vigencia, simulación previa cuando afecten economía, auditoría y rollback.
6. No son retroactivos sobre transacciones confirmadas.
7. Los cambios que impacten otras provincias deben declarar sus efectos cruzados y pasar por una operación nacional o un acuerdo explícito.

No se fijan importes, tasas ni límites en este documento. Los valores cuantitativos siguen el registro de parámetros y sus gates.

## 9. Comercio y relaciones entre provincias

Las provincias están separadas administrativamente, pero conectadas por el mismo mercado nacional.

Se permiten:

- Compra/venta de bienes entre provincias.
- Contratos entre empresas de territorios distintos.
- Transporte de mercancías y servicios de logística.
- Transferencias bancarias interprovinciales.
- Pagos entre personas y empresas de distintos bancos.
- Programas y proyectos interprovinciales financiados por más de una tesorería.
- Acuerdos de abastecimiento y servicios compartidos.

Los precios locales pueden diferir por producción, demanda, inventario, coste de transporte, almacenamiento, impuestos autorizados, riesgo y tiempo. La diferencia no debe surgir de un tipo de cambio ficticio entre provincias.

Cada operación transfronteriza del juego declara origen, destino, participantes, bancos, jurisdicciones, costes, tributos aplicables, rutas, estado y eventos. El servidor valida la ubicación cuando la mecánica requiera presencia física.

## 10. Estadísticas provinciales y nacionales

### Panel provincial/territorial

Cada autoridad podrá consultar, con permisos:

- Población activa agregada y empleo.
- Producción, empresas y actividad de mercado.
- Precios y disponibilidad de bienes.
- Ingresos y gastos de su tesorería.
- Obras y ejecución presupuestaria.
- Depósitos, préstamos, liquidez y riesgos del banco territorial.
- Comercio entrante/saliente.
- Recaudación local autorizada.
- Servicios y métricas de bienestar del juego.

### Panel nacional

El Gobierno Central y los organismos autorizados verán:

- Totales nacionales.
- Desglose comparable por provincia/territorio.
- Flujos comerciales y financieros entre jurisdicciones.
- Diferencias de desarrollo, empleo, precios, servicios y producción.
- Riesgos agregados y alertas sistémicas.
- Transferencias nacionales y ejecución presupuestaria.

Los indicadores nacionales se obtienen agregando datos provinciales y territoriales. No se deben sumar saldos de monedas distintas, confundir depósitos bancarios con caja pública ni publicar datos personales o saldos individuales.

## 11. Arquitectura técnica y aislamiento

### 11.1 Una infraestructura común, aislamiento lógico

La primera implementación utilizará una base de datos PostgreSQL compartida con aislamiento lógico por institución y territorio. **No se crearán 16 bases de datos ni 16 despliegues de backend independientes.**

Cada registro territorial relevante debe tener un ámbito claro. Las consultas, comandos, eventos y permisos deben comprobarlo. Se diseñarán índices, claves únicas compuestas y políticas de acceso para evitar que una operación provincial lea o modifique datos ajenos.

La partición física de tablas o servicios solo se considerará en el futuro si métricas reales de carga lo justifican. No es requisito de esta arquitectura.

### 11.2 Extensión sin reescribir el motor

Una provincia debe utilizar los mismos contratos y motores que las demás. La personalización se realiza mediante:

- Datos de institución.
- Configuración de territorio.
- Versiones de reglas.
- Feature flags.
- Permisos y competencias.
- Eventos y servicios compartidos.

Añadir una nueva regla a Camagüey no debe requerir crear un fork del código ni cambiar el comportamiento de Santiago. Añadir una provincia o un producto bancario se resuelve con datos/configuración y, cuando haga falta, un módulo versionado, no duplicando el motor.

### 11.3 Fallos y aislamiento

Las pruebas deben demostrar que:

- Un fallo de proceso provincial no corrompe otros territorios.
- Una regla mal configurada se puede pausar/revertir sin reescribir el historial.
- Un banco no accede a cuentas de otro banco fuera de los contratos de liquidación.
- Una tesorería provincial no puede usar la cuenta de otra.
- El consolidado nacional puede reconstruirse desde libros segregados.
- Eventos y trabajos identifican su ámbito territorial.
- Los permisos impiden acceso cruzado incluso si el cliente manipula identificadores.

## 12. Consecuencias de diseño

### Beneficios

- Estadísticas y rendición de cuentas por provincia.
- Bancos con balances y riesgos propios.
- Gobiernos con autonomía local y límites explícitos.
- Experimentos de política económica sin modificar todo el país.
- Expansión de contenido por lotes.
- Menor acoplamiento: un cambio local no fuerza cambios globales.
- Comercio nacional vivo con una moneda y reglas de liquidación comunes.

### Costes y riesgos

- Más complejidad en el ledger, conciliación y compensación interbancaria.
- Necesidad de definir competencias y políticas nacionales/locales.
- Mayor superficie de autorización y auditoría.
- Riesgo de arbitraje entre provincias si reglas, impuestos o precios se diseñan mal.
- Riesgo de que el banco se confunda con la tesorería o que la estadística agregada duplique saldos.

Mitigaciones obligatorias: libros separados, scope territorial, contratos, límites nacionales, simulación, conciliación, auditoría y pruebas multiinstitución.

## 13. Secuencia de implementación

1. Incorporar el modelo a la identidad y al modelo de datos antes de implementar el ledger.
2. Crear registros maestros de las 16 jurisdicciones y sus instituciones.
3. Crear libros separados para el BCN, los 16 bancos y las 16 tesorerías.
4. Implementar CUP nacional y operaciones internas de cada libro.
5. Implementar compensación/liquidación interbancaria.
6. Incorporar configuraciones económicas territoriales versionadas.
7. Incorporar presupuestos y transferencias entre tesorerías.
8. Incorporar estadísticas provinciales y consolidadas.
9. Habilitar préstamos, ahorro remunerado y herramientas avanzadas solo después de pruebas de solvencia, liquidez y estrés.

La misión técnica inmediata es actualizar el plan de Fase 2 y sus pruebas; no implementar todavía la economía productiva ni modificar el runtime de Fase 1.

## 14. Fuentes canónicas y relación con otros documentos

- Documento 02: catálogo de módulos.
- Documento 04: responsabilidades económicas e institucionales.
- Documento 05: geografía e identidad territorial.
- Documento 12: entidades del modelo de dominio.
- Documento 13: integración del mundo y fases.
- Documento 29: cargos, participación y gobierno virtual.
- Documento 37: Némesis Bank, ahorro y préstamos.
- Documento 09: fases y gates.
- Documento 64: objetivo de cada versión del juego.
- `docs/planning/PHASE2_IDENTITY_AND_LEDGER_PLAN.md`: plan de identidad/ledger.
- `docs/reviews/61_PHASE2_ACCOUNTING_AND_IDENTITY_REVIEW.md`: revisión contable y de identidad.

Ante discrepancias, aplicar NC-098 y este documento como autoridad para el modelo territorial-institucional. Los documentos anteriores conservan su valor histórico, pero deben permanecer armonizados con esta decisión.

## 15. Estado de aceptación documental

- [x] Gobierno Central único.
- [x] Gobierno autónomo por cada provincia.
- [x] Administración territorial equivalente para Isla de la Juventud.
- [x] Un BCN nacional.
- [x] 15 bancos provinciales + 1 banco territorial equivalente.
- [x] Tesorería Nacional + 15 tesorerías provinciales + 1 territorial equivalente.
- [x] Una moneda CUP nacional.
- [x] Libros, balances y estadísticas segregados por territorio/institución.
- [x] Reglas económicas territoriales configurables y acotadas por reglas nacionales.
- [x] Comercio y transferencias entre provincias mediante contratos/settlement.
- [ ] Implementación del modelo de datos.
- [ ] Implementación del ledger multiinstitución.
- [ ] Pruebas de permisos, aislamiento, conciliación y liquidación.
- [ ] Aprobación de parámetros y reglas económicas.
