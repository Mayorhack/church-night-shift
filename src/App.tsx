import { lazy, Suspense } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import { AppLayout } from "@/components/AppLayout";
import { PublicLayout } from "@/components/PublicLayout";
import { Loading } from "@/components/crew/bits";
import { AuthProvider } from "@/contexts/AuthContext";

const HomePage = lazy(() => import("./pages/HomePage"));
const SchedulePage = lazy(() => import("./pages/SchedulePage"));
const TeamPage = lazy(() => import("./pages/TeamPage"));
const BalancePage = lazy(() => import("./pages/BalancePage"));
const UnitsPage = lazy(() => import("./pages/UnitsPage"));
const PublicMyShifts = lazy(() => import("./pages/PublicMyShifts"));
const PublicSchedule = lazy(() => import("./pages/PublicSchedule"));
const Login = lazy(() => import("./pages/Login"));
const NotFound = lazy(() => import("./pages/NotFound"));

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <Toaster position="bottom-center" offset={96} mobileOffset={{ bottom: "calc(6rem + env(safe-area-inset-bottom))" }} duration={2500} visibleToasts={1} />
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/public" element={<PublicLayout />}>
              <Route index element={<Navigate to="my-shifts" replace />} />
              <Route path="my-shifts" element={<PublicMyShifts />} />
              <Route path="schedule" element={<PublicSchedule />} />
            </Route>
            <Route element={<AppLayout />}>
              <Route path="/" element={<HomePage />} />
              <Route path="/schedule" element={<SchedulePage />} />
              <Route path="/team" element={<TeamPage />} />
              <Route path="/balance" element={<BalancePage />} />
              <Route path="/units" element={<UnitsPage />} />
            </Route>
            {/* v1 addresses people may have bookmarked */}
            <Route path="/roster" element={<Navigate to="/team" replace />} />
            <Route path="/volunteer-schedule" element={<Navigate to="/team" replace />} />
            <Route path="/report" element={<Navigate to="/balance" replace />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
