# Procedencia y licencias

## Inventario

| Elemento | Clase | Fuente | Licencia / estado | Hash |
| --- | --- | --- | --- | --- |
| 16 territorios y 168 municipios | `ADMINISTRATIVE_REFERENCE` | ONEI, *Cuba. División Político-Administrativa*; Ley 110/2010 | Referencia oficial transcrita; derechos del repositorio | `b880cdc8…` |
| Silueta nacional, provincias, islas, relieves y ríos | `GAME_GENERATED` | Autoría del repositorio (`national/catalog.ts`) | Derechos del repositorio | Atlas `b199633f…` |
| Localidades, calles, manzanas y edificios | `GAME_GENERATED` | Generador determinista con semilla por municipio | Derechos del repositorio | Manifiesto `f64cfa7c…` |
| Interiores y puertas | `GAME_GENERATED` | Generador de interiores | Derechos del repositorio | En el hash del paquete |
| Rutas nacionales | `GAME_GENERATED` | Red declarada en `navigation/nationalNetwork.ts` | Derechos del repositorio | Atlas |
| Barrio piloto del juego | `TEST_ONLY` | `apps/web/src/game/territory/pilotScene.ts` | Derechos del repositorio | No se publica como geografía nacional |

## Fuente administrativa

- ONEI, DPA: `https://redatam.onei.gob.cu/redatam/ONEI/DPA.PDF`.
- Consulta registrada: **2026-12-08**.
- Ley No. 110 de 2010, Gaceta Oficial 023/2010.
- Limitaciones declaradas en la referencia: una sola fuente, sin contraste
  municipio a municipio, sin geometría, población ni área.
- La ubicación en el mapa y las tramas urbanas **no** proceden de esta fuente.

## Datos que NO se usan en producción

- **OpenStreetMap / ODbL:** no se ha incorporado ningún extracto. El trabajo
  antiguo de Camagüey y las propuestas de las PR #75, #117, #124, #129 y #134 no
  están en `main`. Cualquier uso futuro exige revisión ODbL, atribución,
  compatibilidad de la base de datos derivada y resolución de topología.
- **Natural Earth:** no se usa en producción. La silueta es estilizada.
- **Datos reales de calles, edificios o barrios:** no se usan.

## Separación de licencias

1. **Código:** licencia del repositorio (`LICENSE`).
2. **Datos administrativos:** referencia oficial transcrita; no se relicencian
   como cartografía abierta.
3. **Geometría de juego:** datos generados por el repositorio; no son datos
   abiertos ni cartografía oficial.
4. **Assets visuales:** no forman parte de este paquete; se rigen por sus
   propias auditorías.

## Verificación

- `administrative.generated.ts` declara el hash y la fuente.
- El manifiesto nacional incluye `administrativeCatalogHash`.
- `coverageReport().checksums` publica catálogo, manifiesto y atlas.
- `npm run geography:check` falla si cambia un artefacto sin regenerarlo.
- No hay credenciales, tokens ni datos personales en los paquetes.

## Aviso al jugador

El atlas público muestra:

> Geografía del mundo de NÉMESIS CUBA. La silueta, las calles y los edificios
> son GAME_GENERATED; no son cartografía oficial.

Las escenas exportadas declaran `synthetic: true`. El aviso no se puede ocultar
sin cambiar el código y las pruebas.
