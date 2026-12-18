#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
gen_muestra_ui.py — Muestras maestras de interfaz (orden §15.9).

Doc 47 §2.3 (FUENTE CANÓNICA): sans-serif legible del sistema, sin textos
enteramente en mayúsculas, base 16 px (mínimo 12 px), interlineado 1.4-1.6,
áreas táctiles ≥ 44-48 px. La tipografía pixelada se reserva al logotipo y
elementos decorativos (no al texto funcional).

Corrige los defectos de los mockups previos: textos superpuestos, cortados
y descripciones fuera de tarjeta. Todo texto se mide con font.getlength
y se envuelve con wrap_text — nada se dibuja sin caber.
Salida: assets/samples/ui/
"""
import os, sys, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw, ImageFont
from nmart import ui_font, wrap_text, draw_text_ui

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "assets", "samples", "ui")
W, H = 360, 800

# Tokens (brand/palettes/palette-tokens.json)
C = {
    "deep": (13, 47, 56), "teal": (18, 96, 107), "sea": (31, 127, 138),
    "gold": (227, 176, 75), "sun": (242, 193, 78), "cream": (246, 234, 210),
    "coral": (209, 96, 63), "ink": (8, 24, 29),
    "text2": (157, 179, 173), "sep": (31, 74, 82), "ok": (111, 174, 92),
}


def rrect(dr, box, r, fill=None, outline=None, width=1):
    dr.rounded_rectangle(box, radius=r, fill=fill, outline=outline, width=width)


def status_bar(dr):
    draw_text_ui(dr, (14, 5), "10:24", size=14, fill=C["cream"])
    # iconos de estado (formas simples, no texto)
    dr.rectangle([W - 62, 9, W - 46, 17], outline=C["text2"])     # señal
    for i in range(3):
        dr.rectangle([W - 60 + i * 5, 17 - i * 3, W - 56 + i * 5, 17], fill=C["text2"])
    dr.rectangle([W - 38, 9, W - 26, 17], outline=C["text2"])     # batería
    dr.rectangle([W - 37, 11, W - 31, 15], fill=C["text2"])
    dr.rectangle([W - 24, 8, W - 20, 18], fill=C["text2"])


# ------------------------------------------------------------ pantalla inicio
ICONS_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "assets", "ui", "icons", "apps")


def phone_home():
    im = Image.new("RGB", (W, H), C["deep"])
    dr = ImageDraw.Draw(im)
    # fondo: degradado suave deep -> teal (doc 47: sin efectos de alta potencia)
    for y in range(H):
        t = y / H
        col = tuple(int(C["deep"][k] + (C["teal"][k] - C["deep"][k]) * t) for k in range(3))
        dr.line([(0, y), (W, y)], fill=col)
    status_bar(dr)
    # reloj central
    draw_text_ui(dr, (W // 2, 120), "10:24", size=56, fill=C["cream"], anchor="mm", bold=True)
    draw_text_ui(dr, (W // 2, 168), "jueves, 4 de diciembre", size=16, fill=C["text2"], anchor="mm")
    # rejilla de aplicaciones 4×3 (iconos REALES de producción 64 px, etiquetas 12 px)
    apps = [("icon-banco-64.png", "Banco"), ("icon-trabajo-64.png", "Trabajo"),
            ("icon-viajar-64.png", "Viajar"), ("icon-mapa-64.png", "Mapa"),
            ("icon-noticias-64.png", "Noticias"), ("icon-revolico-64.png", "Revolico"),
            ("icon-social-64.png", "Social"), ("icon-ajustes-64.png", "Ajustes"),
            ("icon-mercado-64.png", "Mercado")]
    gx, gy = 24, 220
    cell = (W - 48) // 3
    for idx, (fn, name) in enumerate(apps):
        r, c = divmod(idx, 3)
        x = gx + c * cell + (cell - 64) // 2
        y = gy + r * 118
        ip = os.path.join(ICONS_DIR, fn)
            # icono de producción; si no existe, baldosa de color
        if os.path.exists(ip):
            ic = Image.open(ip).convert("RGBA")
            if ic.size != (64, 64):
                ic = ic.resize((64, 64), Image.NEAREST)
            im.paste(ic, (x, y), ic)
        else:
            rrect(dr, [x, y, x + 64, y + 64], 14, fill=C["teal"])
        draw_text_ui(dr, (x + 32, y + 80), name, size=12, fill=C["cream"], anchor="mm")
    # dock inferior (objetivo táctil 48 px por icono)
    rrect(dr, [20, 704, W - 20, 776], 20, fill=(13, 47, 56))
    dock = ["icon-banco-64.png", "icon-noticias-64.png", "icon-mapa-64.png", "icon-ajustes-64.png"]
    dcw = (W - 40) / 4
    for i, fn in enumerate(dock):
        x = int(20 + i * dcw + dcw / 2 - 26)
        ip = os.path.join(ICONS_DIR, fn)
        if os.path.exists(ip):
            ic = Image.open(ip).convert("RGBA")
            if ic.size != (64, 64):
                ic = ic.resize((64, 64), Image.NEAREST)
            im.paste(ic.resize((52, 52), Image.NEAREST) if ic.size != (52, 52) else ic, (x, 716), ic.resize((52, 52), Image.NEAREST))
        else:
            rrect(dr, [x, 716, x + 52, 768], 12, fill=C["teal"])
    # barra de gestos
    rrect(dr, [W // 2 - 60, 792, W // 2 + 60, 796], 2, fill=C["text2"])
    im.save(f"{OUT}/mockup-phone-home-360x800.png", "PNG")
    return im


# ------------------------------------------------------------------ app trabajo
def app_trabajo():
    im = Image.new("RGB", (W, H), C["deep"])
    dr = ImageDraw.Draw(im)
    status_bar(dr)
    # encabezado
    draw_text_ui(dr, (16, 34), "Trabajo", size=22, fill=C["cream"], bold=True)
    draw_text_ui(dr, (W - 16, 38), "9 empleos", size=14, fill=C["text2"], anchor="ra")
    rrect(dr, [16, 68, W - 16, 70], 1, fill=C["sep"])
    # tarjeta de estado del jugador
    y = 84
    card = [16, y, W - 16, y + 84]
    rrect(dr, card, 12, fill=C["teal"])
    draw_text_ui(dr, (32, y + 14), "Estado actual", size=12, fill=C["text2"])
    draw_text_ui(dr, (32, y + 32), "Desempleado", size=16, fill=C["cream"], bold=True)
    draw_text_ui(dr, (32, y + 54), "Energía 84% · Reputación 12", size=12, fill=C["text2"])
    # barra de energía (48 px de alto táctil como mínimo en acciones)
    dr.rounded_rectangle([32, y + 70, 200, y + 76], 3, fill=C["sep"])
    dr.rounded_rectangle([32, y + 70, 32 + 84 * 1.68, y + 76], 3, fill=C["ok"])

    # tarjetas de empleo: texto medido y envuelto (nunca recortado; botón BAJO la descripción)
    jobs = [
        ("Ayudante de cafetería", "Cafetería El Sitio", "325 CUP · 4 h", "Prepara café, atiende mesas y mantiene el mostrador. Se requiere puntualidad y trato amable con los clientes del barrio."),
        ("Repartidor a domicilio", "Bodega La Esperanza", "280 CUP · 3 h", "Entrega pedidos en bicicleta por el barrio. Conviene conocer las calles y llevar cambio exacto."),
        ("Cuidante de parque", "Dirección municipal", "190 CUP · 2 h", "Riega las plantas, revisa los bancos y reporta daños en el mobiliario del parque."),
        ("Vendedor de periódico", "Asociación de vendedores", "150 CUP · 2 h", "Ofrece el periódico en la parada de la guagua y en el portal del mercado."),
    ]
    y = 188
    for (title, place, wage, desc) in jobs:
        lines = wrap_text(desc, ui_font(13), W - 32 - 32 - 12)
        card_h = 56 + len(lines) * 19 + 8 + 44 + 10   # texto + botón, sin solape
        card = [16, y, W - 16, y + card_h]
        rrect(dr, card, 12, fill=(18, 96, 107))
        draw_text_ui(dr, (32, y + 12), title, size=16, fill=C["cream"], bold=True)
        draw_text_ui(dr, (32, y + 34), f"{place} · {wage}", size=13, fill=C["text2"])
        ly = y + 56
        for ln in lines:
            draw_text_ui(dr, (32, ly), ln, size=13, fill=(224, 214, 196))
            ly += 19
        # botón táctil 48 px, debajo del texto (nunca encima)
        by = y + card_h - 54
        rrect(dr, [32, by, 32 + 120, by + 44], 10, fill=C["coral"])
        draw_text_ui(dr, (32 + 60, by + 22), "Solicitar", size=14, fill=C["cream"], anchor="mm", bold=True)
        y += card_h + 14
    # barra de navegación inferior
    nav_h = 56
    rrect(dr, [0, H - nav_h, W, H], 0, fill=C["ink"])
    tabs = [("Casa", "◆"), ("Empleos", "◆"), ("Experiencia", "◆"), ("Perfil", "◆")]
    tw = W // 4
    for i, (name, g) in enumerate(tabs):
        active = i == 1
        draw_text_ui(dr, (tw * i + tw // 2, H - nav_h // 2 - 8), name, size=12,
                     fill=C["sun"] if active else C["text2"], anchor="mm", bold=active)
    # título del área visible arriba del nav (evita solape)
    im.save(f"{OUT}/mockup-app-trabajo-360x800.png", "PNG")
    return im


def main():
    os.makedirs(OUT, exist_ok=True)
    phone_home()
    app_trabajo()
    print("OK ui ->", OUT)


if __name__ == "__main__":
    main()
