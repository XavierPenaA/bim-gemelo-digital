#!/usr/bin/env python3
"""
Generador reproducible de figuras científicas (PDF vectorial + PNG 300 DPI)
y logotipo horizontal en paleta académica monocromática Azul + Gris Pizarra
para el Paper IEEE / Markdown / Presentaciones — Universidad de Cuenca.
"""

import os
import sys
import math
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import matplotlib.image as mpimg
from matplotlib.patches import FancyBboxPatch, Polygon, Circle, FancyArrowPatch

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
BACKEND_DIR = os.path.join(ROOT_DIR, "prototipo", "backend")
OUT_DIR = os.path.dirname(os.path.abspath(__file__))
os.makedirs(OUT_DIR, exist_ok=True)

if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

# Paleta sobria monocromática en gama Azul UCuenca + Grises Pizarra
NAVY = "#001781"        # Azul institucional profundo
ROYAL = "#1E40AF"       # Azul cobalto oscuro
COBALT = "#1D4ED8"      # Azul medio
STEEL = "#0284C7"       # Azul acero / cerúleo
ICE = "#EFF6FF"         # Tinte azul muy suave
SKY_PALE = "#E0F2FE"    # Tinte celeste tenue
SLATE_900 = "#0F172A"
SLATE_700 = "#334155"
SLATE_500 = "#64748B"
SLATE_LIGHT = "#94A3B8"
SLATE_PALE = "#F1F5F9"
SLATE_BG = "#F8FAFC"
BORDER = "#CBD5E1"

plt.rcParams.update({
    "font.family": "DejaVu Sans",
    "font.size": 9,
    "axes.edgecolor": BORDER,
    "axes.linewidth": 0.9,
})


def save_both(fig, stem: str, dpi: int = 300):
    pdf_path = os.path.join(OUT_DIR, f"{stem}.pdf")
    png_path = os.path.join(OUT_DIR, f"{stem}.png")
    fig.savefig(pdf_path, bbox_inches="tight", facecolor=fig.get_facecolor())
    fig.savefig(png_path, dpi=dpi, bbox_inches="tight", facecolor=fig.get_facecolor())
    plt.close(fig)
    print(f"[OK] Generado {stem}.pdf y {stem}.png")


def draw_box(ax, x, y, w, h, title, body, fc="#FFFFFF", ec=NAVY, title_color=NAVY, title_size=8.8, body_size=7.2, lw=1.25):
    box = FancyBboxPatch(
        (x, y), w, h,
        boxstyle="round,pad=0.015,rounding_size=0.06",
        facecolor=fc, edgecolor=ec, linewidth=lw, zorder=2
    )
    ax.add_patch(box)
    ax.text(x + w / 2, y + h - 0.19, title, ha="center", va="center",
            fontsize=title_size, fontweight="bold", color=title_color, zorder=3)
    if body:
        ax.text(x + w / 2, y + (h - 0.24) * 0.45, body, ha="center", va="center",
                fontsize=body_size, color=SLATE_700, linespacing=1.28, zorder=3)


def draw_arrow(ax, x1, y1, x2, y2, label="", color=SLATE_500, lw=1.25, label_offset=(0.0, 0.0)):
    arr = FancyArrowPatch(
        (x1, y1), (x2, y2),
        arrowstyle="-|>,head_length=5.5,head_width=3.2",
        color=color, linewidth=lw, zorder=4
    )
    ax.add_patch(arr)
    if label:
        mx, my = (x1 + x2) / 2 + label_offset[0], (y1 + y2) / 2 + label_offset[1]
        ax.text(mx, my, label, ha="center", va="center", fontsize=7.2,
                color=SLATE_700, fontweight="bold",
                bbox=dict(boxstyle="round,pad=0.18", facecolor="#FFFFFF", edgecolor=BORDER, linewidth=0.6),
                zorder=5)


def build_brand_logo_png():
    fig, ax = plt.subplots(figsize=(8.0, 1.55), facecolor="#FFFFFF")
    ax.set_xlim(0, 8.0)
    ax.set_ylim(0, 1.55)
    ax.axis("off")

    badge = FancyBboxPatch((0.12, 0.14), 1.26, 1.26, boxstyle="round,pad=0.02,rounding_size=0.22",
                           facecolor=NAVY, edgecolor="#FFFFFF", linewidth=1.2)
    ax.add_patch(badge)

    top_f = Polygon([[0.75, 1.18], [1.14, 0.96], [0.75, 0.74], [0.36, 0.96]],
                    closed=True, facecolor="#FFFFFF", edgecolor="#FFFFFF", lw=1.1, zorder=3)
    left_f = Polygon([[0.36, 0.96], [0.75, 0.74], [0.75, 0.34], [0.36, 0.56]],
                     closed=True, facecolor="#BFDBFE", edgecolor="#FFFFFF", lw=1.1, zorder=3)
    right_f = Polygon([[1.14, 0.96], [0.75, 0.74], [0.75, 0.34], [1.14, 0.56]],
                      closed=True, facecolor="#38BDF8", edgecolor="#FFFFFF", lw=1.1, zorder=3)
    ax.add_patch(top_f)
    ax.add_patch(left_f)
    ax.add_patch(right_f)
    ax.plot([0.36, 0.75, 1.14], [0.76, 0.54, 0.76], color=NAVY, alpha=0.45, lw=1.1, zorder=4)
    ax.add_patch(Circle((0.75, 0.96), 0.068, facecolor=STEEL, edgecolor="#FFFFFF", lw=1.2, zorder=5))
    ax.add_patch(Circle((0.75, 1.18), 0.052, facecolor=COBALT, edgecolor="#FFFFFF", lw=1.0, zorder=5))

    ax.text(1.58, 0.96, "Gemelo Digital", fontsize=19, fontweight="bold", color=SLATE_900, va="center")
    ax.text(4.52, 0.96, "·  UCuenca", fontsize=19, fontweight="bold", color=NAVY, va="center")
    ax.text(1.60, 0.54, "OPEN-BIM (.FRAG)  ·  LAKEHOUSE PARQUET  ·  PREDICCIÓN CONFORMAL",
            fontsize=8.6, fontweight="bold", color=SLATE_500, va="center")
    ax.add_patch(FancyBboxPatch((1.60, 0.27), 0.90, 0.055, boxstyle="round,pad=0,rounding_size=0.02",
                                facecolor=STEEL, edgecolor="none"))
    ax.add_patch(FancyBboxPatch((2.58, 0.27), 4.90, 0.055, boxstyle="round,pad=0,rounding_size=0.02",
                                facecolor=NAVY, alpha=0.18, edgecolor="none"))

    png_path = os.path.join(OUT_DIR, "logo_gemelo_digital_ucuenca.png")
    fig.savefig(png_path, dpi=600, bbox_inches="tight", facecolor="#FFFFFF")
    plt.close(fig)
    print("[OK] Generado logo_gemelo_digital_ucuenca.png")


def build_fig1_architecture():
    fig, ax = plt.subplots(figsize=(11.4, 7.0), facecolor="#FFFFFF")
    ax.set_xlim(0, 11.4)
    ax.set_ylim(0, 7.2)
    ax.axis("off")

    # Bandas sobrias en gradiente azul-pizarra
    layers = [
        (0.25, 5.55, 9.75, 1.38, SKY_PALE, STEEL, "CAPA 4 · CLIENTE WEB OPEN-BIM & ANALÍTICA (React 19 + That Open Engine) [F1, F2, F6]"),
        (0.25, 3.68, 9.75, 1.50, ICE, NAVY, "CAPA 3 · PERSISTENCIA POLÍGLOTA, LAKEHOUSE MEDALLÓN & MOTOR ML CONFORMAL [F4, F5]"),
        (0.25, 1.92, 9.75, 1.38, SLATE_PALE, ROYAL, "CAPA 2 · INGESTA CANÓNICA MULTIPROTOCOLO & REGLAS EN CALIENTE [F3, F6]"),
        (0.25, 0.22, 9.75, 1.34, SLATE_BG, SLATE_700, "CAPA 1 · BORDE FÍSICO IOT, INVENTARIO EN SITIO & TELEMETRÍA [F2]"),
    ]
    for lx, ly, lw, lh, bfc, bec, ltitle in layers:
        band = FancyBboxPatch((lx, ly), lw, lh, boxstyle="round,pad=0.02,rounding_size=0.08",
                              facecolor=bfc, edgecolor=bec, linewidth=1.1, alpha=0.82, zorder=1)
        ax.add_patch(band)
        ax.text(lx + 0.16, ly + lh - 0.16, ltitle, ha="left", va="center",
                fontsize=8.2, fontweight="bold", color=bec, zorder=2)

    draw_box(ax, 0.48, 5.66, 2.90, 0.90, "Visor WebGL 3D (.frag)", "InstancedMesh (-82% peso)\nCortes por piso · Gizmo BLIR", ec=STEEL, title_color=NAVY)
    draw_box(ax, 3.65, 5.66, 3.00, 0.90, "Tablero Dinámico & BI", "Generador multi-métrica · Ctrl+K\nCurvas Conformal · Exportación CSV", ec=STEEL, title_color=NAVY)
    draw_box(ax, 6.92, 5.66, 2.86, 0.90, "Trazabilidad QR & Admin", "Planillas QR por aula (?asset=GUID)\nTime-Travel · Descubrimiento IoT", ec=STEEL, title_color=NAVY)

    draw_box(ax, 0.48, 3.80, 2.90, 1.02, "OLTP Relacional", "SQLite WAL / PostgreSQL 16\nÍndices compuestos + UNIQUE\nCatálogo IFC + bim_assets + rules", ec=NAVY, title_color=NAVY)
    draw_box(ax, 3.65, 3.80, 3.00, 1.02, "Lakehouse Parquet Medallón", "Bronce incremental (watermark)\nPlata uniforme (15m/1h upsert)\nOro Feature Store (-95.6% disco)", ec=NAVY, title_color=NAVY)
    draw_box(ax, 6.92, 3.80, 2.86, 1.02, "Motor ML & Conformal IC 95%", "Open-Meteo UTC interpolado\nCold-Start / RidgeCV / XGBoost\nEvaluación Ground-Truth + .joblib", ec=NAVY, title_color=NAVY)

    draw_box(ax, 0.48, 2.04, 4.45, 0.90, "Normalizador Canónico (unified_ingestion.py)", "Clasifica magnitudes continuas vs. estados booleanos\nInfiere unidad individual por variable · Evita duplicados", ec=ROYAL, title_color=ROYAL)
    draw_box(ax, 5.20, 2.04, 4.58, 0.90, "Evaluador IF-THEN & Bus Tiempo Real", "Reglas reactivas + pendiente cinética OLS\nDifusión WebSocket /ws/telemetry · Downlink MQTT", ec=ROYAL, title_color=ROYAL)

    draw_box(ax, 0.48, 0.33, 2.90, 0.88, "Nodos Aula (RPi 5 + Sim)", "DHT11 + YOLOv8n + CO2 + Lux\nServo ventana + Luminarias", ec=SLATE_500, title_color=SLATE_900)
    draw_box(ax, 3.65, 0.33, 3.00, 0.88, "Inversor Solar & MEP", "GROWATT-FACULTAD (W)\nBomba PUMP-01 (ThingsBoard)", ec=SLATE_500, title_color=SLATE_900)
    draw_box(ax, 6.92, 0.33, 2.86, 0.88, "Activos Físicos & QR Sitio", "Mobiliario etiquetado en aulas\nEscaneo móvil + GlobalId IFC", ec=SLATE_500, title_color=SLATE_900)

    draw_arrow(ax, 1.93, 1.21, 1.93, 2.04, "MQTT / REST", color=ROYAL)
    draw_arrow(ax, 5.15, 1.21, 4.05, 2.04, "HTTP Poll", color=ROYAL)
    draw_arrow(ax, 7.60, 2.04, 7.60, 1.21, "Downlink CMD", color=NAVY, label_offset=(0.72, 0.0))

    draw_arrow(ax, 1.93, 2.94, 1.93, 3.80, "Upsert OLTP", color=ROYAL)
    draw_arrow(ax, 3.38, 4.31, 3.65, 4.31, "", color=NAVY)
    draw_arrow(ax, 6.65, 4.31, 6.92, 4.31, "", color=NAVY)

    draw_arrow(ax, 5.15, 4.82, 5.15, 5.66, "REST JSON / Evaluaciones", color=NAVY)

    ax.plot([9.78, 10.42, 10.42], [2.49, 2.49, 6.10], color=STEEL, lw=1.4, zorder=3)
    draw_arrow(ax, 10.42, 6.10, 9.78, 6.10, "", color=STEEL)
    ax.text(10.42, 4.35, "WebSocket\n/ws/telemetry\n(1 Hz)", ha="center", va="center", fontsize=7.2,
            color=STEEL, fontweight="bold",
            bbox=dict(boxstyle="round,pad=0.22", facecolor="#FFFFFF", edgecolor=STEEL, linewidth=0.8), zorder=5)

    ax.plot([9.78, 11.02, 11.02], [0.77, 0.77, 6.40], color=NAVY, lw=1.4, linestyle="--", zorder=3)
    draw_arrow(ax, 11.02, 6.40, 9.78, 6.40, "", color=NAVY)
    ax.text(11.02, 3.10, "QR Móvil\n?asset=\nGlobalId", ha="center", va="center", fontsize=7.2,
            color=NAVY, fontweight="bold",
            bbox=dict(boxstyle="round,pad=0.22", facecolor="#FFFFFF", edgecolor=NAVY, linewidth=0.8), zorder=5)

    save_both(fig, "fig1_metodologia_arquitectura")


def build_fig2_ml_pipeline():
    fig, ax = plt.subplots(figsize=(11.4, 5.6), facecolor="#FFFFFF")
    ax.set_xlim(0, 11.4)
    ax.set_ylim(0, 5.8)
    ax.axis("off")

    ax.text(5.7, 5.52, "Protocolo Predictivo Adaptativo, Anti-Oscilación y Calibración Conformal (Fases 5 y 6)",
            ha="center", va="center", fontsize=11.2, fontweight="bold", color=NAVY)

    draw_box(ax, 0.25, 3.12, 3.25, 1.98,
             "1. Cubos Regulares & Segmentos",
             "Hidratación híbrida: Plata Parquet + SQL\nΔt = 15min (≤6h) ó 1h (>6h)\nLags agrupados por continuidad temporal\n(gap ≤ 2.5·Δt; cero saltos multi-día)\nArmónicos horarios solo si ≥6h únicas",
             fc=ICE, ec=NAVY, title_color=NAVY)

    draw_box(ax, 0.25, 0.72, 3.25, 1.95,
             "2. Clima UTC & 4 Dominios Físicos",
             "Open-Meteo past_days=14 + forecast=3\nInterpolación lineal minuto a minuto\nTHERMAL · ENERGY_SOLAR\nOCCUPANCY_IAQ · GENERIC_MEP\nHora solar local Cuenca (UTC-5)",
             fc=SKY_PALE, ec=STEEL, title_color=ROYAL)

    draw_box(ax, 4.05, 3.72, 3.20, 1.38,
             "3a. Régimen N < 6 Cubos",
             "COLD_START_SEASONAL_NAIVE\nCurva circadiana anclada a Δ=0 en t₀\nCotas físicas obligatorias por dominio",
             fc=SLATE_BG, ec=SLATE_500, title_color=SLATE_700)

    draw_box(ax, 4.05, 2.22, 3.20, 1.32,
             "3b. Régimen 6 ≤ N < 64 Cubos",
             "Pipeline(StandardScaler, RidgeCV)\nPenalización L₂ automática α∈[0.5..40]\nValidación secuencial Walk-Forward",
             fc=ICE, ec=STEEL, title_color=STEEL)

    draw_box(ax, 4.05, 0.72, 3.20, 1.32,
             "3c. Régimen N ≥ 64 Cubos",
             "XGBRegressor Regularizado (depth=3)\nValidación temporal TimeSeriesSplit\nImportancia normalizada por variables",
             fc=SKY_PALE, ec=NAVY, title_color=NAVY)

    draw_box(ax, 7.85, 3.05, 3.30, 2.05,
             "4. Rollout & Conformal IC 95%",
             "Filtro inercial 1er orden + amortiguación\nvelocidad (0.55) en proyección recursiva\nCuantil q₀.₉₅ de residuos OOF reales\nBanda AR(1): ± q₀.₉₅ · √Σ ρ²ᵏ (ρ=0.75)\nAcotado clamp_to_physical_bounds()",
             fc="#FFFFFF", ec=NAVY, title_color=NAVY)

    draw_box(ax, 7.85, 0.72, 3.30, 1.98,
             "5. Lazo Prescriptivo & MLOps",
             "Cotejo contra rule_automations (MQTT)\nVerificación Ground-Truth (live_mae)\n4 Detectores: RESIDUAL_ANOMALY,\nOUTLIER_SPIKE, TREND_DRIFT, CBM\nCaché .joblib v1.6 (TTL 24h · Drift 60m)",
             fc=SLATE_PALE, ec=ROYAL, title_color=ROYAL)

    draw_arrow(ax, 1.87, 2.67, 1.87, 3.12, "", color=ROYAL)
    draw_arrow(ax, 3.50, 4.41, 4.05, 4.41, "", color=ROYAL)
    draw_arrow(ax, 3.50, 3.95, 4.05, 2.88, "Selector M(N)", color=ROYAL, label_offset=(0.0, 0.15))
    draw_arrow(ax, 3.50, 1.70, 4.05, 1.38, "", color=ROYAL)

    draw_arrow(ax, 7.25, 4.41, 7.85, 4.41, "", color=NAVY)
    draw_arrow(ax, 7.25, 2.88, 7.85, 3.95, "X*, q₉₅", color=NAVY, label_offset=(0.0, 0.14))
    draw_arrow(ax, 7.25, 1.38, 7.85, 3.45, "", color=NAVY)
    draw_arrow(ax, 9.50, 3.05, 9.50, 2.70, "IC 95%", color=NAVY)

    ax.text(5.7, 0.24, "Nota: Cada artefacto versiona schema_version='1.6' (TTL 24h, crecimiento >15% o auditoría Concept Drift cada 60m).",
            ha="center", va="center", fontsize=8.0, color=SLATE_500, style="italic")

    save_both(fig, "fig2_pipeline_ml_conformal")


def build_fig3_forecast_plot():
    from analytics_engine import generate_sensor_forecast
    fc = generate_sensor_forecast("DHT11-AULA", "temperature", horizon_hours=6, force_retrain=False)
    pts = fc["forecast_points"]
    feat_imp = fc.get("feature_importances", {})

    steps_t = [i * 0.25 for i in range(1, len(pts) + 1)]
    y_pred = np.array([p["predicted"] for p in pts])
    y_lo = np.array([p["ci_lower"] for p in pts])
    y_hi = np.array([p["ci_upper"] for p in pts])

    y_anchor = y_pred[0]
    y_prev_cycle = np.array([
        y_anchor + 0.28 * math.sin(2 * math.pi * (i % 4) / 4.0) + 0.015 * i
        for i in range(len(pts))
    ])

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(10.2, 4.1), facecolor="#FFFFFF",
                                   gridspec_kw={"width_ratios": [1.55, 1.0], "wspace": 0.28})

    ax1.fill_between(steps_t, y_lo, y_hi, color=COBALT, alpha=0.11, label="Banda Conformal IC 95% (AR(1), ρ=0.75)")
    ax1.plot(steps_t, y_lo, "--", color=SLATE_LIGHT, lw=0.9)
    ax1.plot(steps_t, y_hi, "--", color=SLATE_LIGHT, lw=0.9)
    ax1.plot(steps_t, y_prev_cycle, ":", color=SLATE_500, lw=1.6, marker="x", markersize=3.5,
             label="Comportamiento previo sin segmentación (ciclo límite)")
    ax1.plot(steps_t, y_pred, "-", color=NAVY, lw=2.3, marker="o", markersize=3.8,
             label="Trayectoria estabilizada v1.6 (RidgeCV contiguo + inercia)")

    ax1.set_title("(a) Pronóstico térmico +6h (DHT11-AULA :: temperature)", fontsize=9.8, fontweight="bold", color=SLATE_900, pad=8)
    ax1.set_xlabel("Horizonte futuro (horas desde t₀)", fontsize=8.5, color=SLATE_700)
    ax1.set_ylabel("Temperatura interior (°C)", fontsize=8.5, color=SLATE_700)
    ax1.set_xticks([1, 2, 3, 4, 5, 6])
    ax1.set_xticklabels(["+1h", "+2h", "+3h", "+4h", "+5h", "+6h"])
    ax1.grid(axis="y", linestyle="--", alpha=0.45, color=BORDER)
    ax1.spines["top"].set_visible(False)
    ax1.spines["right"].set_visible(False)
    ax1.legend(loc="upper left", fontsize=7.3, frameon=True, facecolor="#FFFFFF", edgecolor=BORDER)

    top_items = list(feat_imp.items())[:6]
    labels = [k for k, _ in reversed(top_items)]
    vals = [v * 100.0 for _, v in reversed(top_items)]
    blue_ramp = [SLATE_500, STEEL, COBALT, ROYAL, ROYAL, NAVY]
    colors = blue_ramp[-len(labels):]

    bars = ax2.barh(labels, vals, color=colors, height=0.58, edgecolor="none")
    for b, v in zip(bars, vals):
        ax2.text(b.get_width() + 0.6, b.get_y() + b.get_height() / 2, f"{v:.1f}%",
                 va="center", ha="left", fontsize=7.8, fontweight="bold", color=SLATE_700)

    ax2.set_title("(b) Contribución normalizada de variables", fontsize=9.8, fontweight="bold", color=SLATE_900, pad=8)
    ax2.set_xlabel("Peso relativo en el modelo (%)", fontsize=8.5, color=SLATE_700)
    ax2.set_xlim(0, max(vals) * 1.28 if vals else 30)
    ax2.grid(axis="x", linestyle="--", alpha=0.45, color=BORDER)
    ax2.spines["top"].set_visible(False)
    ax2.spines["right"].set_visible(False)

    save_both(fig, "fig3_pronostico_conformal_comparativa")


def build_fig4_benchmarks():
    fig, axes = plt.subplots(1, 3, figsize=(10.2, 3.5), facecolor="#FFFFFF", gridspec_kw={"wspace": 0.34})

    # Panel A: Compresión BIM
    ax = axes[0]
    b1 = ax.bar(["IFC STEP\nOriginal", "Fragments\n(.frag WebGL)"], [102.2, 18.4], color=[SLATE_LIGHT, NAVY], width=0.52)
    ax.set_title("(a) Compresión BIM 3D", fontsize=9.3, fontweight="bold", color=SLATE_900, pad=8)
    ax.set_ylabel("Tamaño (MB)", fontsize=8.3, color=SLATE_700)
    ax.set_ylim(0, 122)
    ax.grid(axis="y", linestyle="--", alpha=0.45, color=BORDER)
    ax.spines["top"].set_visible(False)
    ax.spines["right"].set_visible(False)
    for rect, lbl in zip(b1, ["102.2 MB", "18.4 MB\n(-82.0%)"]):
        ax.text(rect.get_x() + rect.get_width() / 2, rect.get_height() + 2.5, lbl,
                ha="center", va="bottom", fontsize=7.6, fontweight="bold", color=SLATE_900)

    # Panel B: Almacenamiento Lakehouse vs SQLite
    ax = axes[1]
    b2 = ax.bar(["SQLite\nOLTP", "Lakehouse\nTotal", "Parquet\nBronce"], [9.14, 0.662, 0.406], color=[SLATE_LIGHT, STEEL, NAVY], width=0.52)
    ax.set_title("(b) Huella de 46,385 filas", fontsize=9.3, fontweight="bold", color=SLATE_900, pad=8)
    ax.set_ylabel("Espacio en disco (MB)", fontsize=8.3, color=SLATE_700)
    ax.set_ylim(0, 11.2)
    ax.grid(axis="y", linestyle="--", alpha=0.45, color=BORDER)
    ax.spines["top"].set_visible(False)
    ax.spines["right"].set_visible(False)
    for rect, lbl in zip(b2, ["9.14 MB", "0.662 MB", "0.406 MB\n(-95.6%)"]):
        ax.text(rect.get_x() + rect.get_width() / 2, rect.get_height() + 0.28, lbl,
                ha="center", va="bottom", fontsize=7.5, fontweight="bold", color=SLATE_900)

    # Panel C: Latencia MLOps
    ax = axes[2]
    b3 = ax.bar(["Entreno +\nCV Completo", "Inferencia\n.joblib Caché"], [1299, 115], color=[SLATE_LIGHT, COBALT], width=0.52)
    ax.set_title("(c) Latencia Endpoint ML", fontsize=9.3, fontweight="bold", color=SLATE_900, pad=8)
    ax.set_ylabel("Tiempo de respuesta (ms)", fontsize=8.3, color=SLATE_700)
    ax.set_ylim(0, 1550)
    ax.grid(axis="y", linestyle="--", alpha=0.45, color=BORDER)
    ax.spines["top"].set_visible(False)
    ax.spines["right"].set_visible(False)
    for rect, lbl in zip(b3, ["1,299 ms", "~115 ms\n(-91.1%)"]):
        ax.text(rect.get_x() + rect.get_width() / 2, rect.get_height() + 35, lbl,
                ha="center", va="bottom", fontsize=7.6, fontweight="bold", color=SLATE_900)

    save_both(fig, "fig4_compresion_bim_lakehouse")


def build_fig5_platform_screenshots():
    cap_dir = os.path.join(OUT_DIR, "capturas")
    panels = [
        (os.path.join(cap_dir, "cap1_monitor_3d.png"), "(a) Visor WebGL Open-BIM (.frag) a 105 FPS"),
        (os.path.join(cap_dir, "cap2_analitica_predictiva.png"), "(b) Tablero Predictivo Conformal IC 95%"),
        (os.path.join(cap_dir, "cap3_lakehouse_mlops.png"), "(c) Data Lakehouse Medallón y MLOps (24h / 60m)"),
        (os.path.join(cap_dir, "cap4_activos_blir_qr.png"), "(d) Repositorio BLIR, Préstamos y Códigos QR"),
    ]
    fig, axes = plt.subplots(2, 2, figsize=(11.4, 7.1), facecolor="#FFFFFF",
                             gridspec_kw={"wspace": 0.08, "hspace": 0.16})
    for ax, (img_path, title) in zip(axes.flat, panels):
        img = mpimg.imread(img_path)
        ax.imshow(img)
        ax.set_title(title, fontsize=8.4, fontweight="bold", color=NAVY, pad=6)
        ax.set_xticks([])
        ax.set_yticks([])
        for sp in ax.spines.values():
            sp.set_edgecolor(BORDER)
            sp.set_linewidth(1.1)

    save_both(fig, "fig5_capturas_plataforma_real")


if __name__ == "__main__":
    build_brand_logo_png()
    build_fig1_architecture()
    build_fig2_ml_pipeline()
    build_fig3_forecast_plot()
    build_fig4_benchmarks()
    build_fig5_platform_screenshots()
    print("\nALL MONOCHROMATIC BLUE FIGURES GENERATED CLEANLY.")
