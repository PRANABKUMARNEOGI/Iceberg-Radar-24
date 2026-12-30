import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import time
import urllib.parse
import urllib.request
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import Cookie, FastAPI, HTTPException, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from calculations import calculate_iceberg_metrics, simulate_iceberg_physics

# ---------------------------------------------------------------------------
# Configuration & Security Constants
# ---------------------------------------------------------------------------
SESSION_SECRET = os.getenv("SESSION_SECRET") or secrets.token_hex(32)
TURNSTILE_SECRET_KEY = os.getenv("TURNSTILE_SECRET_KEY", "").strip()
SESSION_COOKIE_NAME = "iceberg_session"
SESSION_TTL_SECONDS = 60 * 60 * 24 * 7  # 7 days
COOKIE_SECURE = os.getenv("COOKIE_SECURE", "false").lower() == "true"

MIN_HUMAN_SUBMIT_MS = 1200
RATE_WINDOW_SECONDS = 60
RATE_MAX_REQUESTS = 20
MAX_AUTH_FAILURES = 5
LOCKOUT_BASE_SECONDS = 30
LOCKOUT_MAX_SECONDS = 300

OPERATOR_ID_RE = re.compile(r"^[a-zA-Z0-9._@-]{3,64}$")
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$")

app = FastAPI(title="Iceberg Radar 24 API", version="2.0.0")

# Explicit origins required when allow_credentials=True so HttpOnly cookies work in browsers
ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "ALLOWED_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://localhost:3000,https://iceberg-radar-24.vercel.app",
    ).split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Password Hashing, Session Tokens & Anti-Bot Guards
# ---------------------------------------------------------------------------
def _hash_password(password: str, salt_hex: Optional[str] = None) -> tuple[str, str]:
    salt = bytes.fromhex(salt_hex) if salt_hex else secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 120_000)
    return dk.hex(), salt.hex()


def _verify_password(password: str, expected_hash: str, salt_hex: str) -> bool:
    computed_hash, _ = _hash_password(password, salt_hex)
    return hmac.compare_digest(computed_hash, expected_hash)


def _create_session_token(user: Dict[str, Any]) -> str:
    payload = {
        "operatorId": user["operatorId"],
        "name": user["name"],
        "email": user.get("email", ""),
        "role": user.get("role", "Cryo-Analyst"),
        "clearance": user.get("clearance", "Level 2 • Field Permit Access"),
        "exp": int(time.time()) + SESSION_TTL_SECONDS,
    }
    raw = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    b64 = base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")
    sig = hmac.new(SESSION_SECRET.encode("utf-8"), b64.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{b64}.{sig}"


def _decode_session_token(token: Optional[str]) -> Optional[Dict[str, Any]]:
    if not token or "." not in token:
        return None
    try:
        b64, sig = token.rsplit(".", 1)
        expected_sig = hmac.new(
            SESSION_SECRET.encode("utf-8"), b64.encode("ascii"), hashlib.sha256
        ).hexdigest()
        if not hmac.compare_digest(sig, expected_sig):
            return None
        padded = b64 + "=" * (-len(b64) % 4)
        payload = json.loads(base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8"))
        if int(payload.get("exp", 0)) < int(time.time()):
            return None
        return payload
    except Exception:
        return None


def _set_session_cookie(response: Response, user: Dict[str, Any]) -> str:
    token = _create_session_token(user)
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        httponly=True,
        secure=COOKIE_SECURE,
        samesite="lax",
        max_age=SESSION_TTL_SECONDS,
        path="/",
    )
    return token


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


# In-memory rate limit & lockout trackers
_rate_buckets: Dict[str, List[float]] = defaultdict(list)
_lockout_state: Dict[str, Dict[str, float]] = {}


def _enforce_rate_limit(ip: str, bucket: str = "auth") -> None:
    key = f"{bucket}:{ip}"
    now = time.monotonic()
    recent = [ts for ts in _rate_buckets[key] if now - ts < RATE_WINDOW_SECONDS]
    if len(recent) >= RATE_MAX_REQUESTS:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Rate limit exceeded. Please wait before trying again.",
        )
    recent.append(now)
    _rate_buckets[key] = recent


def _check_lockout(ip: str) -> None:
    state = _lockout_state.get(ip)
    if not state:
        return
    remaining = int(state["until"] - time.time())
    if remaining > 0:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Too many failed attempts. Retry in {remaining}s.",
        )


def _record_auth_failure(ip: str) -> None:
    state = _lockout_state.get(ip, {"fails": 0, "until": 0.0})
    fails = int(state["fails"]) + 1
    until = state["until"]
    if fails >= MAX_AUTH_FAILURES:
        exponent = min(fails - MAX_AUTH_FAILURES, 4)
        cooldown = min(LOCKOUT_BASE_SECONDS * (2 ** exponent), LOCKOUT_MAX_SECONDS)
        until = time.time() + cooldown
    _lockout_state[ip] = {"fails": fails, "until": until}


def _clear_auth_failures(ip: str) -> None:
    _lockout_state.pop(ip, None)


def _verify_turnstile_token(token: Optional[str], remote_ip: str) -> None:
    if not TURNSTILE_SECRET_KEY:
        # Dev mode without Turnstile secret configured
        return
    if not token:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Bot verification token is required.",
        )
    body = urllib.parse.urlencode(
        {
            "secret": TURNSTILE_SECRET_KEY,
            "response": token,
            "remoteip": remote_ip,
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        "https://challenges.cloudflare.com/turnstile/v0/siteverify",
        data=body,
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            result = json.loads(resp.read().decode("utf-8"))
        if not result.get("success"):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Bot verification failed. Please retry.",
            )
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to reach bot verification service.",
        )


def _run_bot_guards(
    request: Request,
    *,
    website: Optional[str] = "",
    elapsed_ms: Optional[int] = None,
    turnstile_token: Optional[str] = "",
) -> str:
    ip = _client_ip(request)
    _enforce_rate_limit(ip, "auth")
    _check_lockout(ip)

    # 1. Honeypot trap (silent generic rejection)
    if website and website.strip():
        _record_auth_failure(ip)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Verification failed. Please try again.",
        )

    # 2. Minimum human interaction time
    if elapsed_ms is not None and elapsed_ms < MIN_HUMAN_SUBMIT_MS:
        _record_auth_failure(ip)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Submission was too fast. Please wait a moment and verify again.",
        )

    # 3. Cloudflare Turnstile verification (active when TURNSTILE_SECRET_KEY is set)
    _verify_turnstile_token(turnstile_token, ip)
    return ip


# ---------------------------------------------------------------------------
# In-Memory Operator Store (seeded with default demo operator)
# ---------------------------------------------------------------------------
def _build_seed_users() -> Dict[str, Dict[str, Any]]:
    admin_hash, admin_salt = _hash_password("password")
    analyst_hash, analyst_salt = _hash_password("CryoRadar#2026")
    return {
        "admin": {
            "operatorId": "admin",
            "name": "Polar Operations Lead",
            "email": "ops@icebergradar24.org",
            "phone": "+1-555-0199",
            "role": "Command Operator",
            "clearance": "Level 3 • Full Telemetry & Permits",
            "passwordHash": admin_hash,
            "salt": admin_salt,
        },
        "cryo-01": {
            "operatorId": "CRYO-01",
            "name": "Dr. Elena Vance",
            "email": "elena.vance@icebergradar24.org",
            "phone": "+1-555-0142",
            "role": "Lead Glaciologist",
            "clearance": "Level 2 • Field Permit Access",
            "passwordHash": analyst_hash,
            "salt": analyst_salt,
        },
    }


USERS_DB: Dict[str, Dict[str, Any]] = _build_seed_users()


def _public_user(user: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "operatorId": user["operatorId"],
        "name": user["name"],
        "email": user.get("email", ""),
        "role": user.get("role", "Cryo-Analyst"),
        "clearance": user.get("clearance", "Level 2 • Field Permit Access"),
    }


# ---------------------------------------------------------------------------
# Pydantic Models
# ---------------------------------------------------------------------------
class LegacyLoginRequest(BaseModel):
    username: str
    password: str


class AuthLoginRequest(BaseModel):
    operatorId: str
    password: str
    turnstileToken: Optional[str] = ""
    website: Optional[str] = ""
    elapsedMs: Optional[int] = None


class AuthRegisterRequest(BaseModel):
    name: str
    email: str
    phone: Optional[str] = ""
    operatorId: str
    password: str
    turnstileToken: Optional[str] = ""
    website: Optional[str] = ""
    elapsedMs: Optional[int] = None


class OAuthRequest(BaseModel):
    accessToken: str
    userID: Optional[str] = None
    turnstileToken: Optional[str] = ""


class Metrics(BaseModel):
    volume_km3: float
    slr_microns: float
    freeboard_m: Optional[float] = None
    draft_m: Optional[float] = None


class Iceberg(BaseModel):
    id: str
    name: str
    region: str
    lat: float
    lng: float
    area_km2: float
    speed_kts: float
    video_url: str
    video_title: Optional[str] = None
    track: List[List[float]]
    metrics: Metrics


class PhysicsSimulationRequest(BaseModel):
    area_km2: float = Field(3200.0, gt=0.1, le=50000.0)
    freeboard_m: float = Field(52.0, gt=1.0, le=200.0)
    ice_density: float = Field(917.0, ge=750.0, le=940.0)
    water_density: float = Field(1027.0, ge=1000.0, le=1045.0)
    seabed_depth_m: float = Field(420.0, ge=20.0, le=5000.0)
    sst_c: float = Field(0.8, ge=-2.0, le=18.0)
    subsurface_temp_c: float = Field(-0.4, ge=-2.0, le=12.0)
    wind_speed_kts: float = Field(22.0, ge=0.0, le=90.0)
    wind_dir_deg: float = Field(65.0, ge=0.0, le=360.0)
    current_speed_kts: float = Field(0.9, ge=0.0, le=6.0)
    current_dir_deg: float = Field(50.0, ge=0.0, le=360.0)
    lat: float = Field(-59.4, ge=-89.0, le=89.0)
    lng: float = Field(-54.2, ge=-180.0, le=180.0)
    days: int = Field(30, ge=7, le=180)


class PermitCreateRequest(BaseModel):
    reference: Optional[str] = None
    permitId: str
    category: str
    station: str
    title: str
    duration: str
    departs: str
    accessType: str
    supportTier: str
    itinerary: List[str] = []
    applicantName: str
    email: str
    institution: str
    role: str = "Glaciologist"
    startDate: str
    teamSize: int = Field(2, ge=1, le=50)
    clearanceCode: Optional[str] = ""
    equipment: List[str] = []


# ---------------------------------------------------------------------------
# Mock Telemetry & Permits Store
# ---------------------------------------------------------------------------
ICEBERGS_DB: List[dict] = [
    {
        "id": "a76a",
        "name": "Iceberg A-76A",
        "region": "Drake Passage / South Georgia Approach",
        "lat": -59.4,
        "lng": -54.2,
        "area_km2": 3200.0,
        "speed_kts": 1.8,
        "video_url": "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4",
        "video_title": "Sentinel-1 SAR Radar Loop",
        "track": [
            [-63.1, -59.4],
            [-61.6, -57.8],
            [-60.5, -55.9],
            [-59.4, -54.2],
        ],
        "metrics": {
            "volume_km3": 740.0,
            "slr_microns": 28.4,
            "freeboard_m": 52.0,
            "draft_m": 240.0,
        },
    },
    {
        "id": "a23a",
        "name": "Iceberg A-23A",
        "region": "Weddell Sea / Scotia Arc",
        "lat": -61.8,
        "lng": -48.5,
        "area_km2": 3880.0,
        "speed_kts": 1.3,
        "video_url": "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4",
        "video_title": "MODIS Thermal Infrared",
        "track": [
            [-64.9, -53.2],
            [-63.8, -51.6],
            [-62.7, -49.9],
            [-61.8, -48.5],
        ],
        "metrics": {
            "volume_km3": 1120.0,
            "slr_microns": 42.5,
            "freeboard_m": 44.0,
            "draft_m": 260.0,
        },
    },
    {
        "id": "b15ab",
        "name": "Iceberg B-15AB",
        "region": "Ross Sea Outer Drift",
        "lat": -66.4,
        "lng": 158.2,
        "area_km2": 295.0,
        "speed_kts": 1.1,
        "video_url": "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4",
        "video_title": "CryoSat-2 Altimetry Mesh",
        "track": [
            [-68.1, 162.4],
            [-67.5, 160.9],
            [-66.9, 159.4],
            [-66.4, 158.2],
        ],
        "metrics": {
            "volume_km3": 82.0,
            "slr_microns": 3.6,
            "freeboard_m": 31.0,
            "draft_m": 162.0,
        },
    },
    {
        "id": "d28a",
        "name": "Iceberg D-28A",
        "region": "East Antarctica / Prydz Approach",
        "lat": -65.9,
        "lng": 72.6,
        "area_km2": 1450.0,
        "speed_kts": 0.9,
        "video_url": "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4",
        "video_title": "Envisat Optical Telemetry",
        "track": [
            [-67.2, 75.8],
            [-66.8, 74.7],
            [-66.3, 73.5],
            [-65.9, 72.6],
        ],
        "metrics": {
            "volume_km3": 325.0,
            "slr_microns": 14.1,
            "freeboard_m": 41.0,
            "draft_m": 195.0,
        },
    },
]

PERMITS_DB: List[dict] = []


# ---------------------------------------------------------------------------
# Health & Core Telemetry Routes
# ---------------------------------------------------------------------------
@app.get("/")
def read_root():
    return {
        "status": "online",
        "message": "Iceberg Radar 24 Telemetry API running",
        "botProtection": {
            "turnstileEnabled": bool(TURNSTILE_SECRET_KEY),
            "rateLimitPerMin": RATE_MAX_REQUESTS,
            "honeypot": True,
        },
    }


@app.get("/api/health")
def health_check():
    return {"status": "healthy", "timestamp": datetime.now(timezone.utc).isoformat()}


@app.get("/api/icebergs", response_model=List[Iceberg])
def get_icebergs(query: Optional[str] = None):
    if not query:
        return ICEBERGS_DB

    q = query.lower().strip()
    return [
        ib
        for ib in ICEBERGS_DB
        if q in ib["id"].lower() or q in ib["name"].lower() or q in ib["region"].lower()
    ]


# ---------------------------------------------------------------------------
# Bot-Protected Authentication Routes
# ---------------------------------------------------------------------------
@app.post("/api/login")
def legacy_login(credentials: LegacyLoginRequest, request: Request, response: Response):
    ip = _client_ip(request)
    _enforce_rate_limit(ip, "auth")
    _check_lockout(ip)

    user = USERS_DB.get(credentials.username.strip().lower())
    if not user or not _verify_password(credentials.password, user["passwordHash"], user["salt"]):
        _record_auth_failure(ip)
        raise HTTPException(status_code=401, detail="Invalid Operator ID or Access Code")

    _clear_auth_failures(ip)
    token = _set_session_cookie(response, user)
    return {"status": "success", "token": token, "user": _public_user(user)}


@app.post("/api/auth/login")
def auth_login(payload: AuthLoginRequest, request: Request, response: Response):
    ip = _run_bot_guards(
        request,
        website=payload.website,
        elapsed_ms=payload.elapsedMs,
        turnstile_token=payload.turnstileToken,
    )

    ident = payload.operatorId.strip().lower()
    user = next(
        (
            u
            for k, u in USERS_DB.items()
            if k == ident or u["operatorId"].lower() == ident or u.get("email", "").lower() == ident
        ),
        None,
    )

    if not user or not _verify_password(payload.password, user["passwordHash"], user["salt"]):
        _record_auth_failure(ip)
        raise HTTPException(status_code=401, detail="Invalid Operator ID or password.")

    _clear_auth_failures(ip)
    _set_session_cookie(response, user)
    return {"status": "success", "user": _public_user(user)}


@app.post("/api/auth/register")
def auth_register(payload: AuthRegisterRequest, request: Request, response: Response):
    ip = _run_bot_guards(
        request,
        website=payload.website,
        elapsed_ms=payload.elapsedMs,
        turnstile_token=payload.turnstileToken,
    )

    operator_id = payload.operatorId.strip()
    email = payload.email.strip().lower()
    name = payload.name.strip()

    if not OPERATOR_ID_RE.match(operator_id):
        raise HTTPException(status_code=400, detail="Invalid Operator ID format.")
    if len(name) < 2:
        raise HTTPException(status_code=400, detail="Full name is required.")
    if not EMAIL_RE.match(email):
        raise HTTPException(status_code=400, detail="Valid institutional email is required.")
    if len(payload.password) < 10:
        raise HTTPException(status_code=400, detail="Password must be at least 10 characters.")

    norm_id = operator_id.lower()
    duplicate = any(
        k == norm_id or u.get("email", "").lower() == email
        for k, u in USERS_DB.items()
    )
    if duplicate:
        _record_auth_failure(ip)
        raise HTTPException(status_code=409, detail="Unable to register with those details.")

    pw_hash, salt = _hash_password(payload.password)
    new_user = {
        "operatorId": operator_id,
        "name": name,
        "email": email,
        "phone": (payload.phone or "").strip(),
        "role": "Cryo-Analyst",
        "clearance": "Level 2 • Field Permit Access",
        "passwordHash": pw_hash,
        "salt": salt,
    }
    USERS_DB[norm_id] = new_user
    _clear_auth_failures(ip)
    _set_session_cookie(response, new_user)
    return {"status": "success", "user": _public_user(new_user)}


@app.post("/api/auth/oauth/{provider}")
def auth_oauth(provider: str, payload: OAuthRequest, request: Request, response: Response):
    ip = _run_bot_guards(request, turnstile_token=payload.turnstileToken)
    prov = provider.lower().strip()
    if prov not in {"google", "facebook"}:
        raise HTTPException(status_code=400, detail="Unsupported OAuth provider.")

    if not payload.accessToken:
        _record_auth_failure(ip)
        raise HTTPException(status_code=400, detail="Missing OAuth access token.")

    profile: Dict[str, Any] = {}
    try:
        if prov == "google":
            req = urllib.request.Request(
                "https://www.googleapis.com/oauth2/v3/userinfo",
                headers={"Authorization": f"Bearer {payload.accessToken}"},
            )
            with urllib.request.urlopen(req, timeout=5) as resp:
                profile = json.loads(resp.read().decode("utf-8"))
        else:
            qs = urllib.parse.urlencode(
                {"fields": "id,name,email", "access_token": payload.accessToken}
            )
            with urllib.request.urlopen(f"https://graph.facebook.com/me?{qs}", timeout=5) as resp:
                profile = json.loads(resp.read().decode("utf-8"))
    except Exception:
        _record_auth_failure(ip)
        raise HTTPException(status_code=401, detail=f"{prov.title()} token verification failed.")

    email = (profile.get("email") or "").lower()
    name = profile.get("name") or f"{prov.title()} Operator"
    op_id = email.split("@")[0] if email else f"{prov}-{profile.get('sub') or profile.get('id') or 'op'}"

    user = {
        "operatorId": op_id,
        "name": name,
        "email": email,
        "role": "Cryo-Analyst",
        "clearance": "Level 2 • OAuth Verified",
    }
    _clear_auth_failures(ip)
    _set_session_cookie(response, user)
    return {"status": "success", "user": _public_user(user)}


@app.get("/api/auth/me")
def auth_me(iceberg_session: Optional[str] = Cookie(default=None)):
    session = _decode_session_token(iceberg_session)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated.")
    return {"authenticated": True, "user": session}


@app.post("/api/auth/logout")
def auth_logout(response: Response):
    response.delete_cookie(key=SESSION_COOKIE_NAME, path="/")
    return {"status": "logged_out"}


# ---------------------------------------------------------------------------
# Physics Simulator Route
# ---------------------------------------------------------------------------
@app.post("/api/physics/simulate")
def run_physics_simulation(payload: PhysicsSimulationRequest, request: Request):
    _enforce_rate_limit(_client_ip(request), "physics")
    return simulate_iceberg_physics(**payload.model_dump())


@app.get("/api/icebergs/{iceberg_id}/metrics")
def get_iceberg_physics_metrics(iceberg_id: str):
    ib = next((item for item in ICEBERGS_DB if item["id"].lower() == iceberg_id.lower()), None)
    if not ib:
        raise HTTPException(status_code=404, detail="Iceberg not found.")
    freeboard = ib.get("metrics", {}).get("freeboard_m", 45.0)
    return calculate_iceberg_metrics(area_km2=ib["area_km2"], freeboard_m=freeboard)


# ---------------------------------------------------------------------------
# Polar Station Permits Portal Routes
# ---------------------------------------------------------------------------
@app.get("/api/permits")
def list_permits():
    return {"permits": PERMITS_DB}


@app.post("/api/permits", status_code=status.HTTP_201_CREATED)
def submit_permit(payload: PermitCreateRequest, request: Request):
    _enforce_rate_limit(_client_ip(request), "permits")
    reference = payload.reference or f"PRM-{secrets.randbelow(900000) + 100000}"
    record = {
        **payload.model_dump(),
        "reference": reference,
        "issuedAt": datetime.now(timezone.utc).isoformat(),
        "status": "SUBMITTED FOR CLEARANCE",
    }
    PERMITS_DB.insert(0, record)
    return {"status": "created", "permit": record}


@app.delete("/api/permits/{reference}")
def withdraw_permit(reference: str):
    global PERMITS_DB
    before = len(PERMITS_DB)
    PERMITS_DB = [p for p in PERMITS_DB if p.get("reference") != reference]
    if len(PERMITS_DB) == before:
        raise HTTPException(status_code=404, detail="Permit not found.")
    return {"status": "withdrawn", "reference": reference}