import { Crosshair, MapPin } from "lucide-react";
import { useState } from "react";
import type { GeoCoordinates } from "../../types";
import { Button } from "../ui/Button";
import { MapView } from "./MapView";

interface LocationPickerProps {
  label?: string;
  coordinates: GeoCoordinates;
  onChange: (coords: GeoCoordinates) => void;
  pinTitle?: string;
  pinSubtitle?: string;
  radiusKm?: number;
  heightClassName?: string;
  enableGps?: boolean;
}

export function LocationPicker({
  label = "Click on the map to select exact location",
  coordinates,
  onChange,
  pinTitle = "Selected Location",
  pinSubtitle,
  radiusKm,
  heightClassName = "h-60",
  enableGps = true,
}: LocationPickerProps) {
  const [locating, setLocating] = useState(false);
  const [gpsFeedback, setGpsFeedback] = useState<{
    type: "info" | "warning";
    text: string;
  } | null>(null);

  const handleUseCurrentGps = () => {
    if (!("geolocation" in navigator)) {
      setGpsFeedback({
        type: "warning",
        text: "Browser geolocation is unavailable. Click directly on the map to set your pin manually.",
      });
      return;
    }

    setLocating(true);
    setGpsFeedback(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextCoords: GeoCoordinates = {
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
        };
        onChange(nextCoords);
        setGpsFeedback({
          type: "info",
          text: `GPS location captured (${nextCoords.lat}, ${nextCoords.lng}). You can still click the map to fine-tune.`,
        });
        setLocating(false);
      },
      (err) => {
        const msg =
          err.code === err.PERMISSION_DENIED
            ? "Location permission denied. Please click directly on the map to choose your location manually."
            : "Unable to determine GPS position right now. Please select your location manually on the map.";
        setGpsFeedback({ type: "warning", text: msg });
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <span className="font-medium flex items-center gap-1.5">
          <MapPin className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
          {label}
        </span>

        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] text-slate-500">
            Lat: {coordinates.lat}, Lng: {coordinates.lng}
          </span>
          {enableGps && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              loading={locating}
              icon={<Crosshair className="h-3.5 w-3.5" />}
              onClick={handleUseCurrentGps}
            >
              Use Current GPS
            </Button>
          )}
        </div>
      </div>

      {gpsFeedback && (
        <p
          role="status"
          className={`text-xs rounded-lg px-3 py-2 border ${
            gpsFeedback.type === "warning"
              ? "bg-amber-50 text-amber-800 border-amber-200"
              : "bg-emerald-50 text-emerald-800 border-emerald-200"
          }`}
        >
          {gpsFeedback.text}
        </p>
      )}

      <MapView
        center={coordinates}
        zoom={13}
        radiusKm={radiusKm}
        markers={
          radiusKm
            ? []
            : [
                {
                  id: "selected-pin",
                  coordinates,
                  title: pinTitle,
                  subtitle:
                    pinSubtitle || `${coordinates.lat}, ${coordinates.lng}`,
                  tone: "emerald",
                },
              ]
        }
        onSelectLocation={(coords) => {
          setGpsFeedback(null);
          onChange(coords);
        }}
        heightClassName={heightClassName}
      />
    </div>
  );
}
