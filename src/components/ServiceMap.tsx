import { useState } from "react";
import { MapContainer, TileLayer, Marker, Popup } from "react-leaflet";
import type { ServiceLocation, Partner } from "../lib/google-sheets";
import L from "leaflet";

// ── Phone formatting (inline for client bundle) ───────────────

function formatPhone(raw: string): string {
  if (!raw) return "";
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) {
    return `(${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  return raw.trim();
}

function phoneHref(raw: string): string {
  if (!raw) return "";
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10) return `tel:+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `tel:+${digits}`;
  return `tel:${digits}`;
}

// ── Custom map pin (teal SVG) ─────────────────────────────────

const tealPin = L.divIcon({
  className: "",
  iconSize: [32, 42],
  iconAnchor: [16, 42],
  popupAnchor: [0, -36],
  html: `<svg width="32" height="42" viewBox="0 0 32 42" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M16 0C7.16 0 0 7.16 0 16c0 12 16 26 16 26s16-14 16-26C32 7.16 24.84 0 16 0z" fill="#1a3c34"/>
    <circle cx="16" cy="15" r="7" fill="#5bbaa7"/>
  </svg>`,
});

L.Marker.prototype.options.icon = tealPin;

// ── Types ─────────────────────────────────────────────────────

type MapMarker = {
  name: string;
  lat: number;
  lng: number;
  address?: string;
  phone?: string;
  website?: string;
  email?: string;
  category?: string;
};

interface Props {
  services?: ServiceLocation[];
  partners?: Partner[];
  categories?: string[];
}

// ── Component ─────────────────────────────────────────────────

export default function ServiceMap({ services = [], partners = [], categories = [] }: Props) {
  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");

  const markers: MapMarker[] = [
    ...services.map((s) => ({
      name: s.name,
      lat: s.lat,
      lng: s.lng,
      address: s.address,
      phone: s.phone,
      website: s.website,
      email: s.email,
      category: s.category,
    })),
    ...partners.map((p) => ({
      name: p.name,
      lat: p.lat,
      lng: p.lng,
      address: p.address,
      phone: p.phone,
      website: p.website,
      email: p.email,
      category: "Partner",
    })),
  ];

  const filtered = markers.filter((m) => {
    if (filter !== "All" && m.category !== filter) return false;
    if (search && !m.name.toLowerCase().includes(search.toLowerCase())) return false;
    return m.lat !== 0 && m.lng !== 0;
  });

  const uniqueCategories = categories.length
    ? categories
    : [...new Set(markers.map((m) => m.category).filter(Boolean))];

  return (
    <div>
      {/* Filter controls */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <input
          type="text"
          placeholder="Search locations..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="border border-gray-300 rounded-full px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#5bbaa7]"
        />
        <button
          onClick={() => setFilter("All")}
          className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors ${
            filter === "All"
              ? "bg-[#1a3c34] text-white"
              : "bg-gray-100 text-gray-600 hover:bg-gray-200"
          }`}
        >
          All
        </button>
        {uniqueCategories.map((cat) => (
          <button
            key={cat}
            onClick={() => setFilter(cat!)}
            className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors ${
              filter === cat
                ? "bg-[#1a3c34] text-white"
                : "bg-gray-100 text-gray-600 hover:bg-gray-200"
            }`}
          >
            {cat}
          </button>
        ))}
        <span className="text-xs text-gray-400 ml-auto">
          {filtered.length} location{filtered.length !== 1 ? "s" : ""}
        </span>
      </div>

      {/* Map */}
      <div className="h-[480px] rounded-2xl overflow-hidden shadow-lg border border-gray-200">
        <MapContainer
          center={[29.42, -98.49]}
          zoom={10}
          className="h-full w-full"
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          {filtered.map((m, i) => (
            <Marker key={`${m.name}-${i}`} position={[m.lat, m.lng]}>
              <Popup>
                <div style={{ minWidth: 200, fontFamily: "Inter, system-ui, sans-serif" }}>
                  <div style={{ fontSize: 15, fontWeight: 700, color: "#1a3c34", marginBottom: 6 }}>
                    {m.name}
                  </div>
                  {m.category && (
                    <span style={{
                      display: "inline-block",
                      fontSize: 11,
                      fontWeight: 600,
                      color: "#5bbaa7",
                      background: "rgba(91,186,167,0.12)",
                      padding: "2px 8px",
                      borderRadius: 20,
                      marginBottom: 8,
                    }}>
                      {m.category}
                    </span>
                  )}
                  {m.address && (
                    <p style={{ fontSize: 13, color: "#666", margin: "6px 0 2px" }}>
                      {m.address}
                    </p>
                  )}
                  {m.phone && (
                    <p style={{ fontSize: 13, margin: "2px 0" }}>
                      <a href={phoneHref(m.phone)} style={{ color: "#1a3c34", textDecoration: "none" }}>
                        {formatPhone(m.phone)}
                      </a>
                    </p>
                  )}
                  <div style={{ marginTop: 8, display: "flex", gap: 8 }}>
                    {m.website && (
                      <a
                        href={m.website}
                        target="_blank"
                        rel="noopener"
                        style={{
                          fontSize: 12,
                          fontWeight: 600,
                          color: "white",
                          background: "#1a3c34",
                          padding: "4px 12px",
                          borderRadius: 20,
                          textDecoration: "none",
                        }}
                      >
                        Visit Website
                      </a>
                    )}
                    {m.email && (
                      <a
                        href={`mailto:${m.email}`}
                        style={{
                          fontSize: 12,
                          fontWeight: 600,
                          color: "#1a3c34",
                          border: "1px solid #1a3c34",
                          padding: "4px 12px",
                          borderRadius: 20,
                          textDecoration: "none",
                        }}
                      >
                        Email
                      </a>
                    )}
                  </div>
                </div>
              </Popup>
            </Marker>
          ))}
        </MapContainer>
      </div>

      {/* Results table */}
      <div className="mt-8 overflow-x-auto rounded-xl border border-gray-200">
        <table className="w-full text-sm text-left border-collapse table-fixed">
          <colgroup>
            <col style={{ width: "28%" }} />
            <col style={{ width: "22%" }} />
            <col style={{ width: "22%" }} />
            <col style={{ width: "18%" }} />
            <col style={{ width: "10%" }} />
          </colgroup>
          <thead>
            <tr className="bg-[#1a3c34] text-white">
              <th className="px-4 py-3 font-semibold">Name</th>
              <th className="px-4 py-3 font-semibold">Category</th>
              <th className="px-4 py-3 font-semibold">Address</th>
              <th className="px-4 py-3 font-semibold whitespace-nowrap">Phone</th>
              <th className="px-4 py-3 font-semibold">Website</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((m, i) => (
              <tr key={`row-${m.name}-${i}`} className="border-b hover:bg-[#faf5f0] transition-colors">
                <td className="px-4 py-3 font-medium text-[#1a3c34]">{m.name}</td>
                <td className="px-4 py-3 whitespace-nowrap">
                  <span className="text-xs font-medium bg-[#5bbaa7]/10 text-[#4a9e8d] px-2 py-0.5 rounded-full">
                    {m.category}
                  </span>
                </td>
                <td className="px-4 py-3 text-gray-500">{m.address}</td>
                <td className="px-4 py-3 whitespace-nowrap">
                  {m.phone && (
                    <a href={phoneHref(m.phone)} className="text-[#1a3c34] hover:text-[#5bbaa7] transition-colors">
                      {formatPhone(m.phone)}
                    </a>
                  )}
                </td>
                <td className="px-4 py-3">
                  {m.website && (
                    <a
                      href={m.website}
                      target="_blank"
                      rel="noopener"
                      className="inline-block text-xs font-semibold text-white bg-[#1a3c34] px-3 py-1 rounded-full hover:bg-[#5bbaa7] transition-colors"
                    >
                      Visit
                    </a>
                  )}
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-gray-400">
                  No locations found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
