import { lazy, Suspense } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import Index from "./pages/Index";
import Auth from "./pages/Auth";
import NotFound from "./pages/NotFound";

// Signed-in pages load on demand so the landing page doesn't ship the whole app.
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Transactions = lazy(() => import("./pages/Transactions"));
const Accounts = lazy(() => import("./pages/Accounts"));
const Goals = lazy(() => import("./pages/Goals"));
const Investments = lazy(() => import("./pages/Investments"));
const Recommendations = lazy(() => import("./pages/Recommendations"));
const Settings = lazy(() => import("./pages/Settings"));
const Risk = lazy(() => import("./pages/Risk"));
const Compare = lazy(() => import("./pages/Compare"));

const PageLoading = () => (
  <div role="status" aria-live="polite" className="min-h-screen flex items-center justify-center text-sm text-muted-foreground">
    Loading…
  </div>
);
import ErrorBoundary from "./components/ErrorBoundary";

const queryClient = new QueryClient();

const resolveRouterBasename = () => {
  const baseUrl = (import.meta.env.BASE_URL || "/").trim();
  if (baseUrl === "/") {
    return "/";
  }

  return baseUrl.replace(/\/+$/, "");
};

const routerBasename = resolveRouterBasename();

const App = () => (
  <HelmetProvider>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <ErrorBoundary>
          <Toaster />
          <Sonner />
          <BrowserRouter basename={routerBasename}>
            <Suspense fallback={<PageLoading />}>
            <Routes>
              <Route path="/" element={<Index />} />
              <Route path="/auth" element={<Auth />} />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/transactions" element={<Transactions />} />
              <Route path="/accounts" element={<Accounts />} />
              <Route path="/goals" element={<Goals />} />
              <Route path="/investments" element={<Investments />} />
              <Route path="/recommendations" element={<Recommendations />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="/risk" element={<Risk />} />
              <Route path="/compare" element={<Compare />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
            </Suspense>
          </BrowserRouter>
        </ErrorBoundary>
      </TooltipProvider>
    </QueryClientProvider>
  </HelmetProvider>
);

export default App;
