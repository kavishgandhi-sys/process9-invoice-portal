
import { createContext, useContext, useState } from "react";
import { apiRequest } from "../services/api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const savedUser = sessionStorage.getItem("user");
      const token = sessionStorage.getItem("token");

      if (!savedUser || !token) return null;

      return JSON.parse(savedUser);
    } catch {
      sessionStorage.removeItem("user");
      sessionStorage.removeItem("token");
      return null;
    }
  });

  const login = async (email, password) => {
    const data = await apiRequest("/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: email.trim(),
        password,
      }),
    });

    if (!data.token || !data.user) {
      throw new Error("Invalid login response from server.");
    }

    const loggedInUser = data.user;

    sessionStorage.setItem("token", data.token);
    sessionStorage.setItem("user", JSON.stringify(loggedInUser));

    setUser(loggedInUser);

    return loggedInUser;
  };

  const logout = () => {
    sessionStorage.removeItem("token");
    sessionStorage.removeItem("user");
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
