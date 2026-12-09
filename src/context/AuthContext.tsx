import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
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
import {
  joinTenantWithInviteCode,
  provisionOwnerTenantInFirestore,
  resolveUserProfileFromFirestore
} from '../lib/storageService';

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  demoMode: boolean;
  firebaseReady: boolean;
  companyName: string;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (
    email: string,
    password: string,
    displayName: string,
    companyName: string,
    inviteCode?: string
  ) => Promise<void>;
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
  const isRegisteringRef = useRef<boolean>(false);

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      if (isRegisteringRef.current) {
        return;
      }
      if (fbUser) {
        setDemoMode(false);
        const email = fbUser.email ?? '';
        const name = fbUser.displayName ?? (email.split('@')[0] || 'Distributor User');

        void (async () => {
          const resolved = await resolveUserProfileFromFirestore(fbUser.uid, email, name);
          if (resolved) {
            setUser(resolved.profile);
            setCompanyName(resolved.companyName);
          } else {
            const provisioned = await provisionOwnerTenantInFirestore(
              fbUser.uid,
              email,
              name,
              `${name} Distributors`
            );
            setUser(provisioned.profile);
            setCompanyName(provisioned.companyName);
          }
          setLoading(false);
        })();
      } else {
        setUser((prev) => (demoMode ? prev : null));
        setLoading(false);
      }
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
    orgName: string,
    inviteCode?: string
  ) => {
    if (!auth) throw new Error('Firebase Authentication is not configured in this build.');
    isRegisteringRef.current = true;
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      const cleanName = displayName.trim() || (email.split('@')[0] || 'User');
      await updateProfile(cred.user, { displayName: cleanName });

      if (inviteCode && inviteCode.trim()) {
        try {
          const joined = await joinTenantWithInviteCode(
            cred.user.uid,
            cred.user.email ?? email.trim(),
            cleanName,
            inviteCode.trim()
          );
          setDemoMode(false);
          setUser(joined.profile);
          setCompanyName(joined.companyName);
        } catch (err) {
          // Clean up newly created Auth user if invite code was invalid/expired
          try {
            await cred.user.delete();
          } catch {
            await signOut(auth);
          }
          throw err;
        }
      } else {
        const provisioned = await provisionOwnerTenantInFirestore(
          cred.user.uid,
          cred.user.email ?? email.trim(),
          cleanName,
          orgName.trim()
        );
        setDemoMode(false);
        setUser(provisioned.profile);
        setCompanyName(provisioned.companyName);
      }
      setLoading(false);
    } finally {
      isRegisteringRef.current = false;
    }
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

  // Strictly locked to Demo Mode — never allow client-side role elevation on real Firebase accounts
  const switchDemoRole = (role: UserRole) => {
    if (!user || !demoMode) return;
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
