
import {
  Routes,
  Route,
  Navigate
} from "react-router-dom";

import { useAuth } from "./context/AuthContext";

import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import VendorProfile from "./pages/VendorProfile";
import Invoices from "./pages/Invoices";
import NewInvoice from "./pages/NewInvoice";
import PMDashboard from "./pages/PMDashboard";
import PMInvoice from "./pages/PMInvoice";
import VendorCorrection from "./pages/VendorCorrection";
import AccountsDashboard from "./pages/AccountsDashboard";
import AccountsInvoice from "./pages/AccountsInvoice";

import "./App.css";

function ProtectedRoute({ role, children }) {
  const { user } = useAuth();

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.role !== role) {
    const validRoles = ["vendor", "pm", "accounts"];

    if (!validRoles.includes(user.role)) {
      return <Navigate to="/login" replace />;
    }

    return (
      <Navigate
        to={`/${user.role}/dashboard`}
        replace
      />
    );
  }

  return children;
}

function HomeRedirect() {
  const { user } = useAuth();

  return (
    <Navigate
      to={user ? `/${user.role}/dashboard` : "/login"}
      replace
    />
  );
}

function App() {
  return (
    <Routes>

      {/* Common Routes */}
      <Route path="/" element={<HomeRedirect />} />
      <Route path="/login" element={<Login />} />
      

      {/* Vendor Routes */}
      <Route
        path="/vendor/dashboard"
        element={
          <ProtectedRoute role="vendor">
            <Dashboard />
          </ProtectedRoute>
        }
      />

      <Route
        path="/vendor/profile"
        element={
          <ProtectedRoute role="vendor">
            <VendorProfile />
          </ProtectedRoute>
        }
      />

      <Route
        path="/vendor/invoices"
        element={
          <ProtectedRoute role="vendor">
            <Invoices />
          </ProtectedRoute>
        }
      />

      <Route
        path="/vendor/invoices/new"
        element={
          <ProtectedRoute role="vendor">
            <NewInvoice />
          </ProtectedRoute>
        }
      />

      <Route
        path="/vendor/invoices/:id/correction"
        element={
          <ProtectedRoute role="vendor">
            <VendorCorrection />
          </ProtectedRoute>
        }
      />


      {/* PM Routes */}
      <Route
        path="/pm/dashboard"
        element={
          <ProtectedRoute role="pm">
            <PMDashboard />
          </ProtectedRoute>
        }
      />

      <Route
        path="/pm/invoices/:id"
        element={
          <ProtectedRoute role="pm">
            <PMInvoice />
          </ProtectedRoute>
        }
      />

    {/* Accounts Routes */}
<Route
  path="/accounts/dashboard"
  element={
    <ProtectedRoute role="accounts">
      <AccountsDashboard />
    </ProtectedRoute>
  }
/>

<Route
  path="/accounts/invoices/:id"
  element={
    <ProtectedRoute role="accounts">
      <AccountsInvoice />
    </ProtectedRoute>
  }
/>

      {/* Unknown Routes */}
      <Route path="*" element={<HomeRedirect />} />

    </Routes>
  );
}

export default App;
