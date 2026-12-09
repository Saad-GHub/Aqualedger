import aquiferData from "@/data/aquifer-channels.json";
import { findDistrictIntelligence, type DistrictIntelligence } from "@/lib/district-intelligence";

export type AquiferLayerId =
  | "shallow_unconfined"
  | "intermediate_semiconfined"
  | "deep_confined";

export type AquiferChannel = {
  layerId: AquiferLayerId;
  label: string;
  depthMinFt: number;
  depthMaxFt: number;
  aquitardBelowFt: number;
  ecoliRisk: number;
  arsenicRisk: number;
  salinityRisk: number;
  potabilityScore: number;
  status: string;
  recommendedTreatment: string;
};

export type DistrictAquiferProfile = {
  district: string;
  province: string;
  observedMedianDepthFt: number;
  observedP75DepthFt: number;
  rechargeIndex: number;
  depletionPressure: number;
  crossContaminationRisk: number;
  recommendedChannelId: AquiferLayerId;
  recommendedDepthRangeFt: string;
  channels: AquiferChannel[];
};

export type LiveWaterMeasurements = {
  tds?: number | null;
  arsenic?: number | null;
  ecoliDetected?: boolean | null;
  nitrate?: number | null;
  fluoride?: number | null;
  ph?: number | null;
  turbidity?: number | null;
  hardness?: number | null;
  chloride?: number | null;
};

export type ChannelPredictionResult = {
  profile: DistrictAquiferProfile;
  districtIntel: DistrictIntelligence | null;
  targetDepthFt: number | null;
  matchedChannel: AquiferChannel | null;
  inConfiningBarrier: boolean;
  adjustedPotabilityScore: number;
  adjustedStatus: string;
  adjustedTreatment: string;
  useSuitability: "Drinking (Potable)" | "Drinking After Treatment" | "Domestic / Agriculture Only";
  drillingAdvice: string;
  depletionAlert: string | null;
  crossContaminationAlert: string | null;
};

const PROFILES = aquiferData as Record<string, DistrictAquiferProfile>;

function clamp(v: number, lo = 0, hi = 100): number {
  return Math.max(lo, Math.min(hi, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

export function classifyPotability(score: number): string {
  if (score >= 70) return "Drinkable";
  if (score >= 45) return "Moderate (Treatment Required)";
  return "Unsafe (Non-Potable)";
}

export function classifyUseSuitability(
  score: number
): ChannelPredictionResult["useSuitability"] {
  if (score >= 70) return "Drinking (Potable)";
  if (score >= 45) return "Drinking After Treatment";
  return "Domestic / Agriculture Only";
}

/** Match an area/address/district string to its dynamic aquifer channel profile. */
export function findAquiferProfile(
  areaOrAddress?: string | null
): DistrictAquiferProfile | null {
  if (!areaOrAddress) return null;
  const intel = findDistrictIntelligence(areaOrAddress);
  if (intel && PROFILES[intel.district]) {
    return PROFILES[intel.district];
  }
  const lower = areaOrAddress.trim().toLowerCase();
  const key = Object.keys(PROFILES).find((k) => k.toLowerCase() === lower);
  return key ? PROFILES[key] : null;
}

/** Identify which underground channel (or confining barrier) a given depth falls into. */
export function matchChannelByDepth(
  profile: DistrictAquiferProfile,
  depthFt: number
): { channel: AquiferChannel | null; inConfiningBarrier: boolean } {
  for (const ch of profile.channels) {
    if (depthFt >= ch.depthMinFt && depthFt <= ch.depthMaxFt) {
      return { channel: ch, inConfiningBarrier: false };
    }
  }
  // If between two channels, it lies in the confining clay/rock aquitard
  const [shallow, inter, deep] = profile.channels;
  if (shallow && inter && depthFt > shallow.depthMaxFt && depthFt < inter.depthMinFt) {
    return { channel: inter, inConfiningBarrier: true };
  }
  if (inter && deep && depthFt > inter.depthMaxFt && depthFt < deep.depthMinFt) {
    return { channel: deep, inConfiningBarrier: true };
  }
  if (deep && depthFt > deep.depthMaxFt) {
    return { channel: deep, inConfiningBarrier: false };
  }
  return { channel: shallow ?? null, inConfiningBarrier: false };
}

/**
 * On-spot prediction engine: combines historical/current district aquifer data
 * with optional live borewell depth & water-quality measurements.
 */
export function predictChannelRecommendation(
  areaOrAddress: string,
  options?: {
    depthFt?: number | null;
    measurements?: LiveWaterMeasurements;
  }
): ChannelPredictionResult | null {
  const profile = findAquiferProfile(areaOrAddress);
  if (!profile) return null;

  const districtIntel = findDistrictIntelligence(profile.district);
  const depthFt =
    options?.depthFt !== undefined && options?.depthFt !== null && Number.isFinite(options.depthFt)
      ? Math.max(0, options.depthFt)
      : null;

  const { channel: depthMatched, inConfiningBarrier } =
    depthFt !== null
      ? matchChannelByDepth(profile, depthFt)
      : {
          channel:
            profile.channels.find((c) => c.layerId === profile.recommendedChannelId) ??
            profile.channels[0],
          inConfiningBarrier: false,
        };

  const baseChannel = depthMatched ?? profile.channels[0];
  let ecoliRisk = baseChannel.ecoliRisk;
  let arsenicRisk = baseChannel.arsenicRisk;
  let salinityRisk = baseChannel.salinityRisk;
  let extraPenalty = 0;

  const m = options?.measurements;
  const treatments: string[] = [];

  if (m) {
    if (m.ecoliDetected === true) {
      ecoliRisk = Math.max(ecoliRisk, 85);
    } else if (m.ecoliDetected === false) {
      ecoliRisk = Math.min(ecoliRisk, 10);
    }

    if (typeof m.arsenic === "number" && Number.isFinite(m.arsenic)) {
      // WHO 10 ug/L, Pakistan 50 ug/L
      arsenicRisk = clamp((m.arsenic / 50) * 80);
    }

    if (typeof m.tds === "number" && Number.isFinite(m.tds)) {
      // Pakistan < 1000 mg/L
      salinityRisk = clamp((m.tds / 1500) * 85);
    }

    if (typeof m.nitrate === "number" && Number.isFinite(m.nitrate) && m.nitrate > 50) {
      extraPenalty += clamp((m.nitrate - 50) * 0.6, 0, 25);
      treatments.push("Nitrate / RO Filtration");
    }
    if (typeof m.fluoride === "number" && Number.isFinite(m.fluoride) && m.fluoride > 1.5) {
      extraPenalty += clamp((m.fluoride - 1.5) * 15, 0, 25);
      treatments.push("Defluoridation");
    }
    if (typeof m.ph === "number" && Number.isFinite(m.ph) && (m.ph < 6.5 || m.ph > 8.5)) {
      extraPenalty += 10;
      treatments.push("pH Balancing");
    }
    if (typeof m.turbidity === "number" && Number.isFinite(m.turbidity) && m.turbidity >= 5) {
      extraPenalty += 8;
      treatments.push("Sediment Filtration");
    }
    if (typeof m.chloride === "number" && Number.isFinite(m.chloride) && m.chloride >= 250) {
      salinityRisk = Math.max(salinityRisk, clamp((m.chloride / 500) * 75));
    }
  }

  const adjustedPotabilityScore = round1(
    clamp(
      100 -
        (ecoliRisk * 0.35 + arsenicRisk * 0.45 + salinityRisk * 0.35 + extraPenalty)
    )
  );
  const adjustedStatus = classifyPotability(adjustedPotabilityScore);

  if (arsenicRisk >= 20) treatments.unshift("Arsenic Removal");
  if (salinityRisk >= 35) treatments.unshift("RO Desalination");
  if (ecoliRisk >= 30) treatments.unshift("UV / Chlorination");

  const adjustedTreatment =
    treatments.length > 0
      ? Array.from(new Set(treatments)).join(" + ")
      : adjustedPotabilityScore >= 75
        ? "Minimal / Basic Filtration"
        : baseChannel.recommendedTreatment;

  const bestChannel =
    profile.channels.find((c) => c.layerId === profile.recommendedChannelId) ??
    profile.channels[profile.channels.length - 1];

  const drillingAdvice =
    depthFt !== null && inConfiningBarrier
      ? `Depth ${depthFt} ft sits inside a confining clay/rock barrier. Drill past ${bestChannel.depthMinFt} ft to reach the ${bestChannel.label} (${profile.recommendedDepthRangeFt} ft).`
      : `Optimal drinking-water zone for ${profile.district} is the ${bestChannel.label} at ${profile.recommendedDepthRangeFt} ft (Potability ${bestChannel.potabilityScore}/100).`;

  const depletionAlert =
    profile.depletionPressure >= 50
      ? `High extraction pressure (${profile.depletionPressure}/100) in ${profile.district}: deep aquifer drawdown may accelerate.`
      : null;

  const crossContaminationAlert =
    profile.crossContaminationRisk >= 45
      ? `Elevated cross-contamination risk (${profile.crossContaminationRisk}/100): shallow pollutants may migrate downward if over-pumped.`
      : null;

  return {
    profile,
    districtIntel,
    targetDepthFt: depthFt,
    matchedChannel: baseChannel,
    inConfiningBarrier,
    adjustedPotabilityScore,
    adjustedStatus,
    adjustedTreatment,
    useSuitability: classifyUseSuitability(adjustedPotabilityScore),
    drillingAdvice,
    depletionAlert,
    crossContaminationAlert,
  };
}
