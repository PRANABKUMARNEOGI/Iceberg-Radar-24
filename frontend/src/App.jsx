import React, { useState, useEffect, useCallback } from 'react';
import Login from './Login';
import MapView from './MapView';
import GlobeView, { DEFAULT_ICEBERGS as GLOBE_DEFAULT_ICEBERGS, RESEARCH_STATIONS } from './GlobeView';
import Dashboard from './Dashboard';
import {
  User,
  Search,
  Menu,
  Play,
  X,
  Settings,
  CloudSun,
  Filter,
  Radio,
  Award,
  ChevronDown,
  Route,
  LogOut,
  LayoutDashboard,
  Globe,
  Map as MapIcon,
  RotateCw,
  Cloud,
  Sparkles,
  Tag,
} from 'lucide-react';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000';
const USE_BACKEND_AUTH = import.meta.env.VITE_USE_BACKEND_AUTH === 'true';

export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(
    () => localStorage.getItem('isAuthenticated') === 'true'
  );
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [currentView, setCurrentView] = useState('map'); // 'map' or 'dashboard'
  const [viewMode, setViewMode] = useState('globe'); // 'globe' (3D) or 'map' (2D)
  const [icebergs, setIcebergs] = useState(GLOBE_DEFAULT_ICEBERGS);
  const [activeIceberg, setActiveIceberg] = useState(GLOBE_DEFAULT_ICEBERGS[0]);
  const [activeStation, setActiveStation] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showVideo, setShowVideo] = useState(true);
  const [showTrack, setShowTrack] = useState(true);
  const [isSheetOpen, setIsSheetOpen] = useState(false);

  // 3D Globe controls
  const [globeAutoRotate, setGlobeAutoRotate] = useState(false);
  const [globeShowClouds, setGlobeShowClouds] = useState(true);
  const [globeShowAtmosphere, setGlobeShowAtmosphere] = useState(true);
  const [globeShowLabels, setGlobeShowLabels] = useState(true);
  const [cameraTarget, setCameraTarget] = useState({ lat: -72, lng: -45, distance: 215 });

  const fetchIcebergs = useCallback(async (query = '') => {
    try {
      const res = await fetch(
        `${API_BASE}/api/icebergs${query ? `?query=${encodeURIComponent(query)}` : ''}`
      );
      if (!res.ok) throw new Error('Failed to fetch icebergs');
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        setIcebergs(data);
        setActiveIceberg((prev) =>
          prev && data.some((d) => d.id === prev.id) ? prev : data[0]
        );
      } else if (query) {
        setIcebergs([]);
      }
    } catch {
      // Fallback to local defaults when offline/dev server is down
      const q = query.trim().toLowerCase();
      const filtered = q
        ? GLOBE_DEFAULT_ICEBERGS.filter(
            (ib) =>
              ib.id.toLowerCase().includes(q) ||
              ib.name.toLowerCase().includes(q) ||
              ib.region.toLowerCase().includes(q)
          )
        : GLOBE_DEFAULT_ICEBERGS;
      setIcebergs(filtered);
      if (filtered.length > 0) {
        setActiveIceberg((prev) =>
          prev && filtered.some((d) => d.id === prev.id) ? prev : filtered[0]
        );
      }
    }
  }, []);

  useEffect(() => {
    fetchIcebergs();
  }, [fetchIcebergs]);

  const handleSearchChange = (e) => {
    const q = e.target.value;
    setSearchQuery(q);
    fetchIcebergs(q);
  };

  const handleSelectIceberg = (ib) => {
    if (!ib) return;
    setActiveStation(null);
    setActiveIceberg(ib);
    setIsSheetOpen(true);
    setCameraTarget({ lat: ib.lat, lng: ib.lng, distance: 185 });
  };

  const handleSelectStation = (st) => {
    if (!st) return;
    setActiveStation(st);
    setIsSheetOpen(false);
    setCameraTarget({ lat: st.lat, lng: st.lng, distance: 175 });
  };

  const handleLogout = async () => {
    localStorage.removeItem('isAuthenticated');
    localStorage.removeItem('operatorSession');
    setIsAuthenticated(false);
    if (USE_BACKEND_AUTH) {
      try {
        await fetch(`${API_BASE}/api/auth/logout`, {
          method: 'POST',
          credentials: 'include',
        });
      } catch {
        // ignore network errors on logout
      }
    }
  };

  // IF USER IS IN DASHBOARD VIEW
  if (currentView === 'dashboard') {
    return (
      <Dashboard
        onBack={(station) => {
          setCurrentView('map');
          if (station?.lat != null && station?.lng != null) {
            setViewMode('globe');
            handleSelectStation(station);
          }
        }}
        icebergs={icebergs}
      />
    );
  }

  const activeGlobeItem = activeStation
    ? { kind: 'station', id: activeStation.id }
    : activeIceberg
    ? { kind: 'iceberg', id: activeIceberg.id }
    : null;

  return (
    <div className="w-screen h-screen relative flex flex-col bg-slate-950 font-sans overflow-hidden select-none">
      {/* 1. TOP HEADER BAR */}
      <header className="absolute top-2 left-2 right-2 z-[2000] flex items-center justify-between gap-2 pointer-events-none">
        <div className="flex items-center gap-2 pointer-events-auto">
          {!isAuthenticated ? (
            <button
              onClick={() => setShowLoginModal(true)}
              className="flex flex-col items-center justify-center px-2.5 py-1.5 text-white bg-slate-900/90 hover:bg-slate-800 rounded-xl border border-slate-700/80 shadow-lg min-w-[50px] cursor-pointer"
            >
              <User className="w-4 h-4 text-white" />
              <span className="text-[9px] font-bold tracking-tight uppercase leading-tight mt-0.5">
                LOG IN
              </span>
            </button>
          ) : (
            <div className="flex gap-2">
              <button
                onClick={() => setCurrentView('dashboard')}
                className="flex items-center gap-1.5 px-3 py-1.5 text-cyan-400 bg-slate-900/90 hover:bg-slate-800 rounded-xl border border-cyan-500/50 shadow-lg text-xs font-bold cursor-pointer transition-all"
              >
                <LayoutDashboard className="w-4 h-4" /> DASHBOARD
              </button>
              <button
                onClick={handleLogout}
                title="Log out"
                className="flex flex-col items-center justify-center px-2.5 py-1.5 text-rose-400 bg-slate-900/90 hover:bg-slate-800 rounded-xl border border-rose-500/50 shadow-lg min-w-[40px] cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* 3D GLOBE / 2D MAP TOGGLE */}
          <div className="flex items-center bg-slate-900/90 border border-slate-700/80 rounded-xl p-0.5 shadow-lg">
            <button
              type="button"
              onClick={() => setViewMode('globe')}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                viewMode === 'globe'
                  ? 'bg-cyan-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">3D Globe</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('map')}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                viewMode === 'map'
                  ? 'bg-cyan-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">2D Map</span>
            </button>
          </div>
        </div>

        {/* SEARCH BAR WITH BRANDING */}
        <div className="flex-1 bg-white rounded-full px-3 py-1.5 flex items-center gap-2 shadow-2xl max-w-md pointer-events-auto">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <div className="flex items-center gap-1 w-full">
            <Radio className="w-4 h-4 text-cyan-600 shrink-0 animate-pulse" />
            <span className="font-black text-slate-900 text-xs tracking-tight hidden sm:inline">
              icebergradar24
            </span>
            <input
              type="text"
              value={searchQuery}
              onChange={handleSearchChange}
              placeholder="Search Iceberg ID..."
              className="w-full bg-transparent text-xs text-slate-800 placeholder-slate-400 focus:outline-none ml-1 font-mono"
            />
          </div>
        </div>

        <button
          onClick={() => setCurrentView('dashboard')}
          title="Open Portal"
          className="p-2.5 text-slate-300 bg-slate-900/90 hover:bg-slate-800 rounded-xl border border-slate-700/80 shadow-lg cursor-pointer pointer-events-auto"
        >
          <Menu className="w-5 h-5" />
        </button>
      </header>

      {/* 2. FLOATING VIDEO PREVIEW BOX */}
      {showVideo && activeIceberg?.video_url && (
        <div className="absolute top-16 right-2 z-[2000] w-60 sm:w-64 rounded-xl overflow-hidden bg-slate-900/90 border border-slate-700/80 shadow-2xl">
          <div className="relative aspect-video bg-black flex items-center justify-center">
            <video
              src={activeIceberg.video_url}
              autoPlay
              loop
              muted
              playsInline
              className="w-full h-full object-cover"
            />
            <div className="absolute top-1.5 left-2 right-2 flex justify-between items-center bg-black/60 backdrop-blur-md px-2 py-1 rounded">
              <span className="text-[10px] text-white truncate font-medium">
                {activeIceberg.video_title || activeIceberg.name}
              </span>
              <button
                onClick={() => setShowVideo(false)}
                className="text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="w-8 h-8 rounded-full bg-white/20 backdrop-blur-sm flex items-center justify-center">
                <Play className="w-4 h-4 text-white fill-white ml-0.5" />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. MAP OR 3D GLOBE LAYER */}
      {viewMode === 'globe' ? (
        <GlobeView
          icebergs={icebergs}
          stations={RESEARCH_STATIONS}
          activeItem={activeGlobeItem}
          onSelectIceberg={handleSelectIceberg}
          onSelectStation={handleSelectStation}
          showTrack={showTrack}
          showClouds={globeShowClouds}
          showAtmosphere={globeShowAtmosphere}
          showLabels={globeShowLabels}
          autoRotate={globeAutoRotate}
          cameraTarget={cameraTarget}
        />
      ) : (
        <MapView
          icebergs={icebergs}
          activeIceberg={activeIceberg}
          onSelectIceberg={handleSelectIceberg}
          showTrack={showTrack}
        />
      )}

      {/* 3D GLOBE QUICK LAYER CONTROLS */}
      {viewMode === 'globe' && (
        <div className="absolute left-3 top-16 z-[2000] flex flex-col gap-1.5 bg-slate-900/85 backdrop-blur-md border border-slate-700/80 rounded-xl p-1.5 shadow-xl">
          <button
            type="button"
            onClick={() => setGlobeAutoRotate((p) => !p)}
            title="Toggle Auto-Rotate"
            className={`p-2 rounded-lg text-xs cursor-pointer transition ${
              globeAutoRotate ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400 hover:text-white'
            }`}
          >
            <RotateCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setGlobeShowClouds((p) => !p)}
            title="Toggle Cloud Layer"
            className={`p-2 rounded-lg text-xs cursor-pointer transition ${
              globeShowClouds ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Cloud className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setGlobeShowAtmosphere((p) => !p)}
            title="Toggle Atmosphere Glow"
            className={`p-2 rounded-lg text-xs cursor-pointer transition ${
              globeShowAtmosphere
                ? 'bg-cyan-500/20 text-cyan-300'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Sparkles className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setGlobeShowLabels((p) => !p)}
            title="Toggle Surface Labels"
            className={`p-2 rounded-lg text-xs cursor-pointer transition ${
              globeShowLabels ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Tag className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setShowTrack((p) => !p)}
            title="Toggle Drift Arcs"
            className={`p-2 rounded-lg text-xs cursor-pointer transition ${
              showTrack ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Route className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* STATION POPUP ON 3D GLOBE */}
      {viewMode === 'globe' && activeStation && (
        <div className="absolute bottom-20 left-3 z-[2500] max-w-xs bg-slate-900/95 backdrop-blur-md border border-rose-500/40 rounded-2xl p-4 text-white shadow-2xl space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-[10px] font-mono uppercase text-rose-400 font-bold">
                {activeStation.operator} • {activeStation.country}
              </span>
              <h3 className="text-sm font-bold text-white">{activeStation.name}</h3>
            </div>
            <button
              onClick={() => setActiveStation(null)}
              className="text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-xs text-slate-300">{activeStation.focus}</p>
          <div className="grid grid-cols-2 gap-2 text-[10px] font-mono pt-1">
            <div className="bg-slate-950 px-2 py-1.5 rounded-lg border border-slate-800">
              <span className="text-slate-500 block">CREW</span>
              <span className="text-white font-bold">{activeStation.crew}</span>
            </div>
            <div className="bg-slate-950 px-2 py-1.5 rounded-lg border border-slate-800">
              <span className="text-slate-500 block">ELEVATION</span>
              <span className="text-cyan-300 font-bold">{activeStation.elevation_m} m</span>
            </div>
          </div>
        </div>
      )}

      {/* 4. FLOATING ACTION BUTTONS (Globe mode) */}
      {viewMode === 'globe' && (
        <>
          <div className="absolute right-3 bottom-24 z-[2000] flex flex-col gap-2">
            <button
              onClick={() => setIsSheetOpen((p) => !p)}
              title="Target Telemetry"
              className="p-2.5 rounded-full bg-cyan-600 text-white shadow-xl hover:bg-cyan-500 cursor-pointer"
            >
              <Radio className="w-5 h-5" />
            </button>
            <button
              onClick={() =>
                isAuthenticated ? setCurrentView('dashboard') : setShowLoginModal(true)
              }
              title="Open Telemetry & Simulator Portal"
              className="p-2.5 rounded-full bg-emerald-600 text-white shadow-xl hover:bg-emerald-500 cursor-pointer"
            >
              <Award className="w-5 h-5" />
            </button>
          </div>

          {/* 5. FLOATING BANNER */}
          <div className="absolute bottom-16 left-1/2 -translate-x-1/2 z-[2000] w-auto">
            <button
              onClick={() =>
                isAuthenticated ? setCurrentView('dashboard') : setShowLoginModal(true)
              }
              className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-5 py-2 rounded-full shadow-2xl flex items-center gap-2 text-xs cursor-pointer"
            >
              <span>{isAuthenticated ? 'Pro Telemetry & Simulator' : 'Sign In for Full Portal'}</span>
            </button>
          </div>

          {/* 6. BOTTOM NAVIGATION BAR */}
          <nav className="absolute bottom-0 left-0 right-0 z-[2000] bg-slate-900/95 border-t border-slate-800 px-6 py-1.5 flex justify-around items-center text-slate-400">
            <button
              onClick={() => setCameraTarget({ lat: -76, lng: 0, distance: 215 })}
              className="flex flex-col items-center gap-0.5 hover:text-white cursor-pointer"
            >
              <Settings className="w-5 h-5" />
              <span className="text-[10px]">Recenter Pole</span>
            </button>
            <button
              onClick={() => setGlobeShowClouds((p) => !p)}
              className="flex flex-col items-center gap-0.5 hover:text-white cursor-pointer"
            >
              <CloudSun className="w-5 h-5" />
              <span className="text-[10px]">Cloud Layer</span>
            </button>
            <button
              onClick={() => setIsSheetOpen((p) => !p)}
              className="flex flex-col items-center gap-0.5 hover:text-white cursor-pointer"
            >
              <Filter className="w-5 h-5" />
              <span className="text-[10px]">Telemetry</span>
            </button>
          </nav>
        </>
      )}

      {/* 7. EXPANDABLE TELEMETRY SHEET */}
      {activeIceberg && isSheetOpen && (
        <div className="absolute bottom-14 left-0 right-0 z-[3000] bg-slate-900/95 border-t border-cyan-500/40 rounded-t-3xl p-4 text-white space-y-3 max-h-[60vh] overflow-y-auto shadow-2xl">
          <div className="flex justify-between items-center border-b border-slate-800 pb-2">
            <div>
              <h3 className="text-sm font-bold text-cyan-400">{activeIceberg.name}</h3>
              <p className="text-[10px] text-slate-400">{activeIceberg.region}</p>
            </div>
            <button
              onClick={() => setIsSheetOpen(false)}
              className="text-slate-400 hover:text-white cursor-pointer"
            >
              <ChevronDown className="w-5 h-5" />
            </button>
          </div>

          <button
            onClick={() => setShowTrack(!showTrack)}
            className="w-full py-2 rounded-xl bg-slate-800 border border-cyan-500/30 text-cyan-300 text-xs flex items-center justify-center gap-2 font-bold cursor-pointer"
          >
            <Route className="w-4 h-4" /> {showTrack ? 'Hide Drift Path' : 'Show Drift Path'}
          </button>

          <div className="grid grid-cols-2 gap-2 text-xs font-mono">
            <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800">
              <span className="text-[9px] text-slate-400">AREA</span>
              <div className="font-bold text-white">{activeIceberg.area_km2} km²</div>
            </div>
            <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800">
              <span className="text-[9px] text-slate-400">DRIFT SPEED</span>
              <div className="font-bold text-emerald-400">{activeIceberg.speed_kts} kts</div>
            </div>
            <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800">
              <span className="text-[9px] text-slate-400">EST. VOLUME</span>
              <div className="font-bold text-cyan-300">
                {activeIceberg.metrics?.volume_km3 || 'N/A'} km³
              </div>
            </div>
            <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800">
              <span className="text-[9px] text-slate-400">SEA LEVEL IMPACT</span>
              <div className="font-bold text-cyan-400">
                +{activeIceberg.metrics?.slr_microns || 0} µm
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 8. LOGIN MODAL OVERLAY */}
      {showLoginModal && (
        <Login
          onClose={() => setShowLoginModal(false)}
          onSuccess={() => {
            setIsAuthenticated(true);
            setShowLoginModal(false);
            setCurrentView('dashboard');
          }}
        />
      )}
    </div>
  );
}