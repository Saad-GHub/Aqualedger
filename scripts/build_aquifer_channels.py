"""
Build dynamic, data-driven multi-layer aquifer (underground water channel) profiles
for each district using historical & current datasets in data/refined/.

No static per-district values are hardcoded: depth bands, confining barrier
thickness, water quality risks (E. coli, Arsenic, TDS/Brackish), recharge,
extraction pressure, and potability scores are all derived from each district's
observed metrics (medianDepthFt, p75DepthFt, PCRWR, MICS, GRACE TWS, CHIRPS,
PBS Tubewells, WRI Aqueduct, InSAR subsidence, and 2022 Floods).

Outputs:
1. data/refined/aquifer_channels_district_refined.csv
2. frontend/src/data/aquifer-channels.json
"""

from __future__ import annotations

import csv
import json
import math
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REFINED_DIR = ROOT / "data" / "refined"
OUT_CSV = REFINED_DIR / "aquifer_channels_district_refined.csv"
OUT_JSON = ROOT / "frontend" / "src" / "data" / "aquifer-channels.json"


def num(v: str | None) -> float | None:
    if v is None:
        return None
    s = v.strip()
    if not s:
        return None
    try:
        val = float(s)
        return val if math.isfinite(val) else None
    except ValueError:
        return None


def clamp(val: float, lo: float = 0.0, hi: float = 100.0) -> float:
    return max(lo, min(hi, val))


def read_rows(name: str) -> list[dict[str, str]]:
    with (REFINED_DIR / name).open("r", encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def classify_potability(score: float) -> str:
    if score >= 70:
        return "Drinkable"
    if score >= 45:
        return "Moderate (Treatment Required)"
    return "Unsafe (Non-Potable)"


def recommend_treatment(
    ecoli_risk: float, arsenic_risk: float, salinity_risk: float, potability: float
) -> str:
    if potability >= 75 and ecoli_risk < 25 and arsenic_risk < 15 and salinity_risk < 25:
        return "Minimal / Basic Filtration"
    treatments: list[str] = []
    if arsenic_risk >= 20:
        treatments.append("Arsenic Removal")
    if salinity_risk >= 35:
        treatments.append("RO Desalination")
    if ecoli_risk >= 30:
        treatments.append("UV / Chlorination")
    if not treatments:
        return "Standard Filtration"
    return " + ".join(treatments)


def build_district_channels(
    r: dict[str, str],
    city_flags: dict[str, int],
) -> dict[str, object]:
    district = r["district"]
    province = r["province"]

    # Observed depth distribution for this district
    med_depth = num(r.get("medianDepthFt"))
    p75_depth = num(r.get("p75DepthFt"))

    # If p75 is missing, derive from median; if both missing, use stress/rain proxy
    if med_depth is None and p75_depth is None:
        rain = num(r.get("normal_rain_mm_1991_2020")) or 400.0
        # Arid areas naturally have deeper water tables
        med_depth = clamp(220.0 - (rain * 0.12), 45.0, 220.0)
        p75_depth = round(med_depth * 1.35, 1)
    elif med_depth is not None and p75_depth is None:
        p75_depth = round(max(med_depth * 1.3, med_depth + 25.0), 1)
    elif med_depth is None and p75_depth is not None:
        med_depth = round(p75_depth * 0.72, 1)

    assert med_depth is not None and p75_depth is not None
    p75_depth = max(p75_depth, med_depth + 15.0)

    # Dynamic depth bands (feet) derived from district's own depth distribution
    shallow_max = round(max(25.0, med_depth * 0.55), 1)
    inter_min = round(shallow_max + max(10.0, (p75_depth - shallow_max) * 0.15), 1)
    inter_max = round(max(inter_min + 25.0, p75_depth * 1.05), 1)
    deep_min = round(inter_max + max(15.0, (p75_depth - med_depth) * 0.35), 1)
    deep_max = round(deep_min + max(60.0, p75_depth * 0.85), 1)

    # Confining barrier (aquitard) thickness between shallow->inter and inter->deep
    aquitard_upper_ft = round(inter_min - shallow_max, 1)
    aquitard_lower_ft = round(deep_min - inter_max, 1)

    # Observed contamination & hydrological drivers
    ecoli_hh = num(r.get("mics_pct_ecoli_in_household_water"))
    arsenic_10 = num(r.get("arsenic_pct_over_who10"))
    arsenic_50 = num(r.get("arsenic_pct_over_pak50"))
    brackish = num(r.get("brackishPct"))
    flood_pct = num(r.get("flood2022_pct_area_flooded")) or 0.0
    grace_trend = num(r.get("grace_trend_cm_per_yr_2002_2026")) or 0.0
    gw_decline = num(r.get("aqueduct_gw_decline_cm_per_yr")) or 0.0
    rain_mm = num(r.get("normal_rain_mm_1991_2020")) or 350.0
    rain_anom = num(r.get("recent_vs_normal_pct")) or 0.0
    subsidence = num(r.get("insar_max_subsidence_cm_per_yr")) or 0.0
    people_per_tw = num(r.get("people_per_tubewell"))
    pct_gw_irrig = num(r.get("pct_irrigated_with_groundwater")) or 0.0

    # City-level PCRWR flags boost confidence/risk when district survey is sparse
    has_bact = city_flags.get("has_bacterial", 0)
    has_ars = city_flags.get("has_arsenic", 0)
    has_tds = city_flags.get("has_tds", 0)

    # Base risk signals (0-100)
    base_ecoli = ecoli_hh if ecoli_hh is not None else (45.0 if has_bact else 25.0)
    base_arsenic = (
        (arsenic_10 * 0.7 + (arsenic_50 or 0.0) * 0.3)
        if arsenic_10 is not None
        else (35.0 if has_ars else 8.0)
    )
    base_salinity = brackish if brackish is not None else (40.0 if has_tds else 15.0)

    # Extraction & depletion pressure (0-100)
    depletion_pressure = clamp(
        (max(0.0, -grace_trend) * 18.0)
        + (max(0.0, gw_decline) * 4.5)
        + (pct_gw_irrig * 0.35)
        + (subsidence * 4.0)
        + (15.0 if (people_per_tw is not None and people_per_tw < 150) else 0.0)
    )

    # Recharge index (0-100)
    recharge_index = clamp((rain_mm / 12.0) + (rain_anom * 0.4) - (depletion_pressure * 0.25))

    # Cross-contamination risk: high extraction + thin aquitard + high surface flood/ecoli
    cross_contam_risk = round(
        clamp(
            (depletion_pressure * 0.45)
            + (flood_pct * 0.35)
            + (max(0.0, 25.0 - aquitard_lower_ft) * 1.2)
        ),
        1,
    )

    # --- Channel 1: Shallow Unconfined Aquifer ---
    # Most exposed to E. coli, surface runoff, and 2022 flood infiltration
    ch1_ecoli = round(clamp(base_ecoli * 1.15 + flood_pct * 0.35), 1)
    ch1_arsenic = round(clamp(base_arsenic * 0.55), 1)
    ch1_salinity = round(clamp(base_salinity * 0.85), 1)
    ch1_potability = round(
        clamp(100.0 - (ch1_ecoli * 0.55 + ch1_arsenic * 0.35 + ch1_salinity * 0.30)),
        1,
    )

    # --- Channel 2: Intermediate Semi-Confined Aquifer ---
    # Typical zone for geogenic Arsenic & moderate salinity
    ch2_ecoli = round(clamp(base_ecoli * 0.40 + (cross_contam_risk * 0.20)), 1)
    ch2_arsenic = round(clamp(base_arsenic * 1.15), 1)
    ch2_salinity = round(clamp(base_salinity * 1.05), 1)
    ch2_potability = round(
        clamp(100.0 - (ch2_ecoli * 0.30 + ch2_arsenic * 0.55 + ch2_salinity * 0.35)),
        1,
    )

    # --- Channel 3: Deep Confined Aquifer ---
    # Protected from surface E. coli, but vulnerable to over-extraction & deep salinity
    ch3_ecoli = round(clamp(base_ecoli * 0.12 + (cross_contam_risk * 0.15)), 1)
    ch3_arsenic = round(clamp(base_arsenic * 0.45), 1)
    ch3_salinity = round(clamp(base_salinity * 0.75 + (depletion_pressure * 0.12)), 1)
    ch3_potability = round(
        clamp(100.0 - (ch3_ecoli * 0.20 + ch3_arsenic * 0.40 + ch3_salinity * 0.40)),
        1,
    )

    channels = [
        {
            "layerId": "shallow_unconfined",
            "label": "Shallow Unconfined Channel",
            "depthMinFt": 0.0,
            "depthMaxFt": shallow_max,
            "aquitardBelowFt": aquitard_upper_ft,
            "ecoliRisk": ch1_ecoli,
            "arsenicRisk": ch1_arsenic,
            "salinityRisk": ch1_salinity,
            "potabilityScore": ch1_potability,
            "status": classify_potability(ch1_potability),
            "recommendedTreatment": recommend_treatment(
                ch1_ecoli, ch1_arsenic, ch1_salinity, ch1_potability
            ),
        },
        {
            "layerId": "intermediate_semiconfined",
            "label": "Intermediate Semi-Confined Channel",
            "depthMinFt": inter_min,
            "depthMaxFt": inter_max,
            "aquitardBelowFt": aquitard_lower_ft,
            "ecoliRisk": ch2_ecoli,
            "arsenicRisk": ch2_arsenic,
            "salinityRisk": ch2_salinity,
            "potabilityScore": ch2_potability,
            "status": classify_potability(ch2_potability),
            "recommendedTreatment": recommend_treatment(
                ch2_ecoli, ch2_arsenic, ch2_salinity, ch2_potability
            ),
        },
        {
            "layerId": "deep_confined",
            "label": "Deep Confined Channel",
            "depthMinFt": deep_min,
            "depthMaxFt": deep_max,
            "aquitardBelowFt": 0.0,
            "ecoliRisk": ch3_ecoli,
            "arsenicRisk": ch3_arsenic,
            "salinityRisk": ch3_salinity,
            "potabilityScore": ch3_potability,
            "status": classify_potability(ch3_potability),
            "recommendedTreatment": recommend_treatment(
                ch3_ecoli, ch3_arsenic, ch3_salinity, ch3_potability
            ),
        },
    ]

    best_channel = max(channels, key=lambda c: c["potabilityScore"])

    return {
        "district": district,
        "province": province,
        "observedMedianDepthFt": round(med_depth, 1),
        "observedP75DepthFt": round(p75_depth, 1),
        "rechargeIndex": round(recharge_index, 1),
        "depletionPressure": round(depletion_pressure, 1),
        "crossContaminationRisk": cross_contam_risk,
        "recommendedChannelId": best_channel["layerId"],
        "recommendedDepthRangeFt": f"{best_channel['depthMinFt']}-{best_channel['depthMaxFt']}",
        "channels": channels,
    }


def main() -> None:
    master_rows = read_rows("district_master_2026_refined.csv")
    city_rows = read_rows("pcrwr_city_drinking_water_refined.csv")

    city_flags_by_district: dict[str, dict[str, int]] = defaultdict(
        lambda: {"has_bacterial": 0, "has_arsenic": 0, "has_tds": 0}
    )
    for c in city_rows:
        d = c["district"]
        for k in ("has_bacterial", "has_arsenic", "has_tds"):
            if c.get(k) == "1":
                city_flags_by_district[d][k] = 1

    profiles: dict[str, dict[str, object]] = {}
    csv_rows: list[dict[str, object]] = []

    for r in master_rows:
        prof = build_district_channels(r, city_flags_by_district[r["district"]])
        profiles[r["district"]] = prof
        for ch in prof["channels"]:  # type: ignore[attr-defined]
            csv_rows.append(
                {
                    "district": prof["district"],
                    "province": prof["province"],
                    "layer_id": ch["layerId"],
                    "depth_min_ft": ch["depthMinFt"],
                    "depth_max_ft": ch["depthMaxFt"],
                    "aquitard_below_ft": ch["aquitardBelowFt"],
                    "ecoli_risk": ch["ecoliRisk"],
                    "arsenic_risk": ch["arsenicRisk"],
                    "salinity_risk": ch["salinityRisk"],
                    "potability_score": ch["potabilityScore"],
                    "status": ch["status"],
                    "recommended_treatment": ch["recommendedTreatment"],
                    "recharge_index": prof["rechargeIndex"],
                    "depletion_pressure": prof["depletionPressure"],
                    "cross_contamination_risk": prof["crossContaminationRisk"],
                }
            )

    with OUT_CSV.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(csv_rows[0].keys()))
        writer.writeheader()
        writer.writerows(csv_rows)

    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    with OUT_JSON.open("w", encoding="utf-8") as f:
        json.dump(profiles, f, separators=(",", ":"), ensure_ascii=False)

    print(f"Generated {len(profiles)} district aquifer profiles ({len(csv_rows)} channel rows).")


if __name__ == "__main__":
    main()
