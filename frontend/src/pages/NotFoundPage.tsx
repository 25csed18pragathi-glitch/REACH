import { Link } from "react-router-dom";
import { Navbar } from "../components/layout/Navbar";
import { Button } from "../components/ui/Button";

export function NotFoundPage() {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar />
      <main className="flex-1 flex flex-col items-center justify-center px-6 text-center">
        <p className="text-sm font-bold text-emerald-700 uppercase tracking-wider">
          404 Error
        </p>
        <h1 className="mt-2 text-3xl sm:text-4xl font-bold text-slate-900">
          Page not found
        </h1>
        <p className="mt-2 text-slate-600 max-w-md">
          The route you requested does not exist. Return to the REACH home page
          or open your dashboard.
        </p>
        <div className="mt-6 flex gap-3">
          <Link to="/">
            <Button>Back to Home</Button>
          </Link>
          <Link to="/auth">
            <Button variant="outline">Sign In</Button>
          </Link>
        </div>
      </main>
    </div>
  );
}
