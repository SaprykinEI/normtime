import "@/App.css";
import { BrowserRouter, Routes, Route, Navigate, Outlet } from "react-router-dom";
import { Show, SignIn, SignUp } from "@clerk/react";
import ClerkAuthProvider from "@/components/auth/ClerkAuthProvider";
import { Toaster } from "@/components/ui/sonner";
import Layout from "@/components/Layout";
import AuthShell from "@/pages/AuthShell";
import NewStudyPage from "@/pages/NewStudyPage";
import StudyPage from "@/pages/StudyPage";
import StudiesPage from "@/pages/StudiesPage";
import AnalyticsPage from "@/pages/AnalyticsPage";
import CategoriesPage from "@/pages/CategoriesPage";

const Protected = () => (
  <>
    <Show when="signed-in"><Outlet /></Show>
    <Show when="signed-out"><Navigate to="/sign-in" replace /></Show>
  </>
);

function App() {
  return (
    <BrowserRouter>
      <ClerkAuthProvider>
        <Routes>
          <Route path="/sign-in/*" element={<AuthShell><SignIn routing="path" path="/sign-in" signUpUrl="/sign-up" withSignUp /></AuthShell>} />
          <Route path="/sign-up/*" element={<AuthShell><SignUp routing="path" path="/sign-up" signInUrl="/sign-in" /></AuthShell>} />
          <Route element={<Protected />}>
            <Route element={<Layout />}>
              <Route path="/" element={<NewStudyPage />} />
              <Route path="/studies" element={<StudiesPage />} />
              <Route path="/studies/:id" element={<StudyPage />} />
              <Route path="/analytics" element={<AnalyticsPage />} />
              <Route path="/categories" element={<CategoriesPage />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <Toaster position="top-right" richColors />
      </ClerkAuthProvider>
    </BrowserRouter>
  );
}

export default App;
