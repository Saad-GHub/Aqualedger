"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Droplets,
  Layers,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import aquiferData from "@/data/aquifer-channels.json";
import {
  predictChannelRecommendation,
  type DistrictAquiferProfile,
  type LiveWaterMeasurements,
} from "@/lib/aquifer-channels";

const ALL_DISTRICTS = Object.keys(
  aquiferData as Record<string, DistrictAquiferProfile>
).sort((a, b) => a.localeCompare(b));

function statusStyles(potability: number) {
  if (potability >= 70) {
    return {
      badge: "bg-emerald-100 text-emerald-800 border-emerald-200",
      bar: "bg-emerald-500",
      card: "border-emerald-200 bg-emerald-50/40",
    };
  }
  if (potability >= 45) {
    return {
      badge: "bg-amber-100 text-amber-800 border-amber-200",
      bar: "bg-amber-500",
      card: "border-amber-200 bg-amber-50/40",
    };
  }
  return {
    badge: "bg-rose-100 text-rose-800 border-rose-200",
    bar: "bg-rose-500",
    card: "border-rose-200 bg-rose-50/40",
  };
}

export function SubsurfaceChannelProfile({
  initialDistrict = "Lahore",
  compact = false,
}: {
  initialDistrict?: string;
  compact?: boolean;
}) {
  const [district, setDistrict] = useState<string>(
    ALL_DISTRICTS.includes(initialDistrict) ? initialDistrict : ALL_DISTRICTS[0]
  );
  const [depthInput, setDepthInput] = useState<string>("");
  const [tdsInput, setTdsInput] = useState<string>("");
  const [arsenicInput, setArsenicInput] = useState<string>("");
  const [ecoliState, setEcoliState] = useState<"auto" | "detected" | "absent">("auto");

  const prediction = useMemo(() => {
    const parsedDepth = Number.parseFloat(depthInput);
    const parsedTds = Number.parseFloat(tdsInput);
    const parsedArsenic = Number.parseFloat(arsenicInput);

    const measurements: LiveWaterMeasurements = {
      tds: Number.isFinite(parsedTds) ? parsedTds : null,
      arsenic: Number.isFinite(parsedArsenic) ? parsedArsenic : null,
      ecoliDetected:
        ecoliState === "detected" ? true : ecoliState === "absent" ? false : null,
    };

    return predictChannelRecommendation(district, {
      depthFt: Number.isFinite(parsedDepth) ? parsedDepth : null,
      measurements,
    });
  }, [district, depthInput, tdsInput, arsenicInput, ecoliState]);

  if (!prediction) return null;

  const { profile } = prediction;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-800">
            <Layers size={13} />
            Multi-Layer Aquifer & Water Channel Intelligence
          </div>
          <h2 className="mt-2 text-lg font-bold text-slate-900">
            Subsurface Water Channel Profile — {profile.district}
          </h2>
          <p className="text-xs text-slate-500">
            Dynamic depth bands & potability derived from {profile.district}&apos;s
            observed water table (Median {profile.observedMedianDepthFt} ft · P75{" "}
            {profile.observedP75DepthFt} ft), PCRWR, MICS, GRACE & CHIRPS data.
          </p>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            District
          </label>
          <select
            value={district}
            onChange={(e) => setDistrict(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-800 focus:border-teal-600 focus:outline-none"
          >
            {ALL_DISTRICTS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* On-Spot Borewell Depth & Live Parameter Inputs */}
      <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className="block text-[11px] font-semibold text-slate-600">
            Test Borewell Depth (ft)
          </label>
          <input
            type="number"
            min={0}
            placeholder="e.g. 160"
            value={depthInput}
            onChange={(e) => setDepthInput(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-800 focus:border-teal-600 focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-600">
            Live TDS (mg/L)
          </label>
          <input
            type="number"
            min={0}
            placeholder="Optional (e.g. 650)"
            value={tdsInput}
            onChange={(e) => setTdsInput(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-800 focus:border-teal-600 focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-600">
            Live Arsenic (µg/L)
          </label>
          <input
            type="number"
            min={0}
            placeholder="Optional (e.g. 15)"
            value={arsenicInput}
            onChange={(e) => setArsenicInput(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-800 focus:border-teal-600 focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-600">
            E. coli Test
          </label>
          <select
            value={ecoliState}
            onChange={(e) =>
              setEcoliState(e.target.value as "auto" | "detected" | "absent")
            }
            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-800 focus:border-teal-600 focus:outline-none"
          >
            <option value="auto">District Baseline</option>
            <option value="absent">Not Detected (Safe)</option>
            <option value="detected">Detected (Unsafe)</option>
          </select>
        </div>
      </div>

      {/* Recommended Drilling Depth & On-Spot Verdict */}
      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-3.5 md:col-span-2">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-teal-800">
            <Sparkles size={14} />
            On-Spot Drilling & Potability Recommendation
          </div>
          <p className="mt-1.5 text-sm font-semibold text-slate-900">
            {prediction.drillingAdvice}
          </p>
          <div className="mt-2 flex flex-wrap gap-2 text-xs">
            <span className="rounded-md bg-white px-2 py-1 font-medium text-slate-700 shadow-xs">
              Use: <strong>{prediction.useSuitability}</strong>
            </span>
            <span className="rounded-md bg-white px-2 py-1 font-medium text-slate-700 shadow-xs">
              Treatment: <strong>{prediction.adjustedTreatment}</strong>
            </span>
            {prediction.targetDepthFt !== null && (
              <span className="rounded-md bg-teal-700 px-2 py-1 font-semibold text-white">
                Adjusted Score: {prediction.adjustedPotabilityScore}/100 (
                {prediction.adjustedStatus})
              </span>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
          <div className="font-bold uppercase tracking-wide text-slate-600">
            Aquifer Dynamics
          </div>
          <div className="mt-2 space-y-1.5 text-slate-700">
            <div className="flex justify-between">
              <span>Recharge Index</span>
              <span className="font-semibold">{profile.rechargeIndex}/100</span>
            </div>
            <div className="flex justify-between">
              <span>Depletion Pressure</span>
              <span className="font-semibold">{profile.depletionPressure}/100</span>
            </div>
            <div className="flex justify-between">
              <span>Cross-Contam. Risk</span>
              <span className="font-semibold">
                {profile.crossContaminationRisk}/100
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Alerts */}
      {(prediction.depletionAlert || prediction.crossContaminationAlert) && (
        <div className="mt-3 space-y-2">
          {prediction.depletionAlert && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <AlertTriangle size={15} className="mt-0.5 shrink-0" />
              <span>{prediction.depletionAlert}</span>
            </div>
          )}
          {prediction.crossContaminationAlert && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900">
              <ShieldAlert size={15} className="mt-0.5 shrink-0" />
              <span>{prediction.crossContaminationAlert}</span>
            </div>
          )}
        </div>
      )}

      {/* Vertical Subsurface Cross-Section */}
      <div className="mt-5 space-y-2.5">
        <div className="text-xs font-bold uppercase tracking-wide text-slate-500">
          Vertical Subsurface Cross-Section (Surface → Deep Confined)
        </div>
        {profile.channels.map((ch) => {
          const st = statusStyles(ch.potabilityScore);
          const isRecommended = ch.layerId === profile.recommendedChannelId;
          const isMatched =
            prediction.targetDepthFt !== null &&
            prediction.matchedChannel?.layerId === ch.layerId;

          return (
            <div key={ch.layerId} className="space-y-2">
              <div
                className={`rounded-xl border p-3.5 transition ${st.card} ${
                  isMatched ? "ring-2 ring-teal-600" : ""
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Droplets size={16} className="text-teal-700" />
                    <span className="text-sm font-bold text-slate-900">
                      {ch.label}
                    </span>
                    <span className="rounded-md bg-white/80 px-2 py-0.5 text-xs font-semibold text-slate-700">
                      {ch.depthMinFt} – {ch.depthMaxFt} ft
                    </span>
                    {isRecommended && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-teal-700 px-2 py-0.5 text-[11px] font-semibold text-white">
                        <CheckCircle2 size={11} /> Recommended Zone
                      </span>
                    )}
                    {isMatched && (
                      <span className="rounded-full bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-white">
                        Your Depth ({prediction.targetDepthFt} ft)
                      </span>
                    )}
                  </div>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${st.badge}`}
                  >
                    {ch.potabilityScore}/100 · {ch.status}
                  </span>
                </div>

                {!compact && (
                  <div className="mt-3 grid grid-cols-1 gap-2 text-xs sm:grid-cols-4">
                    <div>
                      <div className="flex justify-between text-slate-600">
                        <span>E. coli Risk</span>
                        <span className="font-semibold">{ch.ecoliRisk}%</span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white">
                        <div
                          className="h-full bg-rose-500"
                          style={{ width: `${ch.ecoliRisk}%` }}
                        />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-slate-600">
                        <span>Arsenic Risk</span>
                        <span className="font-semibold">{ch.arsenicRisk}%</span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white">
                        <div
                          className="h-full bg-amber-500"
                          style={{ width: `${ch.arsenicRisk}%` }}
                        />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-slate-600">
                        <span>Salinity / TDS Risk</span>
                        <span className="font-semibold">{ch.salinityRisk}%</span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white">
                        <div
                          className="h-full bg-sky-500"
                          style={{ width: `${ch.salinityRisk}%` }}
                        />
                      </div>
                    </div>
                    <div className="flex items-center justify-end text-right text-slate-700">
                      <span>
                        Treatment: <strong>{ch.recommendedTreatment}</strong>
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {ch.aquitardBelowFt > 0 && (
                <div className="flex items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-100/80 py-1 text-[11px] font-medium text-slate-600">
                  ▬ Confining Clay / Rock Aquitard Barrier (~{ch.aquitardBelowFt} ft thick) ▬
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
