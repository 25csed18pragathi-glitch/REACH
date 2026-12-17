import type { ReactNode } from "react";
import type { DonationCategory, DonationStatus, RequestStatus } from "../../types";

type BadgeTone = "emerald" | "sky" | "amber" | "rose" | "slate";

const TONE_CLASSES: Record<BadgeTone, string> = {
  emerald: "bg-emerald-50 text-emerald-700 border-emerald-200",
  sky: "bg-sky-50 text-sky-700 border-sky-200",
  amber: "bg-amber-50 text-amber-800 border-amber-200",
  rose: "bg-rose-50 text-rose-700 border-rose-200",
  slate: "bg-slate-100 text-slate-700 border-slate-200",
};

export function Badge({
  children,
  tone = "slate",
  className = "",
}: {
  children: ReactNode;
  tone?: BadgeTone;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${TONE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function getCategoryTone(category: DonationCategory): BadgeTone {
  switch (category) {
    case "Food":
      return "emerald";
    case "Clothes":
      return "sky";
    case "Essentials":
      return "amber";
  }
}

export function getDonationStatusTone(status: DonationStatus): BadgeTone {
  switch (status) {
    case "Available":
      return "emerald";
    case "Reserved":
      return "amber";
    case "Picked Up":
      return "sky";
    case "Expired":
      return "rose";
  }
}

export function getRequestStatusTone(status: RequestStatus): BadgeTone {
  switch (status) {
    case "Pending":
      return "amber";
    case "Approved":
      return "sky";
    case "In Transit":
      return "sky";
    case "Fulfilled":
      return "emerald";
    case "Rejected":
      return "rose";
  }
}
