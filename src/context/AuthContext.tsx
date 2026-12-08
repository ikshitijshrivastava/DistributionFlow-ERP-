import React, { createContext, useContext, useState } from 'react';
import { UserProfile, UserRole } from '../types/domain';
import { isFirebaseConfigured } from '../lib/firebase';

interface AuthContextValue {
  user: UserProfile | null;
  demoMode: boolean;
  loginDemo: (role?: UserRole) => void;
  switchDemoRole: (role: UserRole) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [demoMode, setDemoMode] = useState<boolean>(!isFirebaseConfigured);

  const loginDemo = (role: UserRole = 'distributor_owner') => {
    setDemoMode(true);
    setUser({
      uid: `demo-${role}`,
      email: `${role}@sharmadistributors.in`,
      displayName: 'Anand Sharma',
      role,
      tenantId: 'tenant-sharma-blr',
      branchIds: ['br-blr-01', 'br-mys-02'],
      territoryIds: ['BLR-East', 'BLR-South'],
      active: true
    });
  };

  const switchDemoRole = (role: UserRole) => {
    if (!user) return;
    setUser({ ...user, role, uid: `demo-${role}` });
  };

  const logout = () => setUser(null);

  return (
    <AuthContext.Provider value={{ user, demoMode, loginDemo, switchDemoRole, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
