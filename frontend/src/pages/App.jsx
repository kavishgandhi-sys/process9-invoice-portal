
import { Routes, Route, Navigate } from "react-router-dom";

import { useAuth } from "./context/AuthContext";
import Login from "./pages/Login";
import Register from "./pages/Register";
import Dashboard from "./pages/Dashboard";

import "./App.css";

function ProtectedRoute({ role }) {
  const { user } = useAuth();

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.role !== role) {
    return <Navigate to={`/${user.role}/dashboard`} replace />;
  }

  return <Dashboard />;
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
      <Route path="/" element={<HomeRedirect />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />

      <Route
        path="/vendor/dashboard"
        element={<ProtectedRoute role="vendor" />}
      />

      <Route
        path="/pm/dashboard"
        element={<ProtectedRoute role="pm" />}
      />

      <Route
        path="/accounts/dashboard"
        element={<ProtectedRoute role="accounts" />}
      />

      <Route path="*" element={<HomeRedirect />} />
    </Routes>
  );
}

export default App;
