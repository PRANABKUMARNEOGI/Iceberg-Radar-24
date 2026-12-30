import React, { useState, useEffect, useRef, useMemo } from 'react';
import * as THREE from 'three';
import jsPDF from 'jspdf';
import {
  ArrowLeft,
  Radar,
  Activity,
  Compass,
  Layers,
  AlertTriangle,
  ShieldCheck,
  MapPin,
  Box,
  Flame,
  Camera,
  BookOpen,
  ChevronRight,
  Sparkles,
  Fish,
  X,
  CheckCircle2,
  Clock,
  Star,
  MessageSquare,
  ThumbsUp,
  Building2,
  FileCheck2,
  Download,
  Pause,
  Play,
  Search,
  RotateCcw,
  ExternalLink,
  Menu,
  Trash2,
  ClipboardList,
  SlidersHorizontal,
  Atom,
} from 'lucide-react';
import AiVoiceAssistant from './AiVoiceAssistant';
import ResearchStationsView from './ResearchStationsView';
import PhysicsSimulatorView from './PhysicsSimulatorView';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000';

// --- FALLBACK IMAGE & UTILITIES ---
const FALLBACK_POLAR_IMAGE =
  'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=1200&q=80';

const formatCoord = (lat, lng) => {
  const latNum = Number(lat ?? 0);
  const lngNum = Number(lng ?? 0);
  const latDir = latNum >= 0 ? 'N' : 'S';
  const lngDir = lngNum >= 0 ? 'E' : 'W';
  return `${Math.abs(latNum).toFixed(4)}° ${latDir}, ${Math.abs(lngNum).toFixed(4)}° ${lngDir}`;
};

const haversineNM = (lat1, lon1, lat2, lon2) => {
  const toRad = (d) => (d * Math.PI) / 180;
  const R_NM = 3440.065;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(R_NM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
};

const handleImageError = (e) => {
  e.currentTarget.onerror = null;
  e.currentTarget.src = FALLBACK_POLAR_IMAGE;
};

const STORAGE_KEY_PERMITS = 'cryosphere_submitted_permits_v1';

const loadStoredPermits = () => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_PERMITS);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

// --- PDF GENERATOR FOR RESEARCH STATION PERMITS ---
function generatePermitPDF(record) {
  const doc = new jsPDF();

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 210, 42, 'F');

  doc.setFillColor(6, 182, 212);
  doc.rect(0, 42, 210, 2, 'F');

  doc.setTextColor(6, 182, 212);
  doc.setFontSize(18);
  doc.setFont('helvetica', 'bold');
  doc.text('ANTARCTIC FIELD RESEARCH PERMIT', 15, 19);

  doc.setTextColor(226, 232, 240);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`PERMIT REF: #${record.reference}`, 15, 29);
  doc.text(`ISSUED: ${new Date(record.issuedAt).toLocaleDateString()}`, 140, 29);
  doc.text(`SECTOR: ${record.category}`, 15, 36);
  doc.text(`STATUS: ${record.status}`, 140, 36);

  // Permit Title Section
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(15);
  doc.setFont('helvetica', 'bold');
  const titleLines = doc.splitTextToSize(record.title, 180);
  doc.text(titleLines, 15, 56);

  const afterTitleY = 56 + titleLines.length * 7;
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(`${record.station}  •  ${record.duration}  •  Access Hub: ${record.departs}`, 15, afterTitleY);

  doc.setDrawColor(203, 213, 225);
  doc.line(15, afterTitleY + 5, 195, afterTitleY + 5);

  // Researcher & Mission Details
  let y = afterTitleY + 15;
  const rows = [
    ['Lead Researcher', record.applicantName],
    ['Institutional Email', record.email],
    ['Institution / Agency', record.institution],
    ['Field Role', record.role],
    ['Deployment Start', record.startDate],
    ['Team Size', `${record.teamSize} personnel`],
    ['Grant / Clearance ID', record.clearanceCode || 'Pending Assignment'],
    ['Support Tier', record.supportTier],
  ];

  rows.forEach(([label, value]) => {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 41, 59);
    doc.setFontSize(10);
    doc.text(`${label}:`, 15, y);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(String(value || 'N/A'), 72, y);
    y += 8;
  });

  // Equipment Allocation
  y += 4;
  doc.setDrawColor(203, 213, 225);
  doc.line(15, y, 195, y);
  y += 10;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(8, 145, 178);
  doc.text('REQUESTED FIELD EQUIPMENT & LOGISTICS', 15, y);
  y += 7;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  const equipmentText =
    record.equipment.length > 0 ? record.equipment.join('  •  ') : 'Standard Station Allocation';
  const eqLines = doc.splitTextToSize(equipmentText, 180);
  doc.text(eqLines, 15, y);
  y += eqLines.length * 6 + 6;

  // Mission Phases
  if (Array.isArray(record.itinerary) && record.itinerary.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(8, 145, 178);
    doc.text('FIELD DEPLOYMENT PHASES', 15, y);
    y += 8;

    record.itinerary.forEach((step) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      doc.text(`${step.day}: ${step.title}`, 15, y);
      y += 5;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      const detailLines = doc.splitTextToSize(step.details, 175);
      doc.text(detailLines, 19, y);
      y += detailLines.length * 4.5 + 4;
    });
  }

  // Footer
  doc.setDrawColor(203, 213, 225);
  doc.line(15, 270, 195, 270);
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'This provisional field permit is subject to Antarctic Treaty Environmental Protocol & station weather clearance.',
    15,
    277
  );
  doc.text('Cryosphere Telemetry & Expedition Portal — Research Operations', 15, 283);

  doc.save(`Field_Permit_${record.reference}.pdf`);
}

// --- REUSABLE MODAL SHELL (ESCAPE + BACKDROP CLOSE) ---
function ModalShell({ onClose, maxWidth = 'max-w-lg', children }) {
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`bg-slate-900 border border-cyan-500/30 rounded-2xl ${maxWidth} w-full p-6 relative shadow-2xl shadow-cyan-950/40 max-h-[90vh] overflow-y-auto`}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close modal"
          className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-white rounded-lg bg-slate-800 hover:bg-slate-700 transition cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
        {children}
      </div>
    </div>
  );
}

// --- STATION PERMIT MODAL ---
const EQUIPMENT_OPTIONS = [
  'GPR Radar Array',
  'Ice Core Drill',
  'Satellite Uplink Kit',
  'Zodiac Berth',
  'Cold-Weather ECW Kit',
  'Helo Sling Support',
];

function StationPermitModal({ isOpen, onClose, permit, onSubmitPermit }) {
  const defaultDate = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().split('T')[0];
  }, []);

  const [applicantName, setApplicantName] = useState('');
  const [email, setEmail] = useState('');
  const [institution, setInstitution] = useState('');
  const [role, setRole] = useState('Glaciologist');
  const [startDate, setStartDate] = useState(defaultDate);
  const [teamSize, setTeamSize] = useState(2);
  const [clearanceCode, setClearanceCode] = useState('');
  const [equipment, setEquipment] = useState(['Cold-Weather ECW Kit', 'Satellite Uplink Kit']);
  const [protocolAccepted, setProtocolAccepted] = useState(false);
  const [error, setError] = useState('');
  const [submittedRecord, setSubmittedRecord] = useState(null);

  if (!isOpen || !permit) return null;

  const toggleEquipment = (item) => {
    setEquipment((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]
    );
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!applicantName.trim() || !email.trim() || !institution.trim()) {
      setError('Please complete Lead Researcher Name, Institutional Email, and Institution.');
      return;
    }
    if (!protocolAccepted) {
      setError('You must acknowledge Antarctic Treaty environmental & field safety protocols.');
      return;
    }

    const reference = `PRM-${Math.floor(100000 + Math.random() * 900000)}`;
    const record = {
      reference,
      issuedAt: new Date().toISOString(),
      status: 'SUBMITTED FOR CLEARANCE',
      permitId: permit.id,
      category: permit.category,
      station: permit.station,
      title: permit.title,
      duration: permit.duration,
      departs: permit.departs,
      accessType: permit.accessType,
      supportTier: permit.supportTier,
      itinerary: permit.itinerary || [],
      applicantName: applicantName.trim(),
      email: email.trim(),
      institution: institution.trim(),
      role,
      startDate,
      teamSize: Number(teamSize),
      clearanceCode: clearanceCode.trim(),
      equipment,
    };

    setError('');
    setSubmittedRecord(record);
    onSubmitPermit?.(record);
    generatePermitPDF(record);
  };

  return (
    <ModalShell onClose={onClose} maxWidth="max-w-2xl">
      {submittedRecord ? (
        <div className="space-y-5 py-2">
          <div className="flex flex-col items-center text-center gap-2">
            <div className="p-3 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-400">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h3 className="text-xl font-bold text-white">Field Permit Request Submitted</h3>
            <p className="text-xs text-slate-400 max-w-md">
              Your permit packet has been logged and your PDF pass has been downloaded automatically.
            </p>
          </div>

          <div className="bg-slate-950/80 border border-cyan-500/30 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <span className="text-[10px] uppercase text-slate-500 font-bold">Permit Reference</span>
              <div className="font-mono font-bold text-cyan-400 text-sm">#{submittedRecord.reference}</div>
            </div>
            <div>
              <span className="text-[10px] uppercase text-slate-500 font-bold">Station</span>
              <div className="font-semibold text-white">{submittedRecord.station}</div>
            </div>
            <div>
              <span className="text-[10px] uppercase text-slate-500 font-bold">Lead Researcher</span>
              <div className="text-slate-200">{submittedRecord.applicantName} ({submittedRecord.role})</div>
            </div>
            <div>
              <span className="text-[10px] uppercase text-slate-500 font-bold">Deployment Window</span>
              <div className="text-slate-200">{submittedRecord.startDate} • {submittedRecord.duration}</div>
            </div>
            <div className="sm:col-span-2">
              <span className="text-[10px] uppercase text-slate-500 font-bold">Requested Logistics</span>
              <div className="text-slate-300 mt-0.5">
                {submittedRecord.equipment.length > 0
                  ? submittedRecord.equipment.join(', ')
                  : 'Standard Station Allocation'}
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={() => generatePermitPDF(submittedRecord)}
              className="flex-1 py-2.5 px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <Download className="w-4 h-4" /> Re-download Permit PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="py-2.5 px-5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs border border-slate-700 transition cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="pr-8">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase text-cyan-400 bg-cyan-500/10 border border-cyan-500/30 px-2 py-0.5 rounded-md">
              <ShieldCheck className="w-3 h-3" /> {permit.category}
            </span>
            <h3 className="text-lg font-bold text-white mt-2">{permit.title}</h3>
            <p className="text-xs text-slate-400 mt-1">
              {permit.station} • {permit.duration} • Hub: {permit.departs}
            </p>
          </div>

          {/* Deployment Phases */}
          {Array.isArray(permit.itinerary) && permit.itinerary.length > 0 && (
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-400">
                Operational Phase Schedule
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {permit.itinerary.map((step, idx) => (
                  <div key={idx} className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                    <div className="text-[10px] font-mono text-emerald-400">{step.day}</div>
                    <div className="text-[11px] font-bold text-white mt-0.5">{step.title}</div>
                    <div className="text-[10px] text-slate-400 mt-1 leading-snug">{step.details}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Researcher Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[10px] text-slate-400 font-bold uppercase">
                Lead Researcher Name *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Dr. Maya Lin"
                value={applicantName}
                onChange={(e) => {
                  setError('');
                  setApplicantName(e.target.value);
                }}
                className="w-full mt-1 px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div>
              <label className="text-[10px] text-slate-400 font-bold uppercase">
                Institutional Email *
              </label>
              <input
                type="email"
                required
                placeholder="researcher@institute.org"
                value={email}
                onChange={(e) => {
                  setError('');
                  setEmail(e.target.value);
                }}
                className="w-full mt-1 px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div>
              <label className="text-[10px] text-slate-400 font-bold uppercase">
                Institution / Agency *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Polar Research Institute"
                value={institution}
                onChange={(e) => {
                  setError('');
                  setInstitution(e.target.value);
                }}
                className="w-full mt-1 px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div>
              <label className="text-[10px] text-slate-400 font-bold uppercase">Field Role</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="w-full mt-1 px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-cyan-500"
              >
                <option value="Glaciologist">Glaciologist</option>
                <option value="Radar Engineer">Radar Engineer</option>
                <option value="Marine Biologist">Marine Biologist</option>
                <option value="Atmospheric Physicist">Atmospheric Physicist</option>
                <option value="Station Logistics Lead">Station Logistics Lead</option>
              </select>
            </div>

            <div>
              <label className="text-[10px] text-slate-400 font-bold uppercase">
                Preferred Start Date
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full mt-1 px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-slate-400 font-bold uppercase">Team Size</label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={teamSize}
                  onChange={(e) => setTeamSize(e.target.value)}
                  className="w-full mt-1 px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 font-bold uppercase">Grant / ID</label>
                <input
                  type="text"
                  placeholder="Optional"
                  value={clearanceCode}
                  onChange={(e) => setClearanceCode(e.target.value)}
                  className="w-full mt-1 px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>
          </div>

          {/* Equipment Checklist */}
          <div className="space-y-1.5">
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Requested Equipment & Station Support ({permit.supportTier})
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {EQUIPMENT_OPTIONS.map((item) => {
                const selected = equipment.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggleEquipment(item)}
                    className={`px-2.5 py-2 text-[11px] font-medium rounded-lg border text-left transition cursor-pointer ${
                      selected
                        ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                        : 'bg-slate-950 border-slate-700 text-slate-400 hover:text-slate-200 hover:border-slate-600'
                    }`}
                  >
                    {selected ? '✓ ' : '+ '}
                    {item}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Safety Compliance */}
          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-950/70 border border-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={protocolAccepted}
              onChange={(e) => {
                setError('');
                setProtocolAccepted(e.target.checked);
              }}
              className="mt-0.5 accent-cyan-500"
            />
            <span className="text-[11px] text-slate-300 leading-snug">
              I confirm this deployment complies with the{' '}
              <strong className="text-white">Antarctic Treaty Environmental Protocol</strong>,
              station biosecurity guidelines, and mandatory cold-weather safety certification.
            </span>
          </label>

          {error && (
            <div className="text-xs text-rose-400 bg-rose-950/40 border border-rose-500/40 px-3 py-2 rounded-lg">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-bold uppercase flex items-center gap-2 transition cursor-pointer"
            >
              <FileCheck2 className="w-4 h-4" /> Submit Permit & Export PDF
            </button>
          </div>
        </form>
      )}
    </ModalShell>
  );
}

// --- SUPPORTING CARDS ---
const FloraFaunaCard = ({ item, onClick }) => (
  <div
    onClick={onClick}
    className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden hover:border-cyan-500/50 transition-all cursor-pointer group flex flex-col justify-between"
  >
    <div>
      <div className="h-44 overflow-hidden relative bg-slate-950">
        <img
          src={item.image}
          alt={item.name}
          onError={handleImageError}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
        />
        <div className="absolute top-3 left-3 bg-slate-950/80 backdrop-blur-md px-2.5 py-1 rounded-lg border border-cyan-500/30 text-[10px] font-mono text-cyan-300">
          {item.category}
        </div>
      </div>
      <div className="p-4">
        <h3 className="text-base font-bold text-white group-hover:text-cyan-300 transition-colors">
          {item.name}
        </h3>
        <p className="text-xs italic text-cyan-500/80 mb-2">{item.latinName}</p>
        <p className="text-xs text-slate-400 line-clamp-2">{item.summary}</p>
      </div>
    </div>
    <div className="p-4 pt-0">
      <button
        type="button"
        className="w-full py-2 bg-slate-800 hover:bg-slate-700 text-cyan-400 text-xs font-bold rounded-xl transition-all border border-cyan-500/20 cursor-pointer"
      >
        View Species Profile
      </button>
    </div>
  </div>
);

const CryoAiAssistantCard = ({ onOpen }) => (
  <div className="bg-slate-900/80 border border-cyan-500/30 rounded-2xl p-4 flex items-center justify-between gap-3">
    <div className="flex items-center gap-3">
      <div className="p-2.5 bg-cyan-500/20 text-cyan-400 rounded-xl shrink-0">
        <Sparkles className="w-5 h-5 animate-pulse" />
      </div>
      <div>
        <h4 className="text-xs font-bold text-white">Cryo-AI Polar Assistant</h4>
        <p className="text-[10px] text-slate-400">
          Ask real-time questions about Antarctic climate, permits & species
        </p>
      </div>
    </div>
    <button
      type="button"
      onClick={onOpen}
      className="px-3 py-1.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold rounded-xl transition-all shrink-0 cursor-pointer"
    >
      Voice Query
    </button>
  </div>
);

// --- INLINE SVG SPEED SPARKLINE ---
function DriftSparkline({ values = [] }) {
  if (values.length < 2) {
    return (
      <div className="text-[10px] text-slate-500 font-mono">
        Collecting live drift samples...
      </div>
    );
  }
  const width = 220;
  const height = 42;
  const min = Math.min(...values) - 0.2;
  const max = Math.max(...values) + 0.2;
  const range = max - min || 1;
  const points = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * width;
      const y = height - ((v - min) / range) * height;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-11 overflow-visible"
      aria-label="Recent drift speed trend"
    >
      <polyline
        fill="none"
        stroke="rgb(52, 211, 153)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
}

// --- ENHANCED 3D ICEBERG MODEL (ORBIT DRAG + CLEAN DISPOSAL) ---
function Iceberg3DViewer({ peakHeight = 52, keelDepth = 240, icebergId = 'A-76A' }) {
  const mountRef = useRef(null);
  const [autoRotate, setAutoRotate] = useState(true);
  const autoRotateRef = useRef(true);
  const rotationRef = useRef({ y: 0.4, x: 0.14 });
  const dragRef = useRef({ active: false, lastX: 0, lastY: 0 });

  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const getSize = () => ({
      width: Math.max(container.clientWidth, 1),
      height: Math.max(container.clientHeight, 1),
    });

    const { width, height } = getSize();
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x020617);

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000);
    camera.position.set(0, 24, 165);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Lighting
    scene.add(new THREE.AmbientLight(0xffffff, 0.8));

    const sunLight = new THREE.DirectionalLight(0x38bdf8, 1.9);
    sunLight.position.set(60, 95, 65);
    scene.add(sunLight);

    const deepOceanLight = new THREE.DirectionalLight(0x0284c7, 1.6);
    deepOceanLight.position.set(-60, -90, -60);
    scene.add(deepOceanLight);

    // Water Grid
    const waterGeo = new THREE.PlaneGeometry(230, 230, 26, 26);
    const waterMat = new THREE.MeshBasicMaterial({
      color: 0x0284c7,
      wireframe: true,
      transparent: true,
      opacity: 0.25,
    });
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.rotation.x = -Math.PI / 2;
    scene.add(waterMesh);

    // Dynamic Iceberg Mesh
    const pivot = new THREE.Group();
    scene.add(pivot);

    const scaleFactor = 0.25;
    const totalVisualHeight = Math.max((peakHeight + keelDepth) * scaleFactor, 20);
    const surfaceYOffset = peakHeight * scaleFactor - totalVisualHeight / 2;

    const cylinderGeo = new THREE.CylinderGeometry(22, 14, totalVisualHeight, 28, 32);
    const pos = cylinderGeo.attributes.position;
    const safeId = String(icebergId || 'A-76A');
    const seed = safeId.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);

    for (let i = 0; i < pos.count; i++) {
      let vx = pos.getX(i);
      let vy = pos.getY(i);
      let vz = pos.getZ(i);

      const normalizedY = (vy + totalVisualHeight / 2) / totalVisualHeight;

      if (normalizedY < 0.8) {
        const keelBulge = Math.sin(normalizedY * Math.PI) * 12;
        const noisyX = Math.sin(vy * 0.15 + seed) * 4;
        const noisyZ = Math.cos(vy * 0.15 + seed) * 4;
        vx += (vx > 0 ? 1 : -1) * keelBulge + noisyX;
        vz += (vz > 0 ? 1 : -1) * keelBulge + noisyZ;
      } else {
        const topRuggedness = (Math.sin(vx * 0.4 + seed) + Math.cos(vz * 0.4)) * 3;
        vy += topRuggedness;
      }

      pos.setX(i, vx);
      pos.setY(i, vy);
      pos.setZ(i, vz);
    }
    cylinderGeo.computeVertexNormals();

    const icebergMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      roughness: 0.22,
      metalness: 0.1,
      flatShading: true,
      transparent: true,
      opacity: 0.93,
    });

    const icebergMesh = new THREE.Mesh(cylinderGeo, icebergMat);
    icebergMesh.position.y = surfaceYOffset;
    pivot.add(icebergMesh);

    const wireGeo = new THREE.WireframeGeometry(cylinderGeo);
    const wireMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.24,
    });
    icebergMesh.add(new THREE.LineSegments(wireGeo, wireMat));

    // Pointer Drag Orbit
    const dom = renderer.domElement;
    dom.style.cursor = 'grab';

    const onPointerDown = (e) => {
      dragRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
      dom.style.cursor = 'grabbing';
    };
    const onPointerMove = (e) => {
      if (!dragRef.current.active) return;
      const dx = e.clientX - dragRef.current.lastX;
      const dy = e.clientY - dragRef.current.lastY;
      rotationRef.current.y += dx * 0.01;
      rotationRef.current.x = Math.max(-0.55, Math.min(0.65, rotationRef.current.x + dy * 0.008));
      dragRef.current.lastX = e.clientX;
      dragRef.current.lastY = e.clientY;
    };
    const onPointerUp = () => {
      dragRef.current.active = false;
      dom.style.cursor = 'grab';
    };

    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    let animationFrameId;
    const animate = () => {
      animationFrameId = requestAnimationFrame(animate);
      if (autoRotateRef.current && !dragRef.current.active) {
        rotationRef.current.y += 0.0035;
      }
      pivot.rotation.y = rotationRef.current.y;
      pivot.rotation.x = rotationRef.current.x;
      waterMesh.rotation.z += 0.0007;
      renderer.render(scene, camera);
    };
    animate();

    const resizeObserver = new ResizeObserver(() => {
      const size = getSize();
      camera.aspect = size.width / size.height;
      camera.updateProjectionMatrix();
      renderer.setSize(size.width, size.height);
    });
    resizeObserver.observe(container);

    return () => {
      cancelAnimationFrame(animationFrameId);
      resizeObserver.disconnect();
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      waterGeo.dispose();
      waterMat.dispose();
      cylinderGeo.dispose();
      icebergMat.dispose();
      wireGeo.dispose();
      wireMat.dispose();
      renderer.dispose();
      if (container) container.innerHTML = '';
    };
  }, [peakHeight, keelDepth, icebergId]);

  return (
    <div className="relative w-full h-72 sm:h-80 rounded-xl overflow-hidden border border-cyan-500/30 bg-slate-950">
      <div ref={mountRef} className="w-full h-full touch-none" />

      <div className="absolute top-3 left-3 bg-slate-900/80 backdrop-blur-md px-2.5 py-1 rounded-lg border border-cyan-500/40 text-[10px] font-mono text-cyan-300 flex items-center gap-1.5">
        <Box className="w-3.5 h-3.5 text-cyan-400" />
        <span>DYNAMIC BATHYMETRY • DRAG TO ORBIT</span>
      </div>

      <div className="absolute top-3 right-3 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setAutoRotate((prev) => !prev)}
          title={autoRotate ? 'Pause rotation' : 'Resume rotation'}
          className="p-1.5 rounded-lg bg-slate-900/85 border border-cyan-500/30 text-cyan-300 hover:bg-slate-800 transition cursor-pointer"
        >
          {autoRotate ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          onClick={() => {
            rotationRef.current = { y: 0.4, x: 0.14 };
          }}
          title="Reset camera angle"
          className="p-1.5 rounded-lg bg-slate-900/85 border border-cyan-500/30 text-cyan-300 hover:bg-slate-800 transition cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="absolute top-12 right-3 bg-emerald-950/80 backdrop-blur-md border border-emerald-500/50 p-2 rounded-lg text-emerald-400 font-mono text-[10px]">
        <div className="font-bold">▲ HIGHEST PINNACLE</div>
        <div className="text-white text-xs font-black">
          +{peakHeight} m <span className="text-[9px] text-slate-400">(Freeboard)</span>
        </div>
      </div>

      <div className="absolute bottom-3 right-3 bg-rose-950/80 backdrop-blur-md border border-rose-500/50 p-2 rounded-lg text-rose-400 font-mono text-[10px]">
        <div className="font-bold">▼ DEEPEST DRAFT KEEL</div>
        <div className="text-white text-xs font-black">
          -{keelDepth} m <span className="text-[9px] text-slate-400">(Subsurface)</span>
        </div>
      </div>

      <div className="absolute top-1/2 left-3 -translate-y-1/2 bg-cyan-950/80 border border-cyan-500/50 px-2 py-0.5 rounded text-[9px] font-mono text-cyan-400">
        WATERLINE (0m)
      </div>
    </div>
  );
}

// --- STATIC DATA ---
const DEFAULT_ICEBERGS = [
  {
    id: 'a76a',
    name: 'Iceberg A-76A',
    lat: -65.25,
    lng: -64.1,
    speed_kts: 1.4,
    area_km2: 3200,
    freeboard_m: 52,
    draft_m: 240,
    volume_km3: 112.4,
    slr_microns: 58.2,
  },
  {
    id: 'd28a',
    name: 'Iceberg D-28A',
    lat: -68.4,
    lng: -60.2,
    speed_kts: 0.9,
    area_km2: 1450,
    freeboard_m: 41,
    draft_m: 195,
    volume_km3: 64.8,
    slr_microns: 31.6,
  },
];

const COASTAL_SETTLEMENTS = [
  { name: 'Ushuaia', country: 'Argentina', lat: -54.8019, lng: -68.303 },
  { name: 'Puerto Williams', country: 'Chile', lat: -54.9333, lng: -67.6167 },
  { name: 'Stanley', country: 'Falkland Islands', lat: -51.6977, lng: -57.8517 },
];

const STATION_PERMITS = [
  {
    id: 'mcmurdo-radar-deploy',
    agency: 'USAP',
    category: 'USAP • Ross Sea Sector',
    station: 'McMurdo Station',
    title: 'McMurdo Ice Core & Radar Deployment',
    duration: '14 Days Field Window',
    departs: 'Christchurch, NZ (C-17 Airlift)',
    accessType: 'Clearance Required',
    supportTier: 'Helo + GPR Rack Allocation',
    image:
      'https://images.unsplash.com/photo-1517411032315-54ef2cb783bb?auto=format&fit=crop&w=1200&q=80',
    summary:
      'Request field clearance, helicopter sling support, and ground-penetrating radar (GPR) equipment for Ross Ice Shelf transect surveys.',
    itinerary: [
      {
        day: 'Phase 1',
        title: 'Cold-Weather Survival & Safety Cert',
        details: 'Mandatory ECW gear issue and Happy Camper field orientation at McMurdo.',
      },
      {
        day: 'Phase 2',
        title: 'Ross Ice Shelf GPR Deployment',
        details: 'Calibrate ice-thickness radar units and establish automated telemetry beacons.',
      },
      {
        day: 'Phase 3',
        title: 'Sample Handoff & Data Sync',
        details: 'Transfer ice-core logs and upload raw SAR verification packets.',
      },
    ],
  },
  {
    id: 'rothera-marine-rotation',
    agency: 'BAS',
    category: 'BAS • Antarctic Peninsula',
    station: 'Rothera Research Station',
    title: 'Rothera Marine & Glaciology Rotation',
    duration: '10 Days Berth Slot',
    departs: 'Punta Arenas, Chile (Dash-7)',
    accessType: 'Institutional Grant',
    supportTier: 'Zodiac Hydrographic Survey',
    image:
      'https://images.unsplash.com/photo-1483728642387-6c3bdd6c93e5?auto=format&fit=crop&w=1200&q=80',
    summary:
      'Apply for a seasonal research berth, marine lab bench space, and Zodiac hydrographic survey slot along Adelaide Island.',
    itinerary: [
      {
        day: 'Phase 1',
        title: 'Adelaide Island Arrival & Lab Briefing',
        details: 'Biosecurity check, marine operations briefing, and lab bench assignment.',
      },
      {
        day: 'Phase 2',
        title: 'Fjord Conductivity & Drift Survey',
        details: 'Small-boat CTD casts and sea-ice calving acoustic monitoring.',
      },
      {
        day: 'Phase 3',
        title: 'Debrief & Uplink Archive',
        details: 'Export bathymetry datasets to the central Cryosphere Radar pipeline.',
      },
    ],
  },
  {
    id: 'bharati-maitri-uplink',
    agency: 'NCPOR',
    category: 'NCPOR • East Antarctica',
    station: 'Bharati & Maitri Stations',
    title: 'Bharati / Maitri Polar Telemetry Outpost',
    duration: '21 Days Mission Slot',
    departs: 'Cape Town, ZA (IL-76 / Ice-Class)',
    accessType: 'MoES / NCPOR Access',
    supportTier: 'Satellite Uplink & Lab Bay',
    image:
      'https://images.unsplash.com/photo-1516571748831-5d81767bfa88?auto=format&fit=crop&w=1200&q=80',
    summary:
      'Request Indian Antarctic Programme station access, Schirmacher Oasis weather station maintenance, and satellite ground-station uplink.',
    itinerary: [
      {
        day: 'Phase 1',
        title: 'Station Check-In & Antenna Allocation',
        details: 'Assign L/X-band uplink windows and verify power-backup buses.',
      },
      {
        day: 'Phase 2',
        title: 'Larsemann Hills & Oasis Telemetry',
        details: 'Inspect autonomous glacier drift sensors and calibrate AWS nodes.',
      },
      {
        day: 'Phase 3',
        title: 'Mission Sign-Off & Telemetry Export',
        details: 'Submit final calibration report and archive continuous station feed.',
      },
    ],
  },
];

const FLORA_FAUNA_DATA = [
  {
    id: 'emperor-penguin',
    name: 'Emperor Penguin',
    latinName: 'Aptenodytes forsteri',
    category: 'Fauna (Avian)',
    group: 'fauna',
    image:
      'https://images.unsplash.com/photo-1598439210625-5067c578f3f6?auto=format&fit=crop&w=800&q=80',
    summary: 'Endures winter blizzards on pack ice to breed at -50°C.',
    habitat: 'Fast ice attached to Antarctic coastline',
    population: 'approx. 595,000 adult individuals',
    diet: 'Antarctic krill, silverfish, and squid',
    adaptation:
      'Four layers of dense scale-like feathers and reciprocal heat-exchange circulatory system in flippers.',
    facts: [
      'The tallest and heaviest of all living penguin species.',
      'Males incubate single eggs on top of their feet for 65+ consecutive winter days without eating.',
      'Can dive to depths of up to 564 meters (1,850 ft) for over 20 minutes.',
    ],
  },
  {
    id: 'weddell-seal',
    name: 'Weddell Seal',
    latinName: 'Leptonychotes weddellii',
    category: 'Fauna (Mammal)',
    group: 'fauna',
    image:
      'https://images.unsplash.com/photo-1544551763-46a013bb70d5?auto=format&fit=crop&w=800&q=80',
    summary: 'Deep-diving mammal capable of diving 600m under ice shelves.',
    habitat: 'Fast ice and coastal ice packs of Antarctica',
    population: 'approx. 800,000',
    diet: 'Dissostichus mawsoni (Antarctic toothfish), cephalopods, and krill',
    adaptation:
      'Uses specialized incisor and canine teeth to saw breathing holes through thick sea ice.',
    facts: [
      'Has the southernmost distribution of any mammal on Earth.',
      'Can remain underwater for up to 80 minutes by collapsing its lungs and storing oxygen in muscle tissue.',
      'Communicates using complex trills, buzzes, and chirps underwater that sound like sci-fi sound effects.',
    ],
  },
  {
    id: 'antarctic-krill',
    name: 'Antarctic Krill',
    latinName: 'Euphausia superba',
    category: 'Fauna (Crustacean)',
    group: 'fauna',
    image:
      'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=800&q=80',
    summary: 'Total biomass > 400M tons; underpins all polar ocean food webs.',
    habitat: 'Southern Ocean surface layer down to 350 meters',
    population: 'Estimated 500 trillion individuals',
    diet: 'Microscopic phytoplankton and ice algae',
    adaptation: 'Can shrink in size and undergo "starvation rejuvenation" during dark polar winters.',
    facts: [
      'Forms massive swarming schools spanning kilometers with densities of 30,000 individuals per cubic meter.',
      'Emits bioluminescent light from specialized organs located near its eyes and legs.',
      'The cornerstone organism supporting whales, seals, penguins, and seabirds in the Southern Ocean.',
    ],
  },
  {
    id: 'antarctic-hairgrass',
    name: 'Antarctic Hairgrass',
    latinName: 'Deschampsia antarctica',
    category: 'Flora (Vascular Plant)',
    group: 'flora',
    image:
      'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=800&q=80',
    summary: 'One of only two native vascular flowering plant species in Antarctica.',
    habitat: 'Exposed rocky slopes of Antarctic Peninsula and South Shetland Islands',
    population: 'Expanding rapidly due to warming coastal summers',
    diet: 'Photosynthesis with high UV-resistance mechanisms',
    adaptation:
      'Synthesizes specialized antifreeze proteins that prevent ice crystals from damaging cell walls.',
    facts: [
      'Survives freezing temperatures down to -30°C while maintaining photosynthesis capability at 0°C.',
      'Thrives in nitrogen-rich soils surrounding penguin colonies.',
      'Serves as a key indicator plant for climate monitoring along the peninsula.',
    ],
  },
];

const PLACES_DATA = [
  {
    id: 'lemaire-channel',
    name: 'Lemaire Channel ("Kodak Gap")',
    coordinates: "65°04'S 63°57'W",
    category: 'Glacial Passage',
    image:
      'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=800&q=80',
    description:
      'A narrow 11-km passage flanked by sheer 700m ice cliffs and towering glaciers.',
    highlights: [
      'Floating icebergs',
      'Humpback whale pods',
      'Crabeater seal ice-floe resting sites',
    ],
    bestTime: 'December - February',
    safetyRating: 'High Ice Hazard - Requires Icebreaker Escort',
    formoredetails: 'https://en.wikipedia.org/wiki/Lemaire_Channel',
  },
  {
    id: 'deception-island',
    name: 'Deception Island Caldera',
    coordinates: "62°57'S 60°38'W",
    category: 'Active Volcanic Caldera',
    image:
      'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=800&q=80',
    description:
      'A ring-shaped active volcanic island featuring natural geothermal black sand beaches.',
    highlights: [
      'Whalers Bay historical ruins',
      'Geothermal thermal springs',
      'Chinstrap penguin colonies',
    ],
    bestTime: 'November - March',
    safetyRating: 'Volcanic & Seismic Monitoring Active',
  },
  {
    id: 'paradise-harbour',
    name: 'Paradise Harbour & Almirante Brown',
    coordinates: "64°53'S 62°52'W",
    category: 'Glacial Bay',
    image:
      'https://images.unsplash.com/photo-1517411032315-54ef2cb783bb?auto=format&fit=crop&w=800&q=80',
    description:
      'Serene bay framed by reflection-like waters and calvings from colossal tidewater glaciers.',
    highlights: [
      'Zodiac survey routes among blue icebergs',
      'Argentine research base vantage point',
      'Snow petrel nesting sites',
    ],
    bestTime: 'December - January',
    safetyRating: 'Stable Anchorage & Low Wind Shelter',
  },
];

const SCIENTISTS_DATA = [
  {
    id: 'james-ross',
    name: 'Dr. James Clark Ross',
    years: '1800 - 1862',
    station: 'McMurdo Station Area & Ross Dependency',
    image:
      'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=600&q=80',
    research: 'Discovered the Ross Sea, Great Ice Barrier (Ross Ice Shelf), and Mount Erebus.',
    contribution:
      'Pioneered early magnetic surveys and charted coastlines where the US established McMurdo Base (1955).',
    timeline: [
      '1839: Departed HMS Erebus & Terror',
      '1841: Charted Ross Ice Shelf edge',
      '1842: Reached farthest south record',
    ],
  },
  {
    id: 'joseph-farman',
    name: 'Dr. Joseph Farman & BAS Team',
    years: '1985 Scientific Breakthrough',
    station: 'Halley Research Station (British Antarctic Survey)',
    image:
      'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=600&q=80',
    research: 'Discovered the Antarctic Ozone Hole using atmospheric spectrometer measurements.',
    contribution:
      'Transformed Halley Station into a world-pivotal observatory, directly inspiring the Montreal Protocol.',
    timeline: [
      '1957: Dobson spectrophotometer installed',
      '1982: 40% depletion detected',
      '1985: Landmark Nature paper published',
    ],
  },
  {
    id: 'douglas-mawson',
    name: 'Dr. Douglas Mawson',
    years: '1882 - 1958',
    station: 'Mawson Station (Australian Antarctic Division)',
    image:
      'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=600&q=80',
    research: 'Geological mapping, meteorology, and magnetic poles discovery in East Antarctica.',
    contribution:
      'Led the Australasian Expedition; Cape Denison huts formed the baseline for Mawson Station (1954).',
    timeline: [
      '1911: Australasian Expedition launch',
      '1912: Far Eastern Sledging Party',
      '1954: Mawson Station established',
    ],
  },
];

const INITIAL_REVIEWS = [
  {
    id: 1,
    author: 'Captain Eleanor Vance',
    rating: 5,
    date: '2026-09-14',
    type: 'Field Ops',
    badge: 'Verified Researcher',
    title: 'Unbelievable 3D topography accuracy for keel clearance!',
    comment:
      'The 3D keel depth telemetry matched our sonar readings in Paradise Harbour almost perfectly. Coordinated our station supply run cleanly around tabular icebergs.',
    likes: 24,
  },
  {
    id: 2,
    author: 'Dr. Marcus Thorne',
    rating: 5,
    date: '2026-08-28',
    type: 'Portal App',
    badge: 'Glaciology Researcher',
    title: 'Crucial tool for tracking drift trajectories & permits',
    comment:
      'Having real-time sea level rise microns, mass volume calculations, and downloadable station field permits in one portal made our mission prep seamless.',
    likes: 19,
  },
  {
    id: 3,
    author: 'Sophia & Liam Martinez',
    rating: 5,
    date: '2026-08-02',
    type: 'Permits',
    badge: 'Field Survey Team',
    title: 'Fast permit packet generation and accurate Lemaire data',
    comment:
      'The automated field permit PDF covered every logistics checkbox for our BAS berth rotation. Wildlife observations along the peninsula matched the reference guide.',
    likes: 31,
  },
];

const NAV_MENU_ITEMS = [
  { id: 'telemetry', label: 'Telemetry & 3D Topography', icon: Activity, desc: 'Real-time radar & 3D keel depth' },
  { id: 'physics', label: 'Physics & Drift Simulator', icon: Atom, desc: 'Hydrostatics, Ekman drift & melt' },
  { id: 'stations', label: 'Antarctic Research Stations', icon: Building2, desc: 'Outpost locations, operators & purpose' },
  { id: 'permits', label: 'Station Supply & Permits', icon: ShieldCheck, desc: 'Field berths, GPR & uplink' },
  { id: 'history', label: 'History & Scientists', icon: BookOpen, desc: 'Explorers, research & stations' },
  { id: 'flora_fauna', label: 'Flora & Fauna of Antarctica', icon: Fish, desc: 'Penguins, seals & polar plants' },
  { id: 'places', label: 'Places & Landmarks', icon: Camera, desc: 'Glacial bays, calderas & channels' },
  { id: 'reviews', label: 'Field & App Reviews', icon: Star, desc: 'Ratings & researcher feedback' },
  { id: 'carbon', label: 'Lifetime Carbon Footprint', icon: Flame, desc: 'Calculate your glacial ice impact' },
];

// --- MAIN DASHBOARD COMPONENT ---
export default function Dashboard({ onBack, icebergs = [] }) {
  const [activeMenu, setActiveMenu] = useState('telemetry');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Live telemetry state
  const [liveIcebergs, setLiveIcebergs] = useState(() =>
    icebergs.length > 0 ? icebergs : DEFAULT_ICEBERGS
  );
  const [selectedIcebergId, setSelectedIcebergId] = useState(
    () => (icebergs.length > 0 ? icebergs[0].id : DEFAULT_ICEBERGS[0].id)
  );
  const [targetSearch, setTargetSearch] = useState('');
  const [liveFeedActive, setLiveFeedActive] = useState(true);
  const [speedHistory, setSpeedHistory] = useState({});
  const [lastUpdated, setLastUpdated] = useState(() => new Date());

  // Sync incoming icebergs prop updates
  useEffect(() => {
    if (icebergs.length > 0) {
      setLiveIcebergs(icebergs);
      setSelectedIcebergId((prev) =>
        icebergs.some((ib) => ib.id === prev) ? prev : icebergs[0].id
      );
    }
  }, [icebergs]);

  // Live drift simulation loop
  useEffect(() => {
    if (!liveFeedActive) return undefined;
    const interval = setInterval(() => {
      setLiveIcebergs((prev) => {
        const updated = prev.map((ib) => {
          const nextSpeed = Number(
            Math.max(0.3, Math.min(3.5, (ib.speed_kts ?? 1.2) + (Math.random() - 0.5) * 0.4)).toFixed(1)
          );
          return {
            ...ib,
            lat: Number((ib.lat + (Math.random() - 0.5) * 0.02).toFixed(4)),
            lng: Number((ib.lng + (Math.random() - 0.5) * 0.03).toFixed(4)),
            speed_kts: nextSpeed,
          };
        });

        setSpeedHistory((hist) => {
          const next = { ...hist };
          updated.forEach((ib) => {
            const arr = next[ib.id] ? [...next[ib.id], ib.speed_kts] : [ib.speed_kts];
            next[ib.id] = arr.slice(-16);
          });
          return next;
        });

        return updated;
      });
      setLastUpdated(new Date());
    }, 4000);
    return () => clearInterval(interval);
  }, [liveFeedActive]);

  const selectedIceberg = useMemo(
    () => liveIcebergs.find((ib) => ib.id === selectedIcebergId) || liveIcebergs[0] || null,
    [liveIcebergs, selectedIcebergId]
  );

  const filteredIcebergs = useMemo(() => {
    const q = targetSearch.trim().toLowerCase();
    if (!q) return liveIcebergs;
    return liveIcebergs.filter(
      (ib) => ib.name.toLowerCase().includes(q) || String(ib.id).toLowerCase().includes(q)
    );
  }, [liveIcebergs, targetSearch]);

  // Permits state (persisted locally)
  const [permitAgencyFilter, setPermitAgencyFilter] = useState('ALL');
  const [selectedPermit, setSelectedPermit] = useState(null);
  const [submittedPermits, setSubmittedPermits] = useState(loadStoredPermits);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY_PERMITS, JSON.stringify(submittedPermits));
    } catch {
      // ignore storage errors
    }
  }, [submittedPermits]);

  const filteredPermits = useMemo(() => {
    if (permitAgencyFilter === 'ALL') return STATION_PERMITS;
    return STATION_PERMITS.filter((p) => p.agency === permitAgencyFilter);
  }, [permitAgencyFilter]);

  const handlePermitSubmitted = async (record) => {
    setSubmittedPermits((prev) => [record, ...prev]);
    try {
      await fetch(`${API_BASE}/api/permits`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(record),
      });
    } catch {
      // localStorage already persisted the record if backend is offline
    }
  };

  const handleRemovePermit = async (reference) => {
    setSubmittedPermits((prev) => prev.filter((p) => p.reference !== reference));
    try {
      await fetch(`${API_BASE}/api/permits/${encodeURIComponent(reference)}`, {
        method: 'DELETE',
      });
    } catch {
      // ignore offline delete error
    }
  };

  // Detail & assistant modals
  const [selectedFloraFauna, setSelectedFloraFauna] = useState(null);
  const [floraFilter, setFloraFilter] = useState('all');
  const [selectedPlace, setSelectedPlace] = useState(null);
  const [selectedScientist, setSelectedScientist] = useState(null);
  const [isAssistantOpen, setIsAssistantOpen] = useState(false);

  // Reviews state
  const [reviewsList, setReviewsList] = useState(INITIAL_REVIEWS);
  const [likedReviewIds, setLikedReviewIds] = useState({});
  const [reviewCategory, setReviewCategory] = useState('all');
  const [newReviewAuthor, setNewReviewAuthor] = useState('');
  const [newReviewText, setNewReviewText] = useState('');
  const [newReviewRating, setNewReviewRating] = useState(5);
  const [newReviewType, setNewReviewType] = useState('Field Ops');
  const [reviewError, setReviewError] = useState('');

  // Carbon Calculator State
  const [age, setAge] = useState(25);
  const [flightsPerYear, setFlightsPerYear] = useState(2);
  const [carKmPerYear, setCarKmPerYear] = useState(10000);

  // Derived Telemetry Metrics
  const currentPeakHeight =
    selectedIceberg?.metrics?.freeboard_m || selectedIceberg?.freeboard_m || 48;
  const currentKeelDepth =
    selectedIceberg?.metrics?.draft_m || selectedIceberg?.draft_m || 220;
  const currentVolume =
    selectedIceberg?.metrics?.volume_km3 || selectedIceberg?.volume_km3 || 112.4;
  const currentSLR =
    selectedIceberg?.metrics?.slr_microns || selectedIceberg?.slr_microns || 58.2;

  const nearestSettlements = useMemo(() => {
    if (!selectedIceberg) return [];
    const speedKts = Math.max(selectedIceberg.speed_kts || 1.0, 0.2);
    return COASTAL_SETTLEMENTS.map((town) => {
      const dist = haversineNM(selectedIceberg.lat, selectedIceberg.lng, town.lat, town.lng);
      const etaDays = Math.max(1, Math.round(dist / (speedKts * 24)));
      return { ...town, dist, etaDays };
    }).sort((a, b) => a.dist - b.dist);
  }, [selectedIceberg]);

  const exportTelemetryCSV = () => {
    if (!selectedIceberg) return;
    const headers = [
      'id',
      'name',
      'lat',
      'lng',
      'speed_kts',
      'area_km2',
      'freeboard_m',
      'draft_m',
      'volume_km3',
      'slr_microns',
      'exported_at',
    ];
    const row = [
      selectedIceberg.id,
      `"${selectedIceberg.name}"`,
      selectedIceberg.lat,
      selectedIceberg.lng,
      selectedIceberg.speed_kts,
      selectedIceberg.area_km2,
      currentPeakHeight,
      currentKeelDepth,
      currentVolume,
      currentSLR,
      new Date().toISOString(),
    ];
    const blob = new Blob([`${headers.join(',')}\n${row.join(',')}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `telemetry_${selectedIceberg.id}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // Carbon Calculations
  const annualFlightCO2 = flightsPerYear * 1.2;
  const annualCarCO2 = (carKmPerYear / 1000) * 0.19;
  const annualBaseCO2 = 4.5;
  const annualTotal = annualFlightCO2 + annualCarCO2 + annualBaseCO2;
  const lifetimeCO2 = Math.round(annualTotal * age);
  const iceMeltTons = Math.round(lifetimeCO2 * 3.0);
  const flightPct = Math.round((annualFlightCO2 / annualTotal) * 100);
  const carPct = Math.round((annualCarCO2 / annualTotal) * 100);
  const basePct = Math.max(0, 100 - flightPct - carPct);

  // Reviews helpers
  const averageRating = useMemo(() => {
    if (reviewsList.length === 0) return '0.0';
    const sum = reviewsList.reduce((acc, r) => acc + r.rating, 0);
    return (sum / reviewsList.length).toFixed(1);
  }, [reviewsList]);

  const filteredReviews = useMemo(() => {
    if (reviewCategory === 'all') return reviewsList;
    return reviewsList.filter((r) => r.type.toLowerCase() === reviewCategory.toLowerCase());
  }, [reviewsList, reviewCategory]);

  const handleToggleLike = (id) => {
    const alreadyLiked = Boolean(likedReviewIds[id]);
    setLikedReviewIds((prev) => ({ ...prev, [id]: !alreadyLiked }));
    setReviewsList((prev) =>
      prev.map((rev) =>
        rev.id === id ? { ...rev, likes: Math.max(0, rev.likes + (alreadyLiked ? -1 : 1)) } : rev
      )
    );
  };

  const handleAddReview = (e) => {
    e.preventDefault();
    if (!newReviewAuthor.trim() || !newReviewText.trim()) {
      setReviewError('Please enter both your name and review comments.');
      return;
    }

    const newEntry = {
      id: Date.now(),
      author: newReviewAuthor.trim(),
      rating: Number(newReviewRating),
      date: new Date().toISOString().split('T')[0],
      type: newReviewType,
      badge: 'Verified User',
      title: `${newReviewType} Feedback`,
      comment: newReviewText.trim(),
      likes: 0,
    };

    setReviewsList((prev) => [newEntry, ...prev]);
    setNewReviewAuthor('');
    setNewReviewText('');
    setNewReviewRating(5);
    setReviewError('');
  };

  const filteredFloraFauna = useMemo(() => {
    if (floraFilter === 'all') return FLORA_FAUNA_DATA;
    return FLORA_FAUNA_DATA.filter((item) => item.group === floraFilter);
  }, [floraFilter]);

  const selectMenu = (id) => {
    setActiveMenu(id);
    setMobileMenuOpen(false);
  };

  return (
    <div className="w-screen h-screen bg-slate-950 text-white flex flex-col overflow-hidden font-sans">
      {/* HEADER */}
      <header className="px-4 sm:px-6 py-3.5 bg-slate-900/95 border-b border-cyan-500/30 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label="Toggle navigation"
            className="lg:hidden p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-400 border border-cyan-500/20 cursor-pointer"
          >
            <Menu className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => onBack?.()}
            className="flex items-center gap-2 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 rounded-xl text-cyan-400 text-xs font-bold transition-all border border-cyan-500/20 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Live Map View</span>
          </button>

          <div className="flex items-center gap-2">
            <Radar className="w-5 h-5 text-cyan-400 animate-pulse shrink-0" />
            <span className="font-black tracking-wider text-xs sm:text-sm text-cyan-400 uppercase truncate">
              Cryosphere Telemetry &amp; Permit Portal
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setLiveFeedActive((prev) => !prev)}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-mono text-slate-200 transition cursor-pointer"
          >
            {liveFeedActive ? (
              <>
                <Pause className="w-3 h-3 text-cyan-400" /> Live Feed
              </>
            ) : (
              <>
                <Play className="w-3 h-3 text-amber-400" /> Paused
              </>
            )}
          </button>

          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 text-[11px] font-bold">
            <span
              className={`w-2 h-2 rounded-full bg-emerald-400 ${liveFeedActive ? 'animate-ping' : ''}`}
            />
            <span className="hidden md:inline">SYSTEM ONLINE</span>
            <span className="font-mono text-[10px] text-emerald-300/80 hidden xl:inline">
              • {lastUpdated.toLocaleTimeString()}
            </span>
          </span>
        </div>
      </header>

      {/* MAIN LAYOUT */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* MOBILE SIDEBAR BACKDROP */}
        {mobileMenuOpen && (
          <div
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-slate-950/70 z-30 lg:hidden"
          />
        )}

        {/* LEFT COLUMN: NAVIGATION & TARGET SELECTOR */}
        <aside
          className={`${
            mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
          } fixed lg:static inset-y-0 left-0 z-40 w-80 bg-slate-900/95 lg:bg-slate-900/80 border-r border-slate-800 p-4 flex flex-col gap-3 shrink-0 overflow-y-auto transition-transform duration-200`}
        >
          <div className="text-[10px] font-bold text-slate-500 uppercase tracking-widest px-2 flex items-center justify-between">
            <span>Portal Control Options</span>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav className="space-y-1.5">
            {NAV_MENU_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeMenu === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectMenu(item.id)}
                  className={`w-full p-3 rounded-xl border text-left transition-all flex items-center justify-between cursor-pointer ${
                    isActive
                      ? 'bg-cyan-500/10 border-cyan-500 text-cyan-300'
                      : 'bg-slate-950/60 border-slate-800/80 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`p-2 rounded-lg shrink-0 ${
                        isActive ? 'bg-cyan-500 text-slate-950' : 'bg-slate-900 text-slate-400'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold leading-tight truncate flex items-center gap-1.5">
                        {item.label}
                        {item.id === 'permits' && submittedPermits.length > 0 && (
                          <span className="px-1.5 py-0.2 rounded-full bg-emerald-500/20 text-emerald-400 text-[9px] font-mono border border-emerald-500/40">
                            {submittedPermits.length}
                          </span>
                        )}
                      </div>
                      <div className="text-[9px] text-slate-500 mt-0.5 truncate">{item.desc}</div>
                    </div>
                  </div>
                  <ChevronRight
                    className={`w-4 h-4 shrink-0 transition-transform ${
                      isActive ? 'text-cyan-400 translate-x-1' : 'text-slate-600'
                    }`}
                  />
                </button>
              );
            })}
          </nav>

          {/* ICEBERG SELECTION LIST (TELEMETRY TAB) */}
          {activeMenu === 'telemetry' && (
            <div className="mt-3 pt-4 border-t border-slate-800/80 flex flex-col gap-2">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest px-1">
                Active Radar Targets ({filteredIcebergs.length})
              </span>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={targetSearch}
                  onChange={(e) => setTargetSearch(e.target.value)}
                  placeholder="Filter target ID or name..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {filteredIcebergs.map((ib) => {
                  const isSelected = selectedIceberg?.id === ib.id;
                  return (
                    <button
                      key={ib.id}
                      type="button"
                      onClick={() => setSelectedIcebergId(ib.id)}
                      className={`w-full text-left p-2.5 rounded-lg border text-xs cursor-pointer transition-all flex justify-between items-center ${
                        isSelected
                          ? 'bg-cyan-500/20 border-cyan-400 text-white font-bold'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <div className="min-w-0 pr-2">
                        <div className="text-cyan-300 truncate">{ib.name}</div>
                        <div className="text-[9px] text-slate-500 font-mono truncate">
                          {formatCoord(ib.lat, ib.lng)}
                        </div>
                      </div>
                      <span className="text-emerald-400 font-mono text-[10px] shrink-0">
                        {ib.speed_kts} kts
                      </span>
                    </button>
                  );
                })}
                {filteredIcebergs.length === 0 && (
                  <div className="text-[11px] text-slate-500 text-center py-3">
                    No matching radar targets.
                  </div>
                )}
              </div>
            </div>
          )}
        </aside>

        {/* RIGHT HAND SIDE MAIN CONTENT AREA */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-950">
          {/* PHYSICS SIMULATOR */}
          {activeMenu === 'physics' && <PhysicsSimulatorView />}

          {/* RESEARCH STATIONS */}
          {activeMenu === 'stations' && (
            <ResearchStationsView
              onLocateOnMap={(station) => {
                if (onBack) onBack(station);
              }}
            />
          )}

          {/* TELEMETRY & 3D MODEL */}
          {activeMenu === 'telemetry' && selectedIceberg && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2">
                    <Radar className="w-5 h-5 text-cyan-400" /> {selectedIceberg.name}
                  </h2>
                  <p className="text-xs font-mono text-slate-400 mt-0.5">
                    Live Position: {formatCoord(selectedIceberg.lat, selectedIceberg.lng)}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={exportTelemetryCSV}
                    className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-cyan-400" /> Export CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveMenu('permits')}
                    className="px-3 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" /> Request Field Permit
                  </button>
                </div>
              </div>

              {/* KPI CARDS */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="bg-slate-900/80 border border-cyan-500/30 p-3.5 rounded-2xl">
                  <span className="text-[10px] font-bold text-cyan-400 uppercase flex items-center gap-1">
                    <Activity className="w-3.5 h-3.5" /> Surface Area
                  </span>
                  <div className="text-xl font-mono font-black mt-1 text-white">
                    {selectedIceberg.area_km2}{' '}
                    <span className="text-xs text-slate-400 font-normal">km²</span>
                  </div>
                </div>

                <div className="bg-slate-900/80 border border-emerald-500/30 p-3.5 rounded-2xl">
                  <span className="text-[10px] font-bold text-emerald-400 uppercase flex items-center gap-1">
                    <Compass className="w-3.5 h-3.5" /> Drift Speed
                  </span>
                  <div className="text-xl font-mono font-black mt-1 text-emerald-400">
                    {selectedIceberg.speed_kts}{' '}
                    <span className="text-xs text-slate-400 font-normal">kts</span>
                  </div>
                </div>

                <div className="bg-slate-900/80 border border-cyan-500/30 p-3.5 rounded-2xl">
                  <span className="text-[10px] font-bold text-cyan-400 uppercase flex items-center gap-1">
                    <Layers className="w-3.5 h-3.5" /> Mass / Vol.
                  </span>
                  <div className="text-xl font-mono font-black mt-1 text-cyan-300">
                    {currentVolume}{' '}
                    <span className="text-xs text-slate-400 font-normal">km³</span>
                  </div>
                </div>

                <div className="bg-slate-900/80 border border-amber-500/30 p-3.5 rounded-2xl">
                  <span className="text-[10px] font-bold text-amber-400 uppercase flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" /> SLR Impact
                  </span>
                  <div className="text-xl font-mono font-black mt-1 text-amber-300">
                    +{currentSLR}{' '}
                    <span className="text-xs text-slate-400 font-normal">µm</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-12 gap-4">
                <div className="col-span-12 xl:col-span-7 bg-slate-900/60 border border-slate-800 rounded-2xl p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-cyan-400 uppercase tracking-wider flex items-center gap-2">
                      <Box className="w-4 h-4 text-cyan-400" /> 3D Keel &amp; Pinnacle Topography
                    </h3>
                    <span className="text-[10px] font-mono text-slate-400">
                      Ratio 1:{(currentKeelDepth / Math.max(currentPeakHeight, 1)).toFixed(1)} above/below
                    </span>
                  </div>
                  <Iceberg3DViewer
                    peakHeight={currentPeakHeight}
                    keelDepth={currentKeelDepth}
                    icebergId={selectedIceberg.id}
                  />
                  <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[10px] font-bold uppercase text-slate-400">
                        Live Drift Velocity Trend (kts)
                      </span>
                      <span className="text-[10px] font-mono text-emerald-400">
                        Current: {selectedIceberg.speed_kts} kts
                      </span>
                    </div>
                    <DriftSparkline values={speedHistory[selectedIceberg.id] || []} />
                  </div>
                </div>

                <div className="col-span-12 xl:col-span-5 bg-slate-900/60 border border-slate-800 rounded-2xl p-4 flex flex-col justify-between gap-3">
                  <div className="space-y-2.5 flex-1">
                    <h3 className="text-xs font-bold text-cyan-400 uppercase tracking-wider flex items-center gap-2">
                      <MapPin className="w-4 h-4 text-cyan-400" /> Nearest Coastal Settlements
                    </h3>

                    <div className="space-y-2">
                      {nearestSettlements.map((town) => (
                        <div
                          key={town.name}
                          className="p-3 bg-slate-950/80 border border-slate-800 rounded-xl flex items-center justify-between"
                        >
                          <div>
                            <div className="text-xs font-bold text-slate-200">{town.name}</div>
                            <div className="text-[10px] text-slate-400">{town.country}</div>
                          </div>
                          <div className="text-right font-mono">
                            <div className="text-xs font-bold text-cyan-400">{town.dist} NM</div>
                            <div className="text-[9px] text-amber-400">
                              Est. ETA: {town.etaDays} Days
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <CryoAiAssistantCard onOpen={() => setIsAssistantOpen(true)} />
                </div>
              </div>
            </div>
          )}

          {/* POLAR RESEARCH STATION PERMITS */}
          {activeMenu === 'permits' && (
            <div className="space-y-6">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold text-white flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-cyan-400" /> Polar Research Station Supply &amp; Field Permits
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Request deployment berths, GPR radar logistics, and satellite uplink clearance
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {['ALL', 'USAP', 'BAS', 'NCPOR'].map((agency) => (
                    <button
                      key={agency}
                      type="button"
                      onClick={() => setPermitAgencyFilter(agency)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        permitAgencyFilter === agency
                          ? 'bg-cyan-500 text-slate-950'
                          : 'bg-slate-900 text-slate-400 border border-slate-800 hover:bg-slate-800'
                      }`}
                    >
                      {agency === 'ALL' ? 'All Operators' : agency}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {filteredPermits.map((permit) => (
                  <div
                    key={permit.id}
                    className="bg-slate-900/80 border border-slate-800 hover:border-cyan-500/50 rounded-2xl overflow-hidden flex flex-col justify-between transition"
                  >
                    <div>
                      <div className="h-44 overflow-hidden relative bg-slate-950">
                        <img
                          src={permit.image}
                          alt={permit.station}
                          onError={handleImageError}
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute top-3 left-3 bg-slate-950/80 backdrop-blur-md px-2.5 py-1 rounded-lg border border-cyan-500/30 text-[10px] font-semibold text-cyan-300">
                          {permit.category}
                        </span>
                      </div>

                      <div className="p-4 space-y-2">
                        <h3 className="text-base font-bold text-white">{permit.title}</h3>
                        <p className="text-xs text-slate-400 line-clamp-2">{permit.summary}</p>
                        <div className="text-[11px] text-cyan-300/90 bg-cyan-950/40 border border-cyan-500/20 px-2.5 py-1.5 rounded-lg">
                          Support: {permit.supportTier}
                        </div>
                        <div className="flex items-center justify-between text-xs font-mono pt-2 border-t border-slate-800">
                          <span className="text-slate-400">
                            <Clock className="w-3.5 h-3.5 inline mr-1" />
                            {permit.duration}
                          </span>
                          <span className="text-emerald-400 font-bold">{permit.accessType}</span>
                        </div>
                      </div>
                    </div>

                    <div className="p-4 pt-0">
                      <button
                        type="button"
                        onClick={() => setSelectedPermit(permit)}
                        className="w-full py-2.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold text-xs uppercase cursor-pointer transition"
                      >
                        Request Field Permit
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* SUBMITTED PERMITS LEDGER */}
              <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <ClipboardList className="w-4 h-4 text-cyan-400" /> Submitted Field Permits ({submittedPermits.length})
                  </h3>
                  <span className="text-[10px] font-mono text-slate-500">Saved locally</span>
                </div>

                {submittedPermits.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3">
                    No field permits submitted yet. Select a research station card above to initiate a clearance request.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {submittedPermits.map((rec) => (
                      <div
                        key={rec.reference}
                        className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-bold text-cyan-400">
                              #{rec.reference}
                            </span>
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-semibold">
                              {rec.status}
                            </span>
                          </div>
                          <div className="text-xs font-bold text-white">{rec.title}</div>
                          <div className="text-[11px] text-slate-400">
                            {rec.applicantName} • {rec.institution} • Start: {rec.startDate} • Team: {rec.teamSize}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => generatePermitPDF(rec)}
                            className="px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-300 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" /> PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemovePermit(rec.reference)}
                            aria-label="Withdraw permit"
                            className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-950/60 border border-slate-800 hover:border-rose-500/40 text-slate-400 hover:text-rose-400 transition cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* HISTORY & SCIENTISTS */}
          {activeMenu === 'history' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-xl font-bold text-white flex items-center gap-2">
                  <BookOpen className="w-5 h-5 text-cyan-400" /> Historical Explorers &amp; Polar Scientists
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Pioneers who shaped our understanding of the icy continent.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {SCIENTISTS_DATA.map((sci) => (
                  <div
                    key={sci.id}
                    className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between space-y-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center gap-3">
                        <img
                          src={sci.image}
                          alt={sci.name}
                          onError={handleImageError}
                          className="w-12 h-12 rounded-full object-cover border border-cyan-500/40"
                        />
                        <div>
                          <h3 className="text-sm font-bold text-white">{sci.name}</h3>
                          <span className="text-[10px] font-mono text-cyan-400">{sci.years}</span>
                        </div>
                      </div>
                      <div className="text-xs text-amber-300 font-medium bg-amber-950/30 border border-amber-500/20 p-2 rounded-lg">
                        {sci.station}
                      </div>
                      <p className="text-xs text-slate-300">{sci.research}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedScientist(sci)}
                      className="w-full py-2 bg-slate-800 hover:bg-slate-700 text-cyan-400 text-xs font-bold rounded-xl transition-all border border-cyan-500/20 cursor-pointer"
                    >
                      Read Full Contribution
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* FLORA & FAUNA */}
          {activeMenu === 'flora_fauna' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-white flex items-center gap-2">
                    <Fish className="w-5 h-5 text-cyan-400" /> Unique Ecosystem: Antarctic Flora &amp; Fauna
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Discover species thriving in Earth&apos;s most extreme biome.
                  </p>
                </div>

                <div className="flex gap-2">
                  {['all', 'fauna', 'flora'].map((grp) => (
                    <button
                      key={grp}
                      type="button"
                      onClick={() => setFloraFilter(grp)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold capitalize transition cursor-pointer ${
                        floraFilter === grp
                          ? 'bg-cyan-500 text-slate-950'
                          : 'bg-slate-900 text-slate-400 border border-slate-800 hover:bg-slate-800'
                      }`}
                    >
                      {grp}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {filteredFloraFauna.map((item) => (
                  <FloraFaunaCard
                    key={item.id}
                    item={item}
                    onClick={() => setSelectedFloraFauna(item)}
                  />
                ))}
              </div>
            </div>
          )}

          {/* PLACES & LANDMARKS */}
          {activeMenu === 'places' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-xl font-bold text-white flex items-center gap-2">
                  <Camera className="w-5 h-5 text-cyan-400" /> Antarctic Landmarks &amp; Glacial Bays
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Survey corridors and iconic sites across the frozen continent.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {PLACES_DATA.map((place) => (
                  <div
                    key={place.id}
                    className="bg-slate-900/80 border border-slate-800 rounded-2xl overflow-hidden flex flex-col justify-between"
                  >
                    <div>
                      <div className="h-44 overflow-hidden relative bg-slate-950">
                        <img
                          src={place.image}
                          alt={place.name}
                          onError={handleImageError}
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute top-3 left-3 bg-slate-950/80 backdrop-blur-md px-2.5 py-1 rounded-lg border border-cyan-500/30 text-[10px] font-mono text-cyan-300">
                          {place.coordinates}
                        </span>
                      </div>
                      <div className="p-4 space-y-2">
                        <h3 className="text-base font-bold text-white">{place.name}</h3>
                        <p className="text-xs text-slate-400">{place.description}</p>
                      </div>
                    </div>
                    <div className="p-4 pt-0">
                      <button
                        type="button"
                        onClick={() => setSelectedPlace(place)}
                        className="w-full py-2 bg-slate-800 hover:bg-slate-700 text-cyan-400 text-xs font-bold rounded-xl transition-all border border-cyan-500/20 cursor-pointer"
                      >
                        Explore Location
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* REVIEWS */}
          {activeMenu === 'reviews' && (
            <div className="space-y-6">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold text-white flex items-center gap-2">
                    <Star className="w-5 h-5 text-amber-400 fill-amber-400" /> Field &amp; Portal Reviews
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Average Rating:{' '}
                    <span className="text-amber-300 font-bold font-mono">{averageRating} / 5.0</span>{' '}
                    ({reviewsList.length} verified entries)
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {['all', 'field ops', 'permits', 'portal app', 'wildlife'].map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setReviewCategory(cat)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold capitalize transition-all cursor-pointer ${
                        reviewCategory === cat
                          ? 'bg-cyan-500 text-slate-950'
                          : 'bg-slate-900 text-slate-400 border border-slate-800 hover:bg-slate-800'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 space-y-4">
                  {filteredReviews.map((rev) => {
                    const liked = Boolean(likedReviewIds[rev.id]);
                    return (
                      <div
                        key={rev.id}
                        className="bg-slate-900/80 border border-slate-800 p-4 rounded-2xl space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-white text-sm">{rev.author}</span>
                            <span className="text-[10px] bg-cyan-950 text-cyan-400 border border-cyan-500/30 px-2 py-0.5 rounded-full font-mono">
                              {rev.badge}
                            </span>
                            <span className="text-[10px] bg-slate-800 text-slate-300 px-2 py-0.5 rounded-full">
                              {rev.type}
                            </span>
                          </div>
                          <span className="text-xs text-slate-500 shrink-0">{rev.date}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          {[...Array(5)].map((_, i) => (
                            <Star
                              key={i}
                              className={`w-3.5 h-3.5 ${
                                i < rev.rating ? 'text-amber-400 fill-amber-400' : 'text-slate-700'
                              }`}
                            />
                          ))}
                        </div>
                        <h4 className="text-xs font-bold text-cyan-300">{rev.title}</h4>
                        <p className="text-xs text-slate-300 leading-relaxed">{rev.comment}</p>
                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() => handleToggleLike(rev.id)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium border transition cursor-pointer ${
                              liked
                                ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-300'
                                : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                            }`}
                          >
                            <ThumbsUp className="w-3 h-3" /> Helpful ({rev.likes})
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  {filteredReviews.length === 0 && (
                    <div className="p-6 text-center text-xs text-slate-500 bg-slate-900/50 border border-slate-800 rounded-2xl">
                      No reviews in this category yet.
                    </div>
                  )}
                </div>

                <form
                  onSubmit={handleAddReview}
                  className="bg-slate-900/80 border border-slate-800 p-4 rounded-2xl space-y-3 h-fit"
                >
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-cyan-400" /> Submit Review
                  </h3>
                  <div>
                    <label className="text-[10px] text-slate-400 font-bold uppercase">
                      Name / Title
                    </label>
                    <input
                      type="text"
                      value={newReviewAuthor}
                      onChange={(e) => {
                        setReviewError('');
                        setNewReviewAuthor(e.target.value);
                      }}
                      placeholder="e.g. Dr. Alex Mercer"
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white mt-1 focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-400 font-bold uppercase">
                      Category
                    </label>
                    <select
                      value={newReviewType}
                      onChange={(e) => setNewReviewType(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white mt-1 focus:outline-none focus:border-cyan-500"
                    >
                      <option value="Field Ops">Field Ops</option>
                      <option value="Permits">Permits</option>
                      <option value="Portal App">Portal App</option>
                      <option value="Wildlife">Wildlife</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-400 font-bold uppercase">
                      Rating
                    </label>
                    <select
                      value={newReviewRating}
                      onChange={(e) => setNewReviewRating(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white mt-1 focus:outline-none focus:border-cyan-500"
                    >
                      <option value={5}>5 Stars - Outstanding</option>
                      <option value={4}>4 Stars - Great</option>
                      <option value={3}>3 Stars - Average</option>
                      <option value={2}>2 Stars - Fair</option>
                      <option value={1}>1 Star - Needs Work</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-400 font-bold uppercase">
                      Review Comments
                    </label>
                    <textarea
                      rows={3}
                      value={newReviewText}
                      onChange={(e) => {
                        setReviewError('');
                        setNewReviewText(e.target.value);
                      }}
                      placeholder="Share your field or portal experience..."
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-white mt-1 focus:outline-none focus:border-cyan-500 resize-none"
                    />
                  </div>
                  {reviewError && <div className="text-[11px] text-rose-400">{reviewError}</div>}
                  <button
                    type="submit"
                    className="w-full py-2.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs rounded-xl transition-all cursor-pointer"
                  >
                    Post Review
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* CARBON CALCULATOR */}
          {activeMenu === 'carbon' && (
            <div className="max-w-3xl space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-white flex items-center gap-2">
                    <Flame className="w-5 h-5 text-rose-500" /> Glacial Ice Melt Impact Calculator
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Estimate your lifetime footprint and corresponding Antarctic ice loss contribution.
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setFlightsPerYear(0);
                      setCarKmPerYear(2000);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[10px] font-bold text-emerald-400 cursor-pointer flex items-center gap-1"
                  >
                    <SlidersHorizontal className="w-3 h-3" /> Low Impact
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFlightsPerYear(2);
                      setCarKmPerYear(10000);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[10px] font-bold text-cyan-400 cursor-pointer"
                  >
                    Typical
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFlightsPerYear(10);
                      setCarKmPerYear(25000);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[10px] font-bold text-rose-400 cursor-pointer"
                  >
                    Frequent Flyer
                  </button>
                </div>
              </div>

              <div className="bg-slate-900/80 border border-slate-800 p-6 rounded-2xl space-y-6">
                <div className="space-y-4">
                  <div>
                    <div className="flex justify-between text-xs font-bold mb-1">
                      <span className="text-slate-300">Your Age</span>
                      <span className="text-cyan-400 font-mono">{age} years</span>
                    </div>
                    <input
                      type="range"
                      min="15"
                      max="80"
                      value={age}
                      onChange={(e) => setAge(Number(e.target.value))}
                      className="w-full accent-cyan-500 bg-slate-950 rounded-lg cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs font-bold mb-1">
                      <span className="text-slate-300">Flights Per Year</span>
                      <span className="text-cyan-400 font-mono">{flightsPerYear} flights</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="20"
                      value={flightsPerYear}
                      onChange={(e) => setFlightsPerYear(Number(e.target.value))}
                      className="w-full accent-cyan-500 bg-slate-950 rounded-lg cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs font-bold mb-1">
                      <span className="text-slate-300">Car Travel (km / year)</span>
                      <span className="text-cyan-400 font-mono">
                        {carKmPerYear.toLocaleString()} km
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="50000"
                      step="1000"
                      value={carKmPerYear}
                      onChange={(e) => setCarKmPerYear(Number(e.target.value))}
                      className="w-full accent-cyan-500 bg-slate-950 rounded-lg cursor-pointer"
                    />
                  </div>
                </div>

                {/* Annual Breakdown Bar */}
                <div className="space-y-2">
                  <div className="flex justify-between text-[11px] font-mono text-slate-400">
                    <span>Annual Emissions Share</span>
                    <span className="text-white font-bold">{annualTotal.toFixed(1)} t CO₂ / yr</span>
                  </div>
                  <div className="h-3 w-full rounded-full overflow-hidden flex bg-slate-950">
                    <div style={{ width: `${basePct}%` }} className="bg-slate-500" title="Base" />
                    <div style={{ width: `${carPct}%` }} className="bg-amber-400" title="Car" />
                    <div style={{ width: `${flightPct}%` }} className="bg-rose-500" title="Flights" />
                  </div>
                  <div className="flex flex-wrap gap-4 text-[10px] text-slate-400 font-mono">
                    <span>■ Base Living: {basePct}%</span>
                    <span className="text-amber-300">■ Car Travel: {carPct}%</span>
                    <span className="text-rose-400">■ Flights: {flightPct}%</span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-slate-800">
                  <div className="p-4 bg-slate-950/80 border border-rose-500/30 rounded-xl">
                    <span className="text-[10px] font-bold text-rose-400 uppercase">
                      Estimated Lifetime CO₂
                    </span>
                    <div className="text-2xl font-mono font-black text-white mt-1">
                      {lifetimeCO2.toLocaleString()}{' '}
                      <span className="text-xs font-normal text-slate-400">Tons</span>
                    </div>
                  </div>
                  <div className="p-4 bg-slate-950/80 border border-cyan-500/30 rounded-xl">
                    <span className="text-[10px] font-bold text-cyan-400 uppercase">
                      Est. Antarctic Ice Melted
                    </span>
                    <div className="text-2xl font-mono font-black text-cyan-300 mt-1">
                      {iceMeltTons.toLocaleString()}{' '}
                      <span className="text-xs font-normal text-slate-400">Tons</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* MODAL: STATION PERMIT & FIELD PASS */}
      <StationPermitModal
        isOpen={Boolean(selectedPermit)}
        permit={selectedPermit}
        onClose={() => setSelectedPermit(null)}
        onSubmitPermit={handlePermitSubmitted}
      />

      {/* AI VOICE ASSISTANT */}
      {isAssistantOpen && (
        <AiVoiceAssistant
          isOpen={isAssistantOpen}
          onClose={() => setIsAssistantOpen(false)}
          activeTarget={selectedIceberg}
        />
      )}

      {/* MODAL: FLORA & FAUNA */}
      {selectedFloraFauna && (
        <ModalShell onClose={() => setSelectedFloraFauna(null)}>
          <div className="space-y-4">
            <div className="h-48 overflow-hidden rounded-xl bg-slate-950">
              <img
                src={selectedFloraFauna.image}
                alt={selectedFloraFauna.name}
                onError={handleImageError}
                className="w-full h-full object-cover"
              />
            </div>
            <div>
              <span className="text-[10px] font-bold text-cyan-400 uppercase">
                {selectedFloraFauna.category}
              </span>
              <h3 className="text-lg font-bold text-white">{selectedFloraFauna.name}</h3>
              <p className="text-xs italic text-cyan-500">{selectedFloraFauna.latinName}</p>
            </div>
            <div className="space-y-2 text-xs text-slate-300">
              <p>
                <strong>Habitat:</strong> {selectedFloraFauna.habitat}
              </p>
              <p>
                <strong>Population:</strong> {selectedFloraFauna.population}
              </p>
              <p>
                <strong>Diet:</strong> {selectedFloraFauna.diet}
              </p>
              <p>
                <strong>Evolutionary Adaptation:</strong> {selectedFloraFauna.adaptation}
              </p>
            </div>
            <div className="pt-2 border-t border-slate-800">
              <h4 className="text-xs font-bold text-cyan-400 mb-1">Key Facts:</h4>
              <ul className="list-disc list-inside text-xs text-slate-400 space-y-1">
                {selectedFloraFauna.facts.map((fact, idx) => (
                  <li key={idx}>{fact}</li>
                ))}
              </ul>
            </div>
          </div>
        </ModalShell>
      )}

      {/* MODAL: PLACES */}
      {selectedPlace && (
        <ModalShell onClose={() => setSelectedPlace(null)}>
          <div className="space-y-4">
            <div className="h-48 overflow-hidden rounded-xl bg-slate-950">
              <img
                src={selectedPlace.image}
                alt={selectedPlace.name}
                onError={handleImageError}
                className="w-full h-full object-cover"
              />
            </div>
            <div>
              <span className="text-[10px] font-mono text-cyan-400">
                {selectedPlace.coordinates} • {selectedPlace.category}
              </span>
              <h3 className="text-lg font-bold text-white">{selectedPlace.name}</h3>
            </div>
            <p className="text-xs text-slate-300">{selectedPlace.description}</p>
            <div className="space-y-1.5 text-xs text-slate-300">
              <p>
                <strong>Best Research Window:</strong> {selectedPlace.bestTime}
              </p>
              <p>
                <strong>Safety / Ice Status:</strong> {selectedPlace.safetyRating}
              </p>
            </div>
            <div className="pt-2 border-t border-slate-800">
              <h4 className="text-xs font-bold text-cyan-400 mb-1">Survey Highlights:</h4>
              <ul className="list-disc list-inside text-xs text-slate-400 space-y-1">
                {selectedPlace.highlights.map((h, idx) => (
                  <li key={idx}>{h}</li>
                ))}
              </ul>
            </div>
            {selectedPlace.formoredetails && (
              <a
                href={selectedPlace.formoredetails}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-cyan-400 hover:text-cyan-300"
              >
                Reference Documentation <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </ModalShell>
      )}

      {/* MODAL: SCIENTISTS */}
      {selectedScientist && (
        <ModalShell onClose={() => setSelectedScientist(null)}>
          <div className="space-y-4">
            <div className="flex items-center gap-4 pr-8">
              <img
                src={selectedScientist.image}
                alt={selectedScientist.name}
                onError={handleImageError}
                className="w-16 h-16 rounded-full object-cover border border-cyan-500/40 shrink-0"
              />
              <div>
                <h3 className="text-lg font-bold text-white">{selectedScientist.name}</h3>
                <p className="text-xs text-cyan-400 font-mono">{selectedScientist.years}</p>
              </div>
            </div>
            <div className="space-y-2 text-xs text-slate-300">
              <p>
                <strong>Associated Station / Region:</strong> {selectedScientist.station}
              </p>
              <p>
                <strong>Core Research:</strong> {selectedScientist.research}
              </p>
              <p>
                <strong>Historical Legacy:</strong> {selectedScientist.contribution}
              </p>
            </div>
            <div className="pt-2 border-t border-slate-800">
              <h4 className="text-xs font-bold text-cyan-400 mb-1">Mission Timeline:</h4>
              <ul className="list-disc list-inside text-xs text-slate-400 space-y-1">
                {selectedScientist.timeline.map((t, idx) => (
                  <li key={idx}>{t}</li>
                ))}
              </ul>
            </div>
          </div>
        </ModalShell>
      )}
    </div>
  );
}