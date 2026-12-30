import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Atom,
  Waves,
  Wind,
  Thermometer,
  Anchor,
  Compass,
  AlertTriangle,
  RotateCcw,
  Play,
  Activity,
  Gauge,
  Clock,
} from 'lucide-react';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000';

const PRESETS = [
  {
    id: 'a76a',
    label: 'A-76A (Drake Passage)',
    params: {
      area_km2: 3200,
      freeboard_m: 52,
      ice_density: 917,
      water_density: 1027,
      seabed_depth_m: 420,
      sst_c: 0.8,
      subsurface_temp_c: -0.4,
      wind_speed_kts: 24,
      wind_dir_deg: 65,
      current_speed_kts: 1.1,
      current_dir_deg: 50,
      lat: -59.4,
      lng: -54.2,
      days: 30,
    },
  },
  {
    id: 'a23a',
    label: 'A-23A (Weddell Megaberg)',
    params: {
      area_km2: 3880,
      freeboard_m: 44,
      ice_density: 917,
      water_density: 1027,
      seabed_depth_m: 290,
      sst_c: -0.2,
      subsurface_temp_c: -1.1,
      wind_speed_kts: 18,
      wind_dir_deg: 40,
      current_speed_kts: 0.8,
      current_dir_deg: 35,
      lat: -61.8,
      lng: -48.5,
      days: 45,
    },
  },
  {
    id: 'd28a',
    label: 'D-28A (Prydz Approach)',
    params: {
      area_km2: 1450,
      freeboard_m: 41,
      ice_density: 915,
      water_density: 1026,
      seabed_depth_m: 510,
      sst_c: -0.5,
      subsurface_temp_c: -1.3,
      wind_speed_kts: 16,
      wind_dir_deg: 290,
      current_speed_kts: 0.7,
      current_dir_deg: 275,
      lat: -65.9,
      lng: 72.6,
      days: 30,
    },
  },
];

// Client-side fallback mirror of backend/calculations.py when API is offline
function simulateLocally(p) {
  const safeWater = Math.max(p.water_density, p.ice_density + 1);
  const buoyancyFraction = 1 - p.ice_density / safeWater;
  const thickness_m = p.freeboard_m / buoyancyFraction;
  const keel_m = thickness_m - p.freeboard_m;
  const volume_km3 = p.area_km2 * (thickness_m / 1000);
  const mass_gt = volume_km3 * (p.ice_density / 1000);
  const slr_mm = (mass_gt / 361900000) * 1e6;
  const slr_microns = slr_mm * 1000;

  const clearance_m = p.seabed_depth_m - keel_m;
  const grounded = clearance_m <= 0;
  const charLengthM = Math.sqrt(Math.max(p.area_km2, 0.01)) * 1000;
  const aspect_ratio = charLengthM / Math.max(thickness_m, 1);
  const stability_state =
    aspect_ratio < 1.2
      ? 'Critical Rollover Risk'
      : aspect_ratio < 2.5
      ? 'Marginal Stability'
      : 'Hydrostatically Stable';

  const coriolis_f = 2 * 7.292115e-5 * Math.sin((p.lat * Math.PI) / 180);
  const ekman_angle_deg = p.lat < 0 ? -25 : p.lat > 0 ? 25 : 0;

  const KNOT_TO_MPS = 0.514444;
  const windMps = p.wind_speed_kts * KNOT_TO_MPS;
  const currentMps = p.current_speed_kts * KNOT_TO_MPS;

  const wRad = (((p.wind_dir_deg + ekman_angle_deg) % 360) * Math.PI) / 180;
  const cRad = ((p.current_dir_deg % 360) * Math.PI) / 180;
  const uw = 0.028 * windMps * Math.sin(wRad);
  const vw = 0.028 * windMps * Math.cos(wRad);
  const uc = currentMps * Math.sin(cRad);
  const vc = currentMps * Math.cos(cRad);

  const driftU = grounded ? 0 : uc + uw;
  const driftV = grounded ? 0 : vc + vw;
  const speed_mps = Math.hypot(driftU, driftV);
  const speed_kts = speed_mps / KNOT_TO_MPS;
  const bearing_deg = ((Math.atan2(driftU, driftV) * 180) / Math.PI + 360) % 360;

  const relWaterMps = Math.max(
    grounded ? currentMps : Math.hypot(driftU - uc, driftV - vc),
    grounded ? currentMps : 0.08
  );

  const wind_force_mn = (0.5 * 1.25 * 0.0013 * charLengthM * p.freeboard_m * windMps ** 2) / 1e6;
  const water_drag_mn =
    (0.5 * p.water_density * 0.0055 * charLengthM * keel_m * relWaterMps ** 2) / 1e6;

  const tf = -1.85;
  const basal_melt_m_day =
    0.048 * Math.max(0, p.subsurface_temp_c - tf) ** 1.15 * (0.35 + relWaterMps ** 0.75);
  const surface_melt_m_day = Math.max(0, p.sst_c) * 0.012;
  const wave_erosion_m_day =
    0.085 * Math.max(0, p.sst_c - tf) ** 1.1 * (1 + 0.055 * p.wind_speed_kts);
  const sidewall_loss_km2_day = (4 * charLengthM * wave_erosion_m_day) / 1e6;
  const total_thickness_melt_m_day = basal_melt_m_day + surface_melt_m_day;

  const steps = Math.min(Math.max(p.days, 7), 180);
  const sampleInterval = Math.max(1, Math.floor(steps / 12));
  const timeline = [];
  const trajectory = [];
  let currLat = p.lat;
  let currLng = p.lng;
  let currArea = p.area_km2;
  let currThickness = thickness_m;
  let totalDist = 0;

  for (let day = 0; day <= steps; day++) {
    const currFreeboard = Math.max(0, currThickness * buoyancyFraction);
    const currKeel = Math.max(0, currThickness - currFreeboard);
    const currVol = Math.max(0, currArea * (currThickness / 1000));
    const currMass = currVol * (p.ice_density / 1000);
    const massRetainedPct = Math.max(0, Math.min(100, (currMass / Math.max(mass_gt, 1e-6)) * 100));

    if (day == 0 || day == steps || day % sampleInterval === 0) {
      timeline.push({
        day,
        thickness_m: Number(currThickness.toFixed(2)),
        freeboard_m: Number(currFreeboard.toFixed(2)),
        keel_m: Number(currKeel.toFixed(2)),
        area_km2: Number(currArea.toFixed(2)),
        mass_gt: Number(currMass.toFixed(3)),
        mass_retained_pct: Number(massRetainedPct.toFixed(1)),
      });
      trajectory.push({
        day,
        lat: Number(currLat.toFixed(4)),
        lng: Number(currLng.toFixed(4)),
        distance_km: Number(totalDist.toFixed(1)),
      });
    }

    if (day === steps) break;
    currThickness = Math.max(0, currThickness - total_thickness_melt_m_day);
    const areaScale = Math.sqrt(Math.max(currArea, 0) / Math.max(p.area_km2, 0.01));
    currArea = Math.max(0, currArea - sidewall_loss_km2_day * areaScale);

    if (currKeel < p.seabed_depth_m && currMass > 0) {
      const dxKm = (driftU * 86400) / 1000;
      const dyKm = (driftV * 86400) / 1000;
      totalDist += Math.hypot(dxKm, dyKm);
      currLat = Math.max(-89.9, Math.min(89.9, currLat + dyKm / 111.32));
      const cosLat = Math.max(0.15, Math.cos((currLat * Math.PI) / 180));
      currLng = ((currLng + dxKm / (111.32 * cosLat) + 180) % 360) - 180;
    }
  }

  const tVert = total_thickness_melt_m_day > 1e-5 ? thickness_m / total_thickness_melt_m_day : 99999;
  const tHoriz = wave_erosion_m_day > 1e-5 ? charLengthM / (2 * wave_erosion_m_day) : 99999;
  const estDays = Math.min(tVert, tHoriz, 99999);

  const warnings = [];
  if (grounded) {
    warnings.push(
      `GROUNDING DETECTED: Keel draft (${keel_m.toFixed(1)} m) exceeds seabed depth (${p.seabed_depth_m.toFixed(0)} m). Drift halted until basal ablation frees hull.`
    );
  } else if (clearance_m < 40) {
    warnings.push(
      `Shallow keel clearance (${clearance_m.toFixed(1)} m above seabed). High seabed scouring risk.`
    );
  }
  if (aspect_ratio < 1.2) {
    warnings.push('Low width-to-thickness ratio indicates capsize/rollover instability hazard.');
  }
  if (total_thickness_melt_m_day >= 0.45) {
    warnings.push(`Elevated thermal ablation (${total_thickness_melt_m_day.toFixed(2)} m/day) accelerating fragmentation.`);
  }

  const finalMass = timeline[timeline.length - 1]?.mass_gt ?? mass_gt;

  return {
    hydrostatics: {
      thickness_m: Number(thickness_m.toFixed(1)),
      keel_m: Number(keel_m.toFixed(1)),
      freeboard_m: Number(p.freeboard_m.toFixed(1)),
      draft_m: Number(keel_m.toFixed(1)),
      volume_km3: Number(volume_km3.toFixed(2)),
      mass_gt: Number(mass_gt.toFixed(2)),
      slr_mm: Number(slr_mm.toFixed(6)),
      slr_microns: Number(slr_microns.toFixed(2)),
      submerged_pct: Number(((p.ice_density / safeWater) * 100).toFixed(1)),
      freeboard_pct: Number((buoyancyFraction * 100).toFixed(1)),
      clearance_m: Number(clearance_m.toFixed(1)),
      grounded,
      aspect_ratio: Number(aspect_ratio.toFixed(2)),
      stability_state,
    },
    drift: {
      speed_kts: Number(speed_kts.toFixed(2)),
      speed_mps: Number(speed_mps.toFixed(3)),
      bearing_deg: Number(bearing_deg.toFixed(1)),
      coriolis_f: Number(coriolis_f.toFixed(7)),
      ekman_angle_deg,
      wind_force_mn: Number(wind_force_mn.toFixed(3)),
      water_drag_mn: Number(water_drag_mn.toFixed(3)),
      total_distance_km: Number(totalDist.toFixed(1)),
      grounded,
    },
    melt: {
      basal_melt_m_day: Number(basal_melt_m_day.toFixed(3)),
      surface_melt_m_day: Number(surface_melt_m_day.toFixed(3)),
      wave_erosion_m_day: Number(wave_erosion_m_day.toFixed(3)),
      total_thickness_melt_m_day: Number(total_thickness_melt_m_day.toFixed(3)),
      sidewall_loss_km2_day: Number(sidewall_loss_km2_day.toFixed(3)),
      mass_lost_gt: Number(Math.max(0, mass_gt - finalMass).toFixed(3)),
      estimated_lifetime_days: Math.round(estDays),
      estimated_lifetime_years: Number((estDays / 365.25).toFixed(2)),
    },
    timeline,
    trajectory,
    warnings,
  };
}

export default function PhysicsSimulatorView() {
  const [params, setParams] = useState(PRESETS[0].params);
  const [result, setResult] = useState(() => simulateLocally(PRESETS[0].params));
  const [engineSource, setEngineSource] = useState('local'); // 'api' | 'local'
  const [loading, setLoading] = useState(false);

  const runSimulation = useCallback(async (nextParams) => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/physics/simulate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextParams),
      });
      if (!res.ok) throw new Error('Simulation API unavailable');
      const data = await res.json();
      setResult(data);
      setEngineSource('api');
    } catch {
      setResult(simulateLocally(nextParams));
      setEngineSource('local');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      runSimulation(params);
    }, 180);
    return () => clearTimeout(timer);
  }, [params, runSimulation]);

  const updateParam = (key, value) => {
    setParams((prev) => ({ ...prev, [key]: Number(value) }));
  };

  const massCurvePoints = useMemo(() => {
    const tl = result?.timeline || [];
    if (tl.length < 2) return '';
    const w = 320;
    const h = 90;
    const minPct = Math.min(...tl.map((d) => d.mass_retained_pct), 0);
    const maxPct = 100;
    const span = Math.max(maxPct - minPct, 1);
    return tl
      .map((pt, idx) => {
        const x = (idx / (tl.length - 1)) * w;
        const y = h - ((pt.mass_retained_pct - minPct) / span) * (h - 14) - 7;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [result]);

  const hydro = result.hydrostatics;
  const drift = result.drift;
  const melt = result.melt;

  const maxDepth = Math.max(hydro.thickness_m + 60, params.seabed_depth_m + 40, 400);
  const waterlinePct = Math.min(28, Math.max(12, (hydro.freeboard_m / maxDepth) * 100 + 10));
  const keelHeightPct = Math.min(85 - waterlinePct, (hydro.keel_m / maxDepth) * 100);
  const seabedPct = Math.min(96, waterlinePct + (params.seabed_depth_m / maxDepth) * 100);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-chartline pb-4">
        <div>
          <h2 className="text-xl font-bold text-frost flex items-center gap-2 tracking-tight">
            <Atom className="w-5 h-5 text-glacier" /> Cryosphere Physics &amp; Drift Simulator
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Coupled Archimedes hydrostatics, Ekman-Coriolis drift forcing, seabed grounding &amp; basal thermal ablation
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`px-2.5 py-1 rounded text-[10px] font-mono font-bold border ${
              engineSource === 'api'
                ? 'bg-kelp/15 text-kelp border-kelp/35'
                : 'bg-glacier/15 text-glacier border-glacier/35'
            }`}
          >
            {loading ? 'COMPUTING...' : engineSource === 'api' ? 'FASTAPI PHYSICS ENGINE' : 'LOCAL PHYSICS ENGINE'}
          </span>

          {PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => setParams(preset.params)}
              className="px-3 py-1.5 rounded-lg bg-bulkhead hover:bg-deck border border-chartline text-xs font-mono font-semibold text-glacier cursor-pointer transition"
            >
              {preset.label}
            </button>
          ))}

          <button
            type="button"
            onClick={() => runSimulation(params)}
            className="px-3 py-1.5 rounded-lg bg-glacier hover:bg-cyan-300 text-abyss text-xs font-mono font-bold flex items-center gap-1.5 cursor-pointer transition"
          >
            <Play className="w-3.5 h-3.5" /> RUN
          </button>
        </div>
      </div>

      {/* Warnings */}
      {result.warnings?.length > 0 && (
        <div className="space-y-2">
          {result.warnings.map((warn, idx) => (
            <div
              key={idx}
              className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-950/40 border border-beacon/45 text-amber-200 text-xs font-mono"
            >
              <AlertTriangle className="w-4 h-4 text-beacon shrink-0 mt-0.5" />
              <span>{warn}</span>
            </div>
          ))}
        </div>
      )}

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Controls Column */}
        <div className="lg:col-span-5 console-panel rounded-xl p-5 space-y-5">
          <div className="flex items-center justify-between border-b border-chartline pb-3">
            <h3 className="text-sm font-bold text-frost flex items-center gap-2 font-mono uppercase tracking-wider">
              <Gauge className="w-4 h-4 text-glacier" /> Physical Parameters
            </h3>
            <button
              type="button"
              onClick={() => setParams(PRESETS[0].params)}
              className="text-[11px] font-mono text-slate-400 hover:text-glacier flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" /> RESET
            </button>
          </div>

          {/* Geometry & Hydrostatics */}
          <div className="space-y-3">
            <div className="text-[10px] font-mono uppercase tracking-widest text-glacier font-bold">
              Hull Geometry &amp; Bathymetry
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-300">Surface Area</span>
                <span className="font-mono text-glacier">{params.area_km2.toLocaleString()} km²</span>
              </div>
              <input
                type="range"
                min="10"
                max="5000"
                step="10"
                value={params.area_km2}
                onChange={(e) => updateParam('area_km2', e.target.value)}
                className="w-full accent-glacier cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-300">Freeboard Height (above water)</span>
                <span className="font-mono text-glacier">{params.freeboard_m} m</span>
              </div>
              <input
                type="range"
                min="5"
                max="95"
                step="1"
                value={params.freeboard_m}
                onChange={(e) => updateParam('freeboard_m', e.target.value)}
                className="w-full accent-glacier cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-slate-400">Ice Density</span>
                  <span className="font-mono text-frost">{params.ice_density} kg/m³</span>
                </div>
                <input
                  type="range"
                  min="820"
                  max="930"
                  step="1"
                  value={params.ice_density}
                  onChange={(e) => updateParam('ice_density', e.target.value)}
                  className="w-full accent-glacier cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-slate-400">Seabed Depth</span>
                  <span className="font-mono text-frost">{params.seabed_depth_m} m</span>
                </div>
                <input
                  type="range"
                  min="80"
                  max="1200"
                  step="10"
                  value={params.seabed_depth_m}
                  onChange={(e) => updateParam('seabed_depth_m', e.target.value)}
                  className="w-full accent-glacier cursor-pointer"
                />
              </div>
            </div>
          </div>

          {/* Ocean & Atmospheric Forcing */}
          <div className="space-y-3 pt-3 border-t border-chartline">
            <div className="text-[10px] font-mono uppercase tracking-widest text-kelp font-bold">
              Ocean &amp; Atmospheric Forcing
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-slate-400 flex items-center gap-1">
                    <Thermometer className="w-3 h-3 text-kelvin" /> SST
                  </span>
                  <span className="font-mono text-frost">{params.sst_c.toFixed(1)} °C</span>
                </div>
                <input
                  type="range"
                  min="-1.8"
                  max="10"
                  step="0.2"
                  value={params.sst_c}
                  onChange={(e) => updateParam('sst_c', e.target.value)}
                  className="w-full accent-rose-500 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-slate-400">Deep Water</span>
                  <span className="font-mono text-frost">{params.subsurface_temp_c.toFixed(1)} °C</span>
                </div>
                <input
                  type="range"
                  min="-1.8"
                  max="6"
                  step="0.2"
                  value={params.subsurface_temp_c}
                  onChange={(e) => updateParam('subsurface_temp_c', e.target.value)}
                  className="w-full accent-amber-500 cursor-pointer"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-slate-400 flex items-center gap-1">
                    <Wind className="w-3 h-3 text-glacier" /> Wind Speed
                  </span>
                  <span className="font-mono text-frost">{params.wind_speed_kts} kts</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="65"
                  step="1"
                  value={params.wind_speed_kts}
                  onChange={(e) => updateParam('wind_speed_kts', e.target.value)}
                  className="w-full accent-glacier cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-slate-400 flex items-center gap-1">
                    <Waves className="w-3 h-3 text-sonar" /> Current
                  </span>
                  <span className="font-mono text-frost">{params.current_speed_kts.toFixed(1)} kts</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="3.5"
                  step="0.1"
                  value={params.current_speed_kts}
                  onChange={(e) => updateParam('current_speed_kts', e.target.value)}
                  className="w-full accent-sky-500 cursor-pointer"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-slate-400">Wind Bearing</span>
                  <span className="font-mono text-frost">{params.wind_dir_deg}°</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="355"
                  step="5"
                  value={params.wind_dir_deg}
                  onChange={(e) => updateParam('wind_dir_deg', e.target.value)}
                  className="w-full accent-glacier cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-slate-400 flex items-center gap-1">
                    <Clock className="w-3 h-3 text-slate-400" /> Horizon
                  </span>
                  <span className="font-mono text-frost">{params.days} days</span>
                </div>
                <input
                  type="range"
                  min="7"
                  max="180"
                  step="1"
                  value={params.days}
                  onChange={(e) => updateParam('days', e.target.value)}
                  className="w-full accent-emerald-500 cursor-pointer"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Outputs & Visuals Column */}
        <div className="lg:col-span-7 space-y-5">
          {/* Top KPI Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="console-panel rounded-xl p-3.5">
              <span className="text-[10px] font-mono text-slate-400 uppercase">Total Thickness</span>
              <div className="text-lg font-mono font-black text-frost mt-0.5">
                {hydro.thickness_m} m
              </div>
              <span className="text-[10px] text-glacier font-mono">
                {hydro.submerged_pct}% submerged
              </span>
            </div>

            <div className="console-panel rounded-xl p-3.5">
              <span className="text-[10px] font-mono text-slate-400 uppercase">Net Drift Vector</span>
              <div className="text-lg font-mono font-black text-kelp mt-0.5">
                {drift.speed_kts} kts
              </div>
              <span className="text-[10px] text-slate-400 font-mono">
                HDG {drift.bearing_deg}° ({drift.total_distance_km} km)
              </span>
            </div>

            <div className="console-panel rounded-xl p-3.5">
              <span className="text-[10px] font-mono text-slate-400 uppercase">Ablation Rate</span>
              <div className="text-lg font-mono font-black text-kelvin mt-0.5">
                {melt.total_thickness_melt_m_day} m/d
              </div>
              <span className="text-[10px] text-slate-400 font-mono">
                -{melt.mass_lost_gt} Gt in {params.days}d
              </span>
            </div>

            <div className="console-panel rounded-xl p-3.5">
              <span className="text-[10px] font-mono text-slate-400 uppercase">Est. Lifetime</span>
              <div className="text-lg font-mono font-black text-sonar mt-0.5">
                {melt.estimated_lifetime_years} yr
              </div>
              <span className="text-[10px] text-slate-400 font-mono">
                ~{melt.estimated_lifetime_days.toLocaleString()} days
              </span>
            </div>
          </div>

          {/* Hydrostatic Cross-Section + Mass Retention Curve */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Hydrostatic Cross-Section */}
            <div className="console-panel rounded-xl p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-frost flex items-center gap-1.5 font-mono uppercase">
                  <Anchor className="w-3.5 h-3.5 text-glacier" /> Hydrostatic Equilibrium
                </span>
                <span
                  className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                    hydro.grounded
                      ? 'bg-kelvin/20 text-kelvin border-kelvin/40'
                      : 'bg-kelp/15 text-kelp border-kelp/35'
                  }`}
                >
                  {hydro.grounded ? 'GROUNDED' : hydro.stability_state}
                </span>
              </div>

              <div className="relative h-48 rounded-lg overflow-hidden border border-chartline bg-gradient-to-b from-abyss via-[#072238] to-abyss">
                {/* Waterline */}
                <div
                  style={{ top: `${waterlinePct}%` }}
                  className="absolute left-0 right-0 border-t-2 border-dashed border-glacier/70 z-10"
                >
                  <span className="absolute right-2 -top-4 text-[9px] font-mono text-glacier">
                    0m Waterline
                  </span>
                </div>

                {/* Iceberg block */}
                <div
                  style={{
                    top: `${Math.max(4, waterlinePct - (hydro.freeboard_m / maxDepth) * 100)}%`,
                    height: `${Math.max(16, (hydro.freeboard_m / maxDepth) * 100 + keelHeightPct)}%`,
                  }}
                  className="absolute left-1/2 -translate-x-1/2 w-36 rounded bg-gradient-to-b from-frost via-cyan-100 to-sky-400/80 border border-white/70 shadow-lg flex flex-col justify-between p-1.5 text-center"
                >
                  <span className="text-[9px] font-mono font-bold text-abyss">
                    +{hydro.freeboard_m}m
                  </span>
                  <span className="text-[9px] font-mono font-bold text-abyss">
                    -{hydro.keel_m}m Keel
                  </span>
                </div>

                {/* Seabed */}
                <div
                  style={{ top: `${seabedPct}%` }}
                  className="absolute left-0 right-0 bottom-0 bg-amber-950/70 border-t-2 border-beacon/70 flex items-center justify-between px-3"
                >
                  <span className="text-[9px] font-mono text-beacon font-bold">
                    Seabed: -{params.seabed_depth_m} m
                  </span>
                  <span className="text-[9px] font-mono text-frost">
                    Clearance: {hydro.clearance_m} m
                  </span>
                </div>
              </div>
            </div>

            {/* Mass Retention Curve */}
            <div className="console-panel rounded-xl p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-frost flex items-center gap-1.5 font-mono uppercase">
                  <Activity className="w-3.5 h-3.5 text-kelp" /> Mass Retention ({params.days}d)
                </span>
                <span className="text-[10px] font-mono text-slate-400">
                  Initial: {hydro.mass_gt} Gt
                </span>
              </div>

              <svg viewBox="0 0 320 90" className="w-full h-32 console-well rounded-lg p-2">
                <line x1="0" y1="22" x2="320" y2="22" stroke="#17344d" strokeDasharray="3 3" strokeWidth="0.7" />
                <line x1="0" y1="45" x2="320" y2="45" stroke="#17344d" strokeDasharray="3 3" strokeWidth="0.7" />
                <line x1="0" y1="68" x2="320" y2="68" stroke="#17344d" strokeDasharray="3 3" strokeWidth="0.7" />
                {massCurvePoints && (
                  <polyline
                    fill="none"
                    stroke="#5ce1e6"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={massCurvePoints}
                  />
                )}
              </svg>

              <div className="grid grid-cols-3 gap-2 pt-2 text-[10px] font-mono">
                <div className="console-well px-2.5 py-1.5 rounded">
                  <span className="text-slate-400 block">WIND FORCE</span>
                  <span className="text-glacier font-bold">{drift.wind_force_mn} MN</span>
                </div>
                <div className="console-well px-2.5 py-1.5 rounded">
                  <span className="text-slate-400 block">WATER DRAG</span>
                  <span className="text-sonar font-bold">{drift.water_drag_mn} MN</span>
                </div>
                <div className="console-well px-2.5 py-1.5 rounded">
                  <span className="text-slate-400 block">SLR IMPACT</span>
                  <span className="text-kelp font-bold">+{hydro.slr_microns} µm</span>
                </div>
              </div>
            </div>
          </div>

          {/* Trajectory Table */}
          <div className="console-panel rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-bold text-frost flex items-center gap-1.5 font-mono uppercase">
                <Compass className="w-3.5 h-3.5 text-glacier" /> Coupled Trajectory &amp; Ablation Log
              </h3>
              <span className="text-[10px] font-mono text-slate-400">
                Ekman: {drift.ekman_angle_deg}° • Coriolis f: {drift.coriolis_f} s⁻¹
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[11px] font-mono">
                <thead>
                  <tr className="text-slate-400 border-b border-chartline">
                    <th className="py-1.5 pr-3">Day</th>
                    <th className="py-1.5 pr-3">Lat / Lng</th>
                    <th className="py-1.5 pr-3">Distance</th>
                    <th className="py-1.5 pr-3">Thickness</th>
                    <th className="py-1.5 pr-3">Area</th>
                    <th className="py-1.5">Mass Retained</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-chartline/60 text-slate-300">
                  {result.timeline.slice(0, 8).map((row, idx) => {
                    const pos = result.trajectory[idx];
                    return (
                      <tr key={row.day}>
                        <td className="py-1.5 pr-3 text-glacier font-bold">D+{row.day}</td>
                        <td className="py-1.5 pr-3">
                          {pos ? `${pos.lat.toFixed(2)}°, ${pos.lng.toFixed(2)}°` : '—'}
                        </td>
                        <td className="py-1.5 pr-3">{pos ? `${pos.distance_km} km` : '—'}</td>
                        <td className="py-1.5 pr-3">{row.thickness_m} m</td>
                        <td className="py-1.5 pr-3">{row.area_km2} km²</td>
                        <td className="py-1.5 text-kelp font-bold">{row.mass_retained_pct}%</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
