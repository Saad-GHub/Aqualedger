import { NextResponse } from "next/server";
import {
  predictChannelRecommendation,
  type LiveWaterMeasurements,
} from "@/lib/aquifer-channels";

function toNum(v: string | null): number | null {
  if (!v) return null;
  const n = Number.parseFloat(v);
  return Number.isFinite(n) ? n : null;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const area = searchParams.get("district") ?? searchParams.get("area");
  if (!area) {
    return NextResponse.json(
      { error: "Missing required query parameter: district or area" },
      { status: 400 }
    );
  }

  const depthFt = toNum(searchParams.get("depthFt"));
  const ecoliParam = searchParams.get("ecoli");
  const measurements: LiveWaterMeasurements = {
    tds: toNum(searchParams.get("tds")),
    arsenic: toNum(searchParams.get("arsenic")),
    nitrate: toNum(searchParams.get("nitrate")),
    fluoride: toNum(searchParams.get("fluoride")),
    ph: toNum(searchParams.get("ph")),
    turbidity: toNum(searchParams.get("turbidity")),
    hardness: toNum(searchParams.get("hardness")),
    chloride: toNum(searchParams.get("chloride")),
    ecoliDetected:
      ecoliParam === "true" || ecoliParam === "1"
        ? true
        : ecoliParam === "false" || ecoliParam === "0"
          ? false
          : null,
  };

  const result = predictChannelRecommendation(area, { depthFt, measurements });
  if (!result) {
    return NextResponse.json(
      { error: `No aquifer channel profile found for "${area}"` },
      { status: 404 }
    );
  }

  return NextResponse.json(result);
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      area?: string;
      district?: string;
      depthFt?: number | null;
      measurements?: LiveWaterMeasurements;
    };
    const area = body.area ?? body.district;
    if (!area) {
      return NextResponse.json(
        { error: "Missing required field: area or district" },
        { status: 400 }
      );
    }

    const result = predictChannelRecommendation(area, {
      depthFt: body.depthFt ?? null,
      measurements: body.measurements,
    });
    if (!result) {
      return NextResponse.json(
        { error: `No aquifer channel profile found for "${area}"` },
        { status: 404 }
      );
    }

    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }
}
