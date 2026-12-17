import { Loader2 } from "lucide-react";

export function LoadingSpinner({
  label = "Loading...",
  size = "md",
}: {
  label?: string;
  size?: "sm" | "md" | "lg";
}) {
  const iconSizes = {
    sm: "h-4 w-4",
    md: "h-6 w-6",
    lg: "h-8 w-8",
  };

  return (
    <div className="flex flex-col items-center justify-center py-8 text-slate-500 gap-2.5">
      <Loader2 className={`${iconSizes[size]} animate-spin text-emerald-600`} />
      {label && <span className="text-sm font-medium">{label}</span>}
    </div>
  );
}

export function PageLoader({ label = "Loading workspace..." }: { label?: string }) {
  return (
    <div className="min-h-[320px] flex items-center justify-center">
      <LoadingSpinner label={label} size="lg" />
    </div>
  );
}
