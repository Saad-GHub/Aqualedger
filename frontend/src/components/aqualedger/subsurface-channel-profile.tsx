"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Droplets,
  Layers,
  Save,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import aquiferData from "@/data/aquifer-channels.json";
import {
  findAquiferProfile,
  predictChannelRecommendation,
  type DistrictAquiferProfile,
  type LiveWaterMeasurements,
} from "@/lib/aquifer-channels";
import { getSupabaseBrowserClient } from "@/lib/community-water-reports";
import { tr, useLanguage } from "@/components/aqualedger/language-toggle";

const ALL_DISTRICTS = Object.keys(
  aquiferData as Record<string, DistrictAquiferProfile>
).sort((a, b) => a.localeCompare(b));

const STRATA_OPTIONS = ["Sand", "Gravel", "Clay", "Silt", "Bedrock", "Mixed"] as const;

function statusStyles(potability: number) {
  if (potability >= 70) {
    return {
      badge: "bg-emerald-100 text-emerald-800 border-emerald-200",
      card: "border-emerald-200 bg-emerald-50/40",
    };
  }
  if (potability >= 45) {
    return {
      badge: "bg-amber-100 text-amber-800 border-amber-200",
      card: "border-amber-200 bg-amber-50/40",
    };
  }
  return {
    badge: "bg-rose-100 text-rose-800 border-rose-200",
    card: "border-rose-200 bg-rose-50/40",
  };
}

export function SubsurfaceChannelProfile({
  initialDistrict = "Lahore",
  externalArea,
  compact = false,
}: {
  initialDistrict?: string;
  externalArea?: string;
  compact?: boolean;
}) {
  const lang = useLanguage();
  const [district, setDistrict] = useState<string>(
    ALL_DISTRICTS.includes(initialDistrict) ? initialDistrict : ALL_DISTRICTS[0]
  );
  const [depthInput, setDepthInput] = useState<string>("");
  const [tdsInput, setTdsInput] = useState<string>("");
  const [arsenicInput, setArsenicInput] = useState<string>("");
  const [ecoliState, setEcoliState] = useState<"auto" | "detected" | "absent">("auto");
  const [strataType, setStrataType] = useState<(typeof STRATA_OPTIONS)[number]>("Sand");
  const [savingLog, setSavingLog] = useState(false);
  const [logStatus, setLogStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => {
    if (!externalArea) return;
    const matched = findAquiferProfile(externalArea);
    if (matched && ALL_DISTRICTS.includes(matched.district)) {
      setDistrict(matched.district);
    }
  }, [externalArea]);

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

  async function saveBorewellLog() {
    const parsedDepth = Number.parseFloat(depthInput);
    if (!Number.isFinite(parsedDepth) || parsedDepth <= 0) {
      setLogStatus({
        ok: false,
        msg: tr(
          lang,
          "Enter a valid Test Borewell Depth (ft) first to save a lithology log.",
          "بورویل لاگ محفوظ کرنے کے لیے پہلے درست گہرائی (فٹ) درج کریں۔"
        ),
      });
      return;
    }

    setSavingLog(true);
    setLogStatus(null);
    try {
      const supabase = getSupabaseBrowserClient();
      const parsedTds = Number.parseFloat(tdsInput);
      const observedQuality =
        ecoliState === "detected"
          ? "Odor / Contaminated"
          : Number.isFinite(parsedTds) && parsedTds >= 1500
            ? "Saline / Unfit"
            : Number.isFinite(parsedTds) && parsedTds >= 900
              ? "Slightly Brackish"
              : "Sweet / Drinkable";

      const { error } = await supabase.from("borewell_lithology_logs").insert({
        district,
        drilled_depth_ft: parsedDepth,
        water_strike_depth_ft: parsedDepth,
        strata_type: strataType,
        tds_mg_l: Number.isFinite(parsedTds) ? parsedTds : null,
        observed_quality: observedQuality,
        notes: prediction
          ? `Matched channel: ${prediction.matchedChannel?.label ?? "—"} (${prediction.adjustedPotabilityScore}/100)`
          : null,
      });

      if (error) throw error;
      setLogStatus({
        ok: true,
        msg: tr(
          lang,
          `Saved ${district} borewell log (${parsedDepth} ft, ${strataType}) to Supabase.`,
          `${district} کا بورویل لاگ (${parsedDepth} فٹ، ${strataType}) محفوظ ہو گیا۔`
        ),
      });
    } catch (err) {
      setLogStatus({
        ok: false,
        msg:
          err instanceof Error
            ? err.message
            : tr(
                lang,
                "Could not save log. Ensure supabase/aquifer-channels.sql has been run.",
                "لاگ محفوظ نہ ہو سکا۔ یقینی بنائیں کہ supabase/aquifer-channels.sql رن ہو چکی ہے۔"
              ),
      });
    } finally {
      setSavingLog(false);
    }
  }

  if (!prediction) return null;

  const { profile } = prediction;

  return (
    <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-white/15 dark:bg-[#0c1b1f]">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-white/10">
        <div className="min-w-0 flex-1">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-800 dark:bg-teal-500/15 dark:text-teal-300">
            <Layers size={13} />
            {tr(
              lang,
              "Multi-Layer Aquifer & Water Channel Intelligence",
              "کثیر الجہتی زیرِ زمین پانی کے چینلز کی ذہانت"
            )}
          </div>
          <h2 className="mt-2 text-lg font-bold text-slate-900 dark:text-white">
            {tr(lang, "Subsurface Water Channel Profile", "زیرِ زمین پانی کے چینلز کا پروفائل")} — {profile.district}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {tr(
              lang,
              `Dynamic depth bands & potability derived from ${profile.district}'s observed water table (Median ${profile.observedMedianDepthFt} ft · P75 ${profile.observedP75DepthFt} ft), PCRWR, MICS, GRACE & CHIRPS data.`,
              `${profile.district} کے مشاہدہ شدہ آبی سطح (اوسط ${profile.observedMedianDepthFt} فٹ · P75 ${profile.observedP75DepthFt} فٹ)، PCRWR، MICS، GRACE اور CHIRPS ڈیٹا پر مبنی۔`
            )}
          </p>
        </div>

        <div className="flex w-full flex-col gap-1 sm:w-auto">
          <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {tr(lang, "District", "ضلع")}
          </label>
          <select
            value={district}
            onChange={(e) => setDistrict(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-800 focus:border-teal-600 focus:outline-none sm:w-auto dark:border-white/15 dark:bg-white/5 dark:text-white"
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
      <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-3.5 sm:grid-cols-2 lg:grid-cols-5">
        <div>
          <label className="block text-[11px] font-semibold text-slate-600">
            {tr(lang, "Test Borewell Depth (ft)", "بورویل گہرائی (فٹ)")}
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
            {tr(lang, "Live TDS (mg/L)", "لائیو TDS (mg/L)")}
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
            {tr(lang, "Live Arsenic (µg/L)", "لائیو آرسینک (µg/L)")}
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
            {tr(lang, "E. coli Test", "ای کولائی ٹیسٹ")}
          </label>
          <select
            value={ecoliState}
            onChange={(e) =>
              setEcoliState(e.target.value as "auto" | "detected" | "absent")
            }
            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-800 focus:border-teal-600 focus:outline-none"
          >
            <option value="auto">{tr(lang, "District Baseline", "ضلع کا بنیادی ڈیٹا")}</option>
            <option value="absent">{tr(lang, "Not Detected (Safe)", "موجود نہیں (محفوظ)")}</option>
            <option value="detected">{tr(lang, "Detected (Unsafe)", "موجود ہے (غیر محفوظ)")}</option>
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-600">
            {tr(lang, "Soil / Strata Type", "مٹی / تہہ کی قسم")}
          </label>
          <div className="mt-1 flex gap-1.5">
            <select
              value={strataType}
              onChange={(e) =>
                setStrataType(e.target.value as (typeof STRATA_OPTIONS)[number])
              }
              className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-800 focus:border-teal-600 focus:outline-none"
            >
              {STRATA_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void saveBorewellLog()}
              disabled={savingLog}
              title={tr(lang, "Save Borewell Lithology Log", "بورویل لاگ محفوظ کریں")}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              <Save size={13} />
              {savingLog ? "..." : tr(lang, "Log", "محفوظ")}
            </button>
          </div>
        </div>
      </div>

      {logStatus && (
        <p
          className={`mt-2 rounded-lg px-3 py-2 text-xs font-medium ${
            logStatus.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800"
          }`}
        >
          {logStatus.msg}
        </p>
      )}

      {/* Recommended Drilling Depth & On-Spot Verdict */}
      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-3.5 md:col-span-2">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-teal-800">
            <Sparkles size={14} />
            {tr(lang, "On-Spot Drilling & Potability Recommendation", "فوری بورنگ اور پینے کے پانی کی سفارش")}
          </div>
          <p className="mt-1.5 text-sm font-semibold text-slate-900">
            {prediction.drillingAdvice}
          </p>
          <div className="mt-2 flex flex-wrap gap-2 text-xs">
            <span className="rounded-md bg-white px-2 py-1 font-medium text-slate-700 shadow-xs">
              {tr(lang, "Use:", "استعمال:")} <strong>{prediction.useSuitability}</strong>
            </span>
            <span className="rounded-md bg-white px-2 py-1 font-medium text-slate-700 shadow-xs">
              {tr(lang, "Treatment:", "علاج / فلٹر:")} <strong>{prediction.adjustedTreatment}</strong>
            </span>
            {prediction.targetDepthFt !== null && (
              <span className="rounded-md bg-teal-700 px-2 py-1 font-semibold text-white">
                {tr(lang, "Adjusted Score:", "اپڈیٹڈ اسکور:")} {prediction.adjustedPotabilityScore}/100 ({prediction.adjustedStatus})
              </span>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
          <div className="font-bold uppercase tracking-wide text-slate-600">
            {tr(lang, "Aquifer Dynamics", "زیرِ زمین حرکیات")}
          </div>
          <div className="mt-2 space-y-1.5 text-slate-700">
            <div className="flex justify-between">
              <span>{tr(lang, "Recharge Index", "ریچارج انڈیکس")}</span>
              <span className="font-semibold">{profile.rechargeIndex}/100</span>
            </div>
            <div className="flex justify-between">
              <span>{tr(lang, "Depletion Pressure", "کمی کا دباؤ")}</span>
              <span className="font-semibold">{profile.depletionPressure}/100</span>
            </div>
            <div className="flex justify-between">
              <span>{tr(lang, "Cross-Contam. Risk", "آلودگی کے اختلاط کا خطرہ")}</span>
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
          {tr(lang, "Vertical Subsurface Cross-Section (Surface → Deep Confined)", "عمودی زیرِ زمین تہیں (سطح سے گہرے چینل تک)")}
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
                        <CheckCircle2 size={11} /> {tr(lang, "Recommended Zone", "تجویز کردہ زون")}
                      </span>
                    )}
                    {isMatched && (
                      <span className="rounded-full bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-white">
                        {tr(lang, "Your Depth", "آپ کی گہرائی")} ({prediction.targetDepthFt} ft)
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
                        <span>{tr(lang, "E. coli Risk", "ای کولائی خطرہ")}</span>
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
                        <span>{tr(lang, "Arsenic Risk", "آرسینک خطرہ")}</span>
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
                        <span>{tr(lang, "Salinity / TDS Risk", "نمکیات / TDS خطرہ")}</span>
                        <span className="font-semibold">{ch.salinityRisk}%</span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white">
                        <div
                          className="h-full bg-sky-500"
                          style={{ width: `${ch.salinityRisk}%` }}
                        />
                      </div>
                    </div>
                    <div className="flex items-center text-slate-700 sm:justify-end sm:text-right">
                      <span>
                        {tr(lang, "Treatment:", "علاج:")} <strong>{ch.recommendedTreatment}</strong>
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {ch.aquitardBelowFt > 0 && (
                <div className="flex items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-100/80 py-1 text-[11px] font-medium text-slate-600">
                  ▬ {tr(lang, "Confining Clay / Rock Aquitard Barrier", "چکنی مٹی / چٹان کی حفاظتی رکاوٹ")} (~{ch.aquitardBelowFt} ft) ▬
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
