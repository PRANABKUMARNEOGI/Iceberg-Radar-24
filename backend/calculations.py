import math
from typing import Any, Dict, List

# Physical constants
ICE_DENSITY = 917.0            # kg/m^3 (glacial meteoric ice)
WATER_DENSITY = 1027.0         # kg/m^3 (Antarctic Surface/Circumpolar Deep Water)
AIR_DENSITY = 1.25             # kg/m^3 (cold polar marine boundary layer)
OCEAN_AREA_KM2 = 361_900_000.0 # Global ocean surface area in km^2
EARTH_OMEGA = 7.292115e-5      # Earth angular velocity (rad/s)
KNOT_TO_MPS = 0.514444         # 1 knot in m/s
KM_PER_DEG_LAT = 111.32
SECONDS_PER_DAY = 86_400.0
C_AIR_DRAG = 0.0013
C_WATER_DRAG = 0.0055


def calculate_iceberg_metrics(
    area_km2: float,
    freeboard_m: float,
    ice_density: float = ICE_DENSITY,
    water_density: float = WATER_DENSITY,
) -> Dict[str, Any]:
    """
    Calculates total ice thickness, keel depth, volume, mass, and sea level rise potential
    using Archimedes hydrostatic equilibrium.
    """
    safe_water = max(water_density, ice_density + 1.0)
    buoyancy_fraction = 1.0 - (ice_density / safe_water)

    thickness_m = freeboard_m / buoyancy_fraction
    keel_m = thickness_m - freeboard_m

    volume_km3 = area_km2 * (thickness_m / 1000.0)
    mass_gt = volume_km3 * (ice_density / 1000.0)  # 1 km^3 ice = (rho/1000) Gt

    slr_mm = (mass_gt / OCEAN_AREA_KM2) * 1e6
    slr_microns = slr_mm * 1000.0

    return {
        "thickness_m": round(thickness_m, 1),
        "keel_m": round(keel_m, 1),
        "freeboard_m": round(freeboard_m, 1),
        "draft_m": round(keel_m, 1),
        "volume_km3": round(volume_km3, 2),
        "mass_gt": round(mass_gt, 2),
        "slr_mm": round(slr_mm, 6),
        "slr_microns": round(slr_microns, 2),
        "submerged_pct": round((ice_density / safe_water) * 100.0, 1),
        "freeboard_pct": round(buoyancy_fraction * 100.0, 1),
    }


def _compass_to_uv(speed: float, bearing_deg: float) -> tuple[float, float]:
    """Converts speed + compass heading (deg clockwise from north, direction of travel) to (u_east, v_north)."""
    rad = math.radians(bearing_deg)
    return speed * math.sin(rad), speed * math.cos(rad)


def _uv_to_compass(u: float, v: float) -> tuple[float, float]:
    """Converts (u_east, v_north) to (speed, bearing_deg in [0, 360))."""
    speed = math.hypot(u, v)
    bearing = (math.degrees(math.atan2(u, v)) + 360.0) % 360.0
    return speed, bearing


def simulate_iceberg_physics(
    *,
    area_km2: float = 3200.0,
    freeboard_m: float = 52.0,
    ice_density: float = ICE_DENSITY,
    water_density: float = WATER_DENSITY,
    seabed_depth_m: float = 420.0,
    sst_c: float = 0.8,
    subsurface_temp_c: float = -0.4,
    wind_speed_kts: float = 22.0,
    wind_dir_deg: float = 65.0,
    current_speed_kts: float = 0.9,
    current_dir_deg: float = 50.0,
    lat: float = -59.4,
    lng: float = -54.2,
    days: int = 30,
) -> Dict[str, Any]:
    """
    Coupled hydrostatic, thermal ablation, and Ekman-Coriolis drift simulation
    for tabular Antarctic icebergs.
    """
    hydro = calculate_iceberg_metrics(
        area_km2=area_km2,
        freeboard_m=freeboard_m,
        ice_density=ice_density,
        water_density=water_density,
    )

    thickness_m = hydro["thickness_m"]
    keel_m = hydro["keel_m"]
    clearance_m = seabed_depth_m - keel_m
    grounded = clearance_m <= 0.0

    # Tabular stability indicator (approximate characteristic width / thickness)
    char_length_m = math.sqrt(max(area_km2, 0.01)) * 1000.0
    aspect_ratio = char_length_m / max(thickness_m, 1.0)
    if aspect_ratio < 1.2:
        stability_state = "Critical Rollover Risk"
    elif aspect_ratio < 2.5:
        stability_state = "Marginal Stability"
    else:
        stability_state = "Hydrostatically Stable"

    # Coriolis parameter (negative in Southern Hemisphere)
    coriolis_f = 2.0 * EARTH_OMEGA * math.sin(math.radians(lat))
    # Ekman deflection angle: left of wind in Southern Hemisphere, right in Northern
    ekman_angle_deg = -25.0 if lat < 0 else (25.0 if lat > 0 else 0.0)

    wind_mps = wind_speed_kts * KNOT_TO_MPS
    current_mps = current_speed_kts * KNOT_TO_MPS

    # Wind leeway (~2.8% of wind speed deflected by Ekman angle)
    leeway_mps = 0.028 * wind_mps
    uw, vw = _compass_to_uv(leeway_mps, (wind_dir_deg + ekman_angle_deg) % 360.0)
    uc, vc = _compass_to_uv(current_mps, current_dir_deg)

    if grounded:
        drift_u, drift_v = 0.0, 0.0
    else:
        drift_u, drift_v = uc + uw, vc + vw

    drift_speed_mps, drift_bearing_deg = _uv_to_compass(drift_u, drift_v)
    drift_speed_kts = drift_speed_mps / KNOT_TO_MPS

    # Approximate relative water speed driving turbulent basal melting
    rel_water_mps = math.hypot(current_mps - drift_u, current_mps - drift_v) if grounded else math.hypot(drift_u - uc, drift_v - vc)
    rel_water_mps = max(rel_water_mps, 0.08 if not grounded else current_mps)

    # Approximate aerodynamic & hydrodynamic drag force magnitudes (MegaNewtons)
    sail_area_m2 = char_length_m * freeboard_m
    keel_area_m2 = char_length_m * keel_m
    wind_force_mn = (0.5 * AIR_DENSITY * C_AIR_DRAG * sail_area_m2 * (wind_mps ** 2)) / 1e6
    water_drag_mn = (0.5 * water_density * C_WATER_DRAG * keel_area_m2 * (rel_water_mps ** 2)) / 1e6

    # Melt & ablation parameterization (m/day equivalent)
    # Freezing point of seawater near 34.5 PSU is roughly -1.85 C
    tf = -1.85
    thermal_drive_sub = max(0.0, subsurface_temp_c - tf)
    thermal_drive_sst = max(0.0, sst_c - tf)

    basal_melt_m_day = 0.048 * (thermal_drive_sub ** 1.15) * (0.35 + rel_water_mps ** 0.75)
    surface_melt_m_day = max(0.0, sst_c) * 0.012
    # Wave-driven sidewall erosion reduces effective horizontal area
    wave_erosion_m_day = 0.085 * (thermal_drive_sst ** 1.1) * (1.0 + 0.055 * wind_speed_kts)
    perimeter_m = 4.0 * char_length_m
    sidewall_loss_km2_day = (perimeter_m * wave_erosion_m_day) / 1e6
    total_thickness_melt_m_day = basal_melt_m_day + surface_melt_m_day

    # Generate coupled timeline & trajectory
    steps = min(max(days, 7), 180)
    sample_interval = max(1, steps // 12)
    timeline: List[Dict[str, Any]] = []
    trajectory: List[Dict[str, Any]] = []

    curr_lat = lat
    curr_lng = lng
    curr_area = area_km2
    curr_thickness = thickness_m
    total_distance_km = 0.0
    buoyancy_fraction = 1.0 - (ice_density / max(water_density, ice_density + 1.0))

    initial_mass = max(hydro["mass_gt"], 1e-6)

    for day in range(0, steps + 1):
        curr_freeboard = max(0.0, curr_thickness * buoyancy_fraction)
        curr_keel = max(0.0, curr_thickness - curr_freeboard)
        curr_vol = max(0.0, curr_area * (curr_thickness / 1000.0))
        curr_mass = curr_vol * (ice_density / 1000.0)
        mass_retained_pct = max(0.0, min(100.0, (curr_mass / initial_mass) * 100.0))

        if day == 0 or day == steps or day % sample_interval == 0:
            timeline.append({
                "day": day,
                "thickness_m": round(curr_thickness, 2),
                "freeboard_m": round(curr_freeboard, 2),
                "keel_m": round(curr_keel, 2),
                "area_km2": round(curr_area, 2),
                "mass_gt": round(curr_mass, 3),
                "mass_retained_pct": round(mass_retained_pct, 1),
            })
            trajectory.append({
                "day": day,
                "lat": round(curr_lat, 4),
                "lng": round(curr_lng, 4),
                "distance_km": round(total_distance_km, 1),
            })

        if day == steps:
            break

        # Advance 1 day
        curr_thickness = max(0.0, curr_thickness - total_thickness_melt_m_day)
        # Scale sidewall erosion with sqrt(area ratio)
        area_scale = math.sqrt(max(curr_area, 0.0) / max(area_km2, 0.01))
        curr_area = max(0.0, curr_area - sidewall_loss_km2_day * area_scale)

        is_still_grounded = curr_keel >= seabed_depth_m
        if not is_still_grounded and curr_mass > 0:
            dx_km = (drift_u * SECONDS_PER_DAY) / 1000.0
            dy_km = (drift_v * SECONDS_PER_DAY) / 1000.0
            step_km = math.hypot(dx_km, dy_km)
            total_distance_km += step_km

            curr_lat = max(-89.9, min(89.9, curr_lat + dy_km / KM_PER_DEG_LAT))
            cos_lat = max(0.15, math.cos(math.radians(curr_lat)))
            curr_lng = ((curr_lng + dx_km / (KM_PER_DEG_LAT * cos_lat) + 180.0) % 360.0) - 180.0

    # Estimated lifetime to complete melt (dominant between thickness and area loss)
    t_life_vert = (thickness_m / total_thickness_melt_m_day) if total_thickness_melt_m_day > 1e-5 else 99999.0
    t_life_horiz = (char_length_m / (2.0 * wave_erosion_m_day)) if wave_erosion_m_day > 1e-5 else 99999.0
    estimated_lifetime_days = min(t_life_vert, t_life_horiz, 99999.0)

    # Advisories & warnings
    warnings: List[str] = []
    if grounded:
        warnings.append(
            f"GROUNDING DETECTED: Keel draft ({keel_m:.1f} m) exceeds seabed depth ({seabed_depth_m:.0f} m). Drift halted until basal ablation frees hull."
        )
    elif clearance_m < 40.0:
        warnings.append(
            f"Shallow keel clearance ({clearance_m:.1f} m above seabed). High seabed scouring and grounding risk."
        )
    if aspect_ratio < 1.2:
        warnings.append(
            "Low width-to-thickness ratio indicates capsize/rollover instability hazard."
        )
    if total_thickness_melt_m_day >= 0.45:
        warnings.append(
            f"Elevated thermal ablation ({total_thickness_melt_m_day:.2f} m/day) accelerating fragmentation."
        )
    if drift_speed_kts >= 2.0 and not grounded:
        warnings.append(
            f"Rapid drift corridor ({drift_speed_kts:.2f} kts). Update maritime exclusion zones."
        )

    final_mass = timeline[-1]["mass_gt"] if timeline else hydro["mass_gt"]
    mass_lost_gt = max(0.0, hydro["mass_gt"] - final_mass)

    return {
        "hydrostatics": {
            **hydro,
            "ice_density": round(ice_density, 1),
            "water_density": round(water_density, 1),
            "seabed_depth_m": round(seabed_depth_m, 1),
            "clearance_m": round(clearance_m, 1),
            "grounded": grounded,
            "aspect_ratio": round(aspect_ratio, 2),
            "stability_state": stability_state,
        },
        "drift": {
            "speed_kts": round(drift_speed_kts, 2),
            "speed_mps": round(drift_speed_mps, 3),
            "bearing_deg": round(drift_bearing_deg, 1),
            "coriolis_f": round(coriolis_f, 7),
            "ekman_angle_deg": round(ekman_angle_deg, 1),
            "wind_force_mn": round(wind_force_mn, 3),
            "water_drag_mn": round(water_drag_mn, 3),
            "total_distance_km": round(total_distance_km, 1),
            "grounded": grounded,
            "u_east_mps": round(drift_u, 3),
            "v_north_mps": round(drift_v, 3),
        },
        "melt": {
            "basal_melt_m_day": round(basal_melt_m_day, 3),
            "surface_melt_m_day": round(surface_melt_m_day, 3),
            "wave_erosion_m_day": round(wave_erosion_m_day, 3),
            "total_thickness_melt_m_day": round(total_thickness_melt_m_day, 3),
            "sidewall_loss_km2_day": round(sidewall_loss_km2_day, 3),
            "mass_lost_gt": round(mass_lost_gt, 3),
            "estimated_lifetime_days": round(estimated_lifetime_days, 0),
            "estimated_lifetime_years": round(estimated_lifetime_days / 365.25, 2),
        },
        "timeline": timeline,
        "trajectory": trajectory,
        "warnings": warnings,
    }