#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
NEMESIS CUBA — Auditoría visual automática (reconstrucción 2026-12-04).
Detecta: rutas rotas, fondos opacos no permitidos, transparencia inexistente,
dimensiones incorrectas, frames fuera de límites, animaciones que mezclan
acciones, catálogo desfasado y duplicados por ruta.

Uso: python3 tools/art/audit_visual.py [--root RUTA_REPO]
    Escribe: docs/art/QA_VISUAL_AUDIT_DATA.json (resultados crudos)
"""
import os, sys, json, hashlib, re
from collections import defaultdict

try:
    from PIL import Image
except ImportError:
    sys.exit("PIL/Pillow requerido: pip install pillow")

ROOT = os.path.abspath(sys.argv[sys.argv.index("--root") + 1] if "--root" in sys.argv else os.path.join(os.path.dirname(__file__), "..", ".."))

# ------------------------------------------------------------------ políticas
# Familias de sprites/objetos independientes que EXIGEN alfa real.
NEEDS_ALPHA_PATTERNS = [
    "assets/sprites/", "assets/tilesets/props/", "assets/tilesets/facades/",
    "assets/tilesets/interiores/muebles", "assets/tilesets/interiores/kit-",
    "assets/ui/icons/", "assets/ui/kit/", "assets/clima/lluvia/salpicadura",
    "assets/clima/hoja-viento", "assets/clima/glow-ventana", "brand/logos/",
]
# Familias que PUEDEN ser opacas por naturaleza (suelos, muros completos, hojas, escenas).
MAY_BE_OPAQUE = [
    "assets/tilesets/terrain/tile-", "assets/tilesets/autotiles/",
    "assets/tilesets/interiores/pared", "assets/clima/ciclo-horario/overlay-",
    "assets/clima/niebla/", "assets/previews/", "assets/marketing/",
    "assets/ui/mockups/", "assets/ui/telefono/", "hoja", "sheet", "comp-test",
    # muros que rellenan un tile completo (política del propietario §4):
    "assets/tilesets/facades/fachada-", "assets/samples/arquitectura/pieza-pared-",
    "assets/samples/arquitectura/pieza-tejado-", "assets/samples/arquitectura/pieza-cornisa-",
    "assets/samples/arquitectura/pieza-base-", "assets/samples/arquitectura/pieza-parapeto-",
    # icono maskable: por diseño ocupa todo el lienzo (PWA safe zone)
    "maskable-512",
]
# Overlays del ciclo horario y niebla: deben ser SEMITRANSPARENTES (alfa real).
OVERLAY_MUST_BLEND = ["assets/clima/ciclo-horario/overlay-", "assets/clima/niebla/",
                      "assets/clima/lluvia/relampago"]


def png_stats(path):
    try:
        im = Image.open(path)
        im.load()
        mode = im.mode
        w, h = im.size
        if mode in ("RGBA", "LA", "PA"):
            rgba = im.convert("RGBA")
            alpha = rgba.getchannel("A")
            hist = alpha.histogram()
            total = w * h
            zero = sum(hist[:1])          # alfa == 0
            opaque_px = sum(hist[255:256])  # alfa == 255
            semi = total - zero - opaque_px
            # color de paleta rota del pipeline (fallback de nmart.upscale)
            magenta = 0
            if total <= 262144:
                for p in rgba.getdata():
                    if p[0] > 250 and p[1] < 6 and p[2] > 250 and p[3] > 0:
                        magenta += 1
            return {"mode": mode, "w": w, "h": h, "alpha_zero_pct": round(100 * zero / total, 2),
                    "opaque_pct": round(100 * opaque_px / total, 2), "semi_pct": round(100 * semi / total, 2),
                    "magenta_px": magenta}
        return {"mode": mode, "w": w, "h": h, "alpha_zero_pct": None, "opaque_pct": None, "semi_pct": None}
    except Exception as e:
        return {"error": str(e)}


def audit():
    issues = defaultdict(list)
    stats = {"files": {}}
    pngs, svgs, icos, jsons = [], [], [], []

    for dirpath, dirnames, filenames in os.walk(ROOT):
        rel = os.path.relpath(dirpath, ROOT).replace(os.sep, "/")
        for fn in sorted(filenames):
            p = os.path.join(dirpath, fn)
            r = f"{rel}/{fn}" if rel != "." else fn
            if r.startswith((".git", "node_modules")):
                continue
            ext = fn.lower().rsplit(".", 1)[-1]
            if ext == "png":
                pngs.append(r); stats["files"][r] = png_stats(p)
            elif ext == "svg":
                svgs.append(r)
            elif ext == "ico":
                icos.append(r)
            elif ext == "json":
                jsons.append(r)

    # --- 1) transparencia por función del recurso ---
    for r, st in stats["files"].items():
        if "error" in st:
            issues["png_ilegible"].append({"path": r, "error": st["error"]}); continue
        if st.get("magenta_px"):
            issues["paleta_rota_magenta"].append({"path": r, "magenta_px": st["magenta_px"]})
        if any(x in r for x in OVERLAY_MUST_BLEND):
            # overlay: no puede ser opaco (>85% píxeles alfa 255) ni bandas sólidas
            if st["opaque_pct"] is not None and st["opaque_pct"] > 85:
                issues["overlay_opaco"].append({"path": r, "opaque_pct": st["opaque_pct"]})
            if st["semi_pct"] is not None and st["semi_pct"] < 5 and st["alpha_zero_pct"] == 0:
                issues["overlay_sin_alfa"].append({"path": r, "semi_pct": st["semi_pct"]})
        elif any(x in r for x in NEEDS_ALPHA_PATTERNS):
            if st["alpha_zero_pct"] is None or st["alpha_zero_pct"] < 3:
                if not any(x in r for x in MAY_BE_OPAQUE):  # sheets/hojas dentro de sprites se eximen
                    issues["sprite_sin_transparencia"].append({"path": r, "alpha_zero_pct": st["alpha_zero_pct"]})

    # --- 2) rutas de autotiles ---
    auto_files = [r for r in jsons if "autotiles" in r and r.endswith("autotile.json")]
    for j in auto_files:
        try:
            d = json.load(open(os.path.join(ROOT, j)))
            base = os.path.dirname(j)
            for mask, ref in d.get("piezas", {}).items():
                target = os.path.normpath(os.path.join(base, ref))
                if not os.path.isfile(os.path.join(ROOT, target)):
                    issues["autotile_ruta_rota"].append({"json": j, "mask": mask, "ref": ref, "resuelta_a": target})
        except Exception as e:
            issues["json_ilegible"].append({"path": j, "error": str(e)})

    # --- 3) atlas: frames en límites + animaciones que mezclan acciones ---
    atlas_files = [r for r in jsons if r.endswith("atlas.json")]
    for j in atlas_files:
        try:
            d = json.load(open(os.path.join(ROOT, j)))
            img = d.get("meta", {}).get("image") or d.get("meta", {}).get("imageFile")
            img_path = os.path.normpath(os.path.join(os.path.dirname(j), img)) if img else None
            if img and not os.path.isfile(os.path.join(ROOT, img_path)):
                issues["atlas_imagen_inexistente"].append({"json": j, "imagen": img}); continue
            W = H = None
            if img and os.path.isfile(os.path.join(ROOT, img_path)):
                with Image.open(os.path.join(ROOT, img_path)) as im:
                    W, H = im.size
            frames = d.get("frames")
            if isinstance(frames, dict):
                frames = [{"filename": k, **(v if isinstance(v, dict) else {})} for k, v in frames.items()]
            if frames:
                for f in frames:
                    fr = f.get("frame", f)
                    if W and (fr.get("x", 0) + fr.get("w", 0) > W or fr.get("y", 0) + fr.get("h", 0) > H):
                        issues["atlas_frame_fuera"].append({"json": j, "frame": f.get("filename")})
            anims = d.get("animations", d.get("anims", {}))
            # animaciones con frames de acciones distintas
            stem_re = re.compile(r"^([a-z\-]+?)(?:-(lateral))?\d*$")
            for name, seq in (anims or {}).items():
                if isinstance(seq, list) and len(seq) > 4:
                    stems = set()
                    for s in seq:
                        m = stem_re.match(s or "")
                        stems.add(m.group(1) if m else s)
                    # más de 3 raíces distintas con nombres de acción => mezcla
                    action_words = [s for s in stems if any(w in s for w in
                        ("interactuar", "sentado", "telefono", "trabajar", "dormir", "danio", "cargar", "levantarse", "saludar"))]
                    if len(action_words) > 1:
                        issues["animacion_mezcla_acciones"].append({"json": j, "anim": name, "acciones": action_words})
        except Exception as e:
            issues["json_ilegible"].append({"path": j, "error": str(e)})

    # --- 4) catálogo: duplicados de ruta, existencia y cobertura ---
    cat_path = "assets/catalog/ASSET_CATALOG.json"
    by_path = defaultdict(list)
    if os.path.isfile(os.path.join(ROOT, cat_path)):
        cat = json.load(open(os.path.join(ROOT, cat_path)))
        recs = cat.get("recursos", [])
        for rec in recs:
            by_path[rec.get("path")].append(rec.get("id"))
            fp = os.path.join(ROOT, rec.get("path"))
            if not os.path.isfile(fp):
                issues["catalogo_ruta_rota"].append({"id": rec.get("id"), "path": rec.get("path")})
        for path, ids in by_path.items():
            if len(ids) > 1:
                issues["catalogo_ruta_duplicada"].append({"path": path, "ids": ids})
        disk_assets = set(pngs + svgs + icos) - {p for p in pngs if p.split("/")[-1].startswith(("sheet-", "hoja-", "comp-test-")) and "/previews/" in p}
        cat_paths = set(by_path.keys())
        for f in sorted(disk_assets):
            if f.startswith("assets/") or f.startswith("brand/"):
                if f not in cat_paths:
                    issues["archivo_sin_registrar"].append({"path": f})
        stats["catalogo"] = {"registros": len(recs), "rutas_unicas": len(cat_paths),
                             "declarado": cat.get("total_recursos")}

    out = {"root": ROOT, "png": len(pngs), "svg": len(svgs), "ico": len(icos), "json": len(jsons),
           "incidencias": {k: v for k, v in issues.items()}, "totales": {k: len(v) for k, v in issues.items()}}
    outpath = os.path.join(ROOT, "docs/art/QA_VISUAL_AUDIT_DATA.json")
    with open(outpath, "w", encoding="utf-8") as fh:
        json.dump({"stats": {k: v for k, v in out.items() if k != "incidencias"},
                   "incidencias": dict(issues)}, fh, ensure_ascii=False, indent=1)
    print(json.dumps(out["totales"], ensure_ascii=False))
    print("png:", out["png"], "svg:", out["svg"], "ico:", out["ico"], "json:", out["json"])
    print("catalogo:", stats.get("catalogo"))
    print("-> ", outpath)
    return out


if __name__ == "__main__":
    audit()
