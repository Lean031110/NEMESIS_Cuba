import type { JSX } from 'react';
import { appearanceOption, type CharacterAppearance } from '@nemesis/domain';

/**
 * Vista previa determinista de la apariencia.
 *
 * No usa sprites externos: dibuja una silueta estilizada con los colores del
 * catálogo. Cada clave produce siempre la misma imagen, de modo que lo que se
 * guarda en el servidor se puede recuperar y volver a mostrar.
 */
export function AvatarPreview({
  appearance,
  size = 220,
}: {
  readonly appearance: CharacterAppearance;
  readonly size?: number;
}): JSX.Element {
  const skin = appearanceOption('skin', appearance.skin)?.preview ?? '#b07a52';
  const hairColor = appearanceOption('hairColor', appearance.hairColor)?.preview ?? '#1b1410';
  const outfit = appearanceOption('outfit', appearance.outfit)?.preview ?? '#3fb8a8';
  const hairStyle = appearance.hairStyle;
  const accessory = appearance.accessory;

  const label = [
    `Piel ${appearanceOption('skin', appearance.skin)?.label ?? appearance.skin}`,
    `cabello ${appearanceOption('hairStyle', appearance.hairStyle)?.label ?? hairStyle}`,
    `color ${appearanceOption('hairColor', appearance.hairColor)?.label ?? appearance.hairColor}`,
    `ropa ${appearanceOption('outfit', appearance.outfit)?.label ?? appearance.outfit}`,
    `accesorio ${appearanceOption('accessory', appearance.accessory)?.label ?? accessory}`,
  ].join(', ');

  return (
    <svg
      className="avatar-preview"
      width={size}
      height={size}
      viewBox="0 0 160 160"
      role="img"
      aria-label={`Vista previa del personaje: ${label}`}
      shapeRendering="crispEdges"
    >
      <rect x="0" y="0" width="160" height="160" fill="#0c2029" />
      <rect x="0" y="124" width="160" height="36" fill="#10232d" />
      <rect x="18" y="26" width="124" height="100" fill="#08131a" />
      <circle cx="128" cy="30" r="10" fill="#d9a441" opacity="0.5" />

      {/* Piernas */}
      <rect x="66" y="116" width="10" height="22" fill="#2b3f48" />
      <rect x="84" y="116" width="10" height="22" fill="#2b3f48" />
      {/* Torso / ropa */}
      <rect x="58" y="82" width="44" height="38" rx="4" fill={outfit} />
      <rect x="58" y="82" width="44" height="6" fill="#00000022" />
      {/* Brazos */}
      <rect x="48" y="86" width="10" height="30" rx="4" fill={outfit} />
      <rect x="102" y="86" width="10" height="30" rx="4" fill={outfit} />
      <rect x="48" y="112" width="10" height="8" rx="3" fill={skin} />
      <rect x="102" y="112" width="10" height="8" rx="3" fill={skin} />
      {/* Cuello y cabeza */}
      <rect x="74" y="74" width="12" height="10" fill={skin} />
      <rect x="60" y="44" width="40" height="34" rx="8" fill={skin} />

      {/* Cabello según peinado */}
      {hairStyle === 'hair-afro' && <circle cx="80" cy="46" r="27" fill={hairColor} />}
      {hairStyle === 'hair-corto' && (
        <path d="M60 50c0-12 9-18 20-18s20 6 20 18c-6-5-13-7-20-7s-14 2-20 7z" fill={hairColor} />
      )}
      {hairStyle === 'hair-rapado' && (
        <rect x="62" y="42" width="36" height="8" rx="4" fill={hairColor} opacity="0.85" />
      )}
      {hairStyle === 'hair-trenzas' && (
        <>
          <path d="M60 50c0-12 9-18 20-18s20 6 20 18c-6-5-13-7-20-7s-14 2-20 7z" fill={hairColor} />
          <rect x="54" y="56" width="6" height="34" rx="3" fill={hairColor} />
          <rect x="100" y="56" width="6" height="34" rx="3" fill={hairColor} />
        </>
      )}
      {hairStyle === 'hair-mono' && (
        <>
          <path d="M60 50c0-12 9-18 20-18s20 6 20 18c-6-5-13-7-20-7s-14 2-20 7z" fill={hairColor} />
          <circle cx="104" cy="38" r="9" fill={hairColor} />
        </>
      )}

      {/* Rostro */}
      <rect x="68" y="56" width="5" height="5" fill="#1a0d08" />
      <rect x="87" y="56" width="5" height="5" fill="#1a0d08" />
      <rect x="76" y="66" width="8" height="3" fill="#8a3d3d" />

      {/* Accesorios */}
      {accessory === 'accessory-gorra' && (
        <>
          <rect x="58" y="38" width="44" height="10" rx="3" fill="#e8764f" />
          <rect x="58" y="46" width="54" height="5" rx="2" fill="#b8512f" />
        </>
      )}
      {accessory === 'accessory-espejuelos' && (
        <>
          <rect
            x="64"
            y="54"
            width="14"
            height="10"
            rx="2"
            fill="none"
            stroke="#f3ead6"
            strokeWidth="2"
          />
          <rect
            x="82"
            y="54"
            width="14"
            height="10"
            rx="2"
            fill="none"
            stroke="#f3ead6"
            strokeWidth="2"
          />
          <rect x="78" y="58" width="4" height="2" fill="#f3ead6" />
        </>
      )}
      {accessory === 'accessory-panuelo' && (
        <rect x="60" y="40" width="40" height="6" rx="3" fill="#3fb8a8" />
      )}
    </svg>
  );
}
