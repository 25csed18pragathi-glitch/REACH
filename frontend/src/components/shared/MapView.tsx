import L from "leaflet";
import { useEffect, useRef } from "react";
import type { GeoCoordinates } from "../../types";

export interface MapMarkerItem {
  id: string;
  coordinates: GeoCoordinates;
  title: string;
  subtitle?: string;
  tone?: "emerald" | "sky" | "amber" | "rose";
}

export interface MapRouteLine {
  id: string;
  from: GeoCoordinates;
  to: GeoCoordinates;
  color?: string;
}

interface MapViewProps {
  center: GeoCoordinates;
  zoom?: number;
  markers?: MapMarkerItem[];
  routes?: MapRouteLine[];
  radiusKm?: number;
  autoFitBounds?: boolean;
  onSelectLocation?: (coords: GeoCoordinates) => void;
  onMarkerClick?: (markerId: string) => void;
  heightClassName?: string;
}

const PIN_COLORS = {
  emerald: "#059669",
  sky: "#0284c7",
  amber: "#d97706",
  rose: "#e11d48",
};

function createPinIcon(tone: "emerald" | "sky" | "amber" | "rose" = "emerald") {
  const color = PIN_COLORS[tone];
  return L.divIcon({
    className: "reach-map-pin",
    html: `<div style="width:18px;height:18px;border-radius:9999px;background:${color};border:3px solid #ffffff;box-shadow:0 2px 6px rgba(15,23,42,0.35);"></div>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
}

export function MapView({
  center,
  zoom = 12,
  markers = [],
  routes = [],
  radiusKm,
  autoFitBounds = false,
  onSelectLocation,
  onMarkerClick,
  heightClassName = "h-72",
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [center.lat, center.lng],
      zoom,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const handleClick = (event: L.LeafletMouseEvent) => {
      if (onSelectLocation) {
        onSelectLocation({
          lat: Number(event.latlng.lat.toFixed(5)),
          lng: Number(event.latlng.lng.toFixed(5)),
        });
      }
    };

    map.on("click", handleClick);
    return () => {
      map.off("click", handleClick);
    };
  }, [onSelectLocation]);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    map.setView([center.lat, center.lng], map.getZoom());
    group.clearLayers();

    if (radiusKm && radiusKm > 0) {
      L.circle([center.lat, center.lng], {
        radius: radiusKm * 1000,
        color: "#0284c7",
        fillColor: "#38bdf8",
        fillOpacity: 0.12,
        weight: 1.5,
      }).addTo(group);

      L.marker([center.lat, center.lng], {
        icon: createPinIcon("sky"),
      })
        .bindPopup(`<strong>Your Search Center</strong><br/>Radius: ${radiusKm} km`)
        .addTo(group);
    }

    markers.forEach((item) => {
      const marker = L.marker([item.coordinates.lat, item.coordinates.lng], {
        icon: createPinIcon(item.tone || "emerald"),
      });

      const popupHtml = `
        <div style="font-family:Inter,sans-serif;font-size:12px;line-height:1.4;">
          <strong style="color:#0f172a;">${item.title}</strong>
          ${
            item.subtitle
              ? `<div style="color:#475569;margin-top:2px;">${item.subtitle}</div>`
              : ""
          }
        </div>
      `;
      marker.bindPopup(popupHtml);

      if (onMarkerClick) {
        marker.on("click", () => onMarkerClick(item.id));
      }

      marker.addTo(group);
    });

    routes.forEach((route) => {
      L.polyline(
        [
          [route.from.lat, route.from.lng],
          [route.to.lat, route.to.lng],
        ],
        {
          color: route.color || "#0284c7",
          weight: 3,
          dashArray: "6 6",
          opacity: 0.85,
        }
      ).addTo(group);
    });

    if (autoFitBounds && markers.length >= 2) {
      const bounds = L.latLngBounds(
        markers.map((m) => [m.coordinates.lat, m.coordinates.lng] as [number, number])
      );
      map.fitBounds(bounds, { padding: [32, 32], maxZoom: 15 });
    }
  }, [center, markers, routes, radiusKm, autoFitBounds, onMarkerClick]);

  return (
    <div
      className={`w-full ${heightClassName} rounded-xl overflow-hidden border border-slate-200 bg-slate-100 relative z-0`}
    >
      <div ref={containerRef} className="h-full w-full" />
    </div>
  );
}
