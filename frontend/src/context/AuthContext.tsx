import React, { createContext, useContext, useState, useEffect } from 'react';
import {
  User,
  Organisation,
  loginUser,
  registerOrganisation,
  fetchCurrentUser,
} from '../services/api';

interface AuthContextType {
  user: User | null;
  organisation: Organisation | null;
  token: string | null;
  isLoading: boolean;
  login: (credentials: { email: string; password: string; organisationSlug?: string }) => Promise<void>;
  register: (payload: {
    organisationName: string;
    organisationSlug: string;
    adminName: string;
    adminEmail: string;
    adminPassword: string;
  }) => Promise<void>;
  logout: () => void;
  refreshProfile: () => Promise<void>;
  setAuthTokens: (tokens: { accessToken: string; refreshToken?: string }) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [organisation, setOrganisation] = useState<Organisation | null>(null);
  const [token, setToken] = useState<string | null>(localStorage.getItem('workforce_access_token'));
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const initAuth = async () => {
    const storedToken = localStorage.getItem('workforce_access_token');
    if (!storedToken) {
      setIsLoading(false);
      return;
    }

    try {
      const data = await fetchCurrentUser();
      setUser(data.user);
      setOrganisation(data.organisation);
    } catch (err) {
      console.warn('Session expired or invalid token:', err);
      logout();
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    initAuth();
  }, []);

  const login = async (credentials: { email: string; password: string; organisationSlug?: string }) => {
    setIsLoading(true);
    try {
      const data = await loginUser(credentials);
      localStorage.setItem('workforce_access_token', data.tokens.accessToken);
      localStorage.setItem('workforce_refresh_token', data.tokens.refreshToken);
      setToken(data.tokens.accessToken);
      setUser({
        ...data.user,
        permissions: data.user?.permissions || data.permissions || [],
      });
      setOrganisation(data.organisation);
    } finally {
      setIsLoading(false);
    }
  };

  const register = async (payload: {
    organisationName: string;
    organisationSlug: string;
    adminName: string;
    adminEmail: string;
    adminPassword: string;
  }) => {
    setIsLoading(true);
    try {
      const data = await registerOrganisation(payload);
      localStorage.setItem('workforce_access_token', data.tokens.accessToken);
      localStorage.setItem('workforce_refresh_token', data.tokens.refreshToken);
      setToken(data.tokens.accessToken);
      setUser({
        ...data.user,
        permissions: data.user?.permissions || data.permissions || [],
      });
      setOrganisation(data.organisation);
    } finally {
      setIsLoading(false);
    }
  };

  const logout = () => {
    localStorage.removeItem('workforce_access_token');
    localStorage.removeItem('workforce_refresh_token');
    setToken(null);
    setUser(null);
    setOrganisation(null);
  };

  const refreshProfile = async () => {
    try {
      const data = await fetchCurrentUser();
      setUser(data.user);
      setOrganisation(data.organisation);
    } catch (err) {
      console.error('Error refreshing profile:', err);
    }
  };

  const setAuthTokens = (tokens: { accessToken: string; refreshToken?: string }) => {
    localStorage.setItem('workforce_access_token', tokens.accessToken);
    if (tokens.refreshToken) {
      localStorage.setItem('workforce_refresh_token', tokens.refreshToken);
    }
    setToken(tokens.accessToken);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        organisation,
        token,
        isLoading,
        login,
        register,
        logout,
        refreshProfile,
        setAuthTokens,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
