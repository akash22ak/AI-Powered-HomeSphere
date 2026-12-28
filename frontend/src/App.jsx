import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import { ShortlistProvider } from "./context/ShortlistContext";
import ProtectedRoute from "./components/ProtectedRoute";
import Navbar from "./components/Navbar";

import Home from "./pages/Home";
import Login from "./pages/Login";
import { ChangePassword, EditProfile, ForgotPassword, ResetPassword } from "./pages/Password";
import Browse from "./pages/Browse";
import PropertyDetail from "./pages/PropertyDetail";
import SellerDashboard from "./pages/SellerDashboard";
import AgentDashboard from "./pages/AgentDashboard";
import BuyerDashboard from "./pages/BuyerDashboard";
import AdminDashboard from "./pages/AdminDashboard";
import { AddAgent, RemoveAgent } from "./pages/Agents";
import Users from "./pages/Users";
import Compare from "./pages/Compare";
import NotFound from "./pages/NotFound";

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <ShortlistProvider>
        <div className="min-h-screen flex flex-col">
          <Navbar />
          <main className="flex-1">
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/login" element={<Login />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/reset-password" element={<ResetPassword />} />
              <Route path="/account" element={<ProtectedRoute><EditProfile /></ProtectedRoute>} />
              <Route path="/account/password" element={<ProtectedRoute><ChangePassword /></ProtectedRoute>} />
              <Route path="/admin/agents/add" element={<ProtectedRoute role="admin"><AddAgent /></ProtectedRoute>} />
              <Route path="/admin/agents/remove" element={<ProtectedRoute role="admin"><RemoveAgent /></ProtectedRoute>} />
              <Route path="/admin/users" element={<ProtectedRoute role="admin"><Users /></ProtectedRoute>} />
              <Route path="/browse" element={<Browse />} />
              <Route path="/compare" element={<Compare />} />
              <Route path="/property/:id" element={<PropertyDetail />} />

              <Route
                path="/dashboard/seller"
                element={
                  <ProtectedRoute role="seller">
                    <SellerDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/agent"
                element={
                  <ProtectedRoute role="agent">
                    <AgentDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/buyer"
                element={
                  <ProtectedRoute role="buyer">
                    <BuyerDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/admin"
                element={
                  <ProtectedRoute role="admin">
                    <AdminDashboard />
                  </ProtectedRoute>
                }
              />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </main>
        </div>
        </ShortlistProvider>
      </BrowserRouter>
    </AuthProvider>
  );
}
