import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  updateProfile
} from 'firebase/auth';
import { UserProfile, UserRole } from '../types/domain';
import { auth, isFirebaseConfigured } from '../lib/firebase';
import { provisionTenantInFirestore } from '../lib/storageService';

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  demoMode: boolean;
  firebaseReady: boolean;
  companyName: string;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (email: string, password: string, displayName: string, companyName: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  loginDemo: (role?: UserRole) => void;
  switchDemoRole: (role: UserRole) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(isFirebaseConfigured);
  const [demoMode, setDemoMode] = useState<boolean>(false);
  const [companyName, setCompanyName] = useState<string>('Sharma Distributors (BLR)');

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser) {
        setDemoMode(false);
        const profile: UserProfile = {
          uid: fbUser.uid,
          email: fbUser.email ?? '',
          displayName: fbUser.displayName ?? (fbUser.email?.split('@')[0] || 'Distributor User'),
          role: 'distributor_owner',
          tenantId: `tenant-${fbUser.uid.slice(0, 8)}`,
          branchIds: ['br-blr-01', 'br-mys-02'],
          territoryIds: ['BLR-East', 'BLR-South'],
          active: true
        };
        setUser(profile);
        void provisionTenantInFirestore(profile);
      } else {
        setUser((prev) => (demoMode ? prev : null));
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, [demoMode]);

  const loginWithEmail = async (email: string, password: string) => {
    if (!auth) throw new Error('Firebase Authentication is not configured in this build.');
    await signInWithEmailAndPassword(auth, email.trim(), password);
  };

  const registerWithEmail = async (
    email: string,
    password: string,
    displayName: string,
    orgName: string
  ) => {
    if (!auth) throw new Error('Firebase Authentication is not configured in this build.');
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    const cleanName = displayName.trim();
    if (cleanName) {
      await updateProfile(cred.user, { displayName: cleanName });
    }
    if (orgName.trim()) {
      setCompanyName(orgName.trim());
    }
    const profile: UserProfile = {
      uid: cred.user.uid,
      email: cred.user.email ?? email.trim(),
      displayName: cleanName || (email.split('@')[0] || 'Owner'),
      role: 'distributor_owner',
      tenantId: `tenant-${cred.user.uid.slice(0, 8)}`,
      branchIds: ['br-blr-01'],
      territoryIds: ['BLR-East'],
      active: true
    };
    await provisionTenantInFirestore(profile, orgName.trim());
  };

  const resetPassword = async (email: string) => {
    if (!auth) throw new Error('Firebase Authentication is not configured in this build.');
    await sendPasswordResetEmail(auth, email.trim());
  };

  const loginDemo = (role: UserRole = 'distributor_owner') => {
    setDemoMode(true);
    setCompanyName('Sharma Distributors (BLR)');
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
    setUser({ ...user, role });
  };

  const logout = async () => {
    setDemoMode(false);
    if (auth && isFirebaseConfigured) {
      await signOut(auth);
    }
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        demoMode,
        firebaseReady: isFirebaseConfigured,
        companyName,
        loginWithEmail,
        registerWithEmail,
        resetPassword,
        loginDemo,
        switchDemoRole,
        logout
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
