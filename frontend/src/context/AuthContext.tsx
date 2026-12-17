import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { loginUser, registerUser } from "../api/authApi";
import { AUTH_TOKEN_KEY, AUTH_USER_KEY } from "../api/client";
import type { LoginPayload, RegisterPayload, User } from "../types";

interface AuthContextValue {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isMockAuth: boolean;
  login: (payload: LoginPayload) => Promise<User>;
  register: (payload: RegisterPayload) => Promise<User>;
  updateUser: (nextUser: User) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function loadStoredUser(): User | null {
  try {
    const raw = localStorage.getItem(AUTH_USER_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => loadStoredUser());
  const [token, setToken] = useState<string | null>(() =>
    localStorage.getItem(AUTH_TOKEN_KEY)
  );
  const [isMockAuth, setIsMockAuth] = useState<boolean>(() => {
    const storedToken = localStorage.getItem(AUTH_TOKEN_KEY);
    return Boolean(storedToken?.startsWith("mock-jwt-"));
  });

  const persistSession = useCallback(
    (accessToken: string, authUser: User, isMock = false) => {
      localStorage.setItem(AUTH_TOKEN_KEY, accessToken);
      localStorage.setItem(AUTH_USER_KEY, JSON.stringify(authUser));
      setToken(accessToken);
      setUser(authUser);
      setIsMockAuth(isMock);
    },
    []
  );

  const login = useCallback(
    async (payload: LoginPayload) => {
      const result = await loginUser(payload);
      persistSession(result.access_token, result.user, Boolean(result.isMock));
      return result.user;
    },
    [persistSession]
  );

  const register = useCallback(
    async (payload: RegisterPayload) => {
      const result = await registerUser(payload);
      persistSession(result.access_token, result.user, Boolean(result.isMock));
      return result.user;
    },
    [persistSession]
  );

  const updateUser = useCallback((nextUser: User) => {
    localStorage.setItem(AUTH_USER_KEY, JSON.stringify(nextUser));
    setUser(nextUser);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem(AUTH_TOKEN_KEY);
    localStorage.removeItem(AUTH_USER_KEY);
    setToken(null);
    setUser(null);
    setIsMockAuth(false);
  }, []);

  const value = useMemo(
    () => ({
      user,
      token,
      isAuthenticated: Boolean(user && token),
      isMockAuth,
      login,
      register,
      updateUser,
      logout,
    }),
    [user, token, isMockAuth, login, register, updateUser, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
