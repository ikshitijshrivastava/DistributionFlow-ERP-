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
  checkIsSaasSuperAdmin,
  joinTenantWithInviteCode,
  provisionOwnerTenantInFirestore,
  resolveUserProfileFromFirestore
} from '../lib/storageService';

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  demoMode: boolean;
  demoVendorMode: boolean;
  firebaseReady: boolean;
  isSuperAdmin: boolean;
  authError: string | null;
  clearAuthError: () => void;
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
  loginVendorDemo: () => void;
  switchDemoRole: (role: UserRole) => void;
  toggleDemoVendorMode: (enabled: boolean) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(isFirebaseConfigured);
  const [demoMode, setDemoMode] = useState<boolean>(false);
  const [demoVendorMode, setDemoVendorMode] = useState<boolean>(false);
  const [cloudSuperAdmin, setCloudSuperAdmin] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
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
        setDemoVendorMode(false);
        const email = fbUser.email ?? '';
        const name = fbUser.displayName ?? (email.split('@')[0] || 'Distributor User');

        void (async () => {
          const [resolved, superAdminFlag] = await Promise.all([
            resolveUserProfileFromFirestore(fbUser.uid, email, name),
            checkIsSaasSuperAdmin(fbUser.uid)
          ]);

          if (resolved) {
            if (!resolved.profile.active) {
              setCloudSuperAdmin(false);
              setUser(null);
              setAuthError('Your account has been suspended by your Distributor Administrator. Contact your owner to reactivate access.');
              if (auth) {
                try {
                  await signOut(auth);
                } catch {
                  // Ignore signOut error
                }
              }
              setLoading(false);
              return;
            }
            setAuthError(null);
            setCloudSuperAdmin(superAdminFlag);
            setUser(resolved.profile);
            setCompanyName(resolved.companyName);
            setLoading(false);
            return;
          }

          // P0 SECURITY FIX: NEVER auto-provision an owner tenant during ordinary login!
          setCloudSuperAdmin(false);
          setUser(null);
          setAuthError(
            'No DistributionFlow-ERP workspace profile is linked to this login. If you are a staff member, register using a Staff Invite Code from your owner, or create a new distributor workspace explicitly.'
          );
          if (auth) {
            try {
              await signOut(auth);
            } catch {
              // Ignore
            }
          }
          setLoading(false);
        })();
      } else {
        setCloudSuperAdmin(false);
        setUser((prev) => (demoMode ? prev : null));
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [demoMode]);

  const loginWithEmail = async (email: string, password: string) => {
    if (!auth) throw new Error('Firebase Authentication is not configured in this build.');
    setAuthError(null);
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
    setAuthError(null);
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
          setDemoVendorMode(false);
          setCloudSuperAdmin(false);
          setUser(joined.profile);
          setCompanyName(joined.companyName);
        } catch (err) {
          try {
            await cred.user.delete();
          } catch {
            await signOut(auth);
          }
          throw err;
        }
      } else {
        if (!orgName.trim()) {
          try {
            await cred.user.delete();
          } catch {
            await signOut(auth);
          }
          throw new Error('Distributor / Company Name is required for explicit owner registration (or enter a Staff Invite Code to join an existing team).');
        }
        try {
          const provisioned = await provisionOwnerTenantInFirestore(
            cred.user.uid,
            cred.user.email ?? email.trim(),
            cleanName,
            orgName.trim()
          );
          const superAdminFlag = await checkIsSaasSuperAdmin(cred.user.uid);
          setDemoMode(false);
          setDemoVendorMode(false);
          setCloudSuperAdmin(superAdminFlag);
          setUser(provisioned.profile);
          setCompanyName(provisioned.companyName);
        } catch (err) {
          try {
            await cred.user.delete();
          } catch {
            await signOut(auth);
          }
          throw err;
        }
      }
      setLoading(false);
    } finally {
      isRegisteringRef.current = false;
    }
  };

  const resetPassword = async (email: string) => {
    if (!auth) throw new Error('Firebase Authentication is not configured in this build.');
    setAuthError(null);
    await sendPasswordResetEmail(auth, email.trim());
  };

  // Standard Distributor Demo: NEVER grants Parent Company Super-Admin access!
  const loginDemo = (role: UserRole = 'distributor_owner') => {
    setAuthError(null);
    setDemoMode(true);
    setDemoVendorMode(false);
    setCloudSuperAdmin(false);
    setCompanyName('Sharma Distributors (BLR)');
    setUser({
      uid: `demo-${role}`,
      email: `${role}@sharmadistributors.in`,
      displayName: role === 'retailer' ? 'Sri Venkateshwara Buyer' : 'Anand Sharma',
      role,
      tenantId: 'tenant-sharma-blr',
      branchIds: ['br-blr-01', 'br-mys-02'],
      territoryIds: ['BLR-East', 'BLR-South'],
      retailerId: role === 'retailer' ? 'ret-01' : undefined,
      active: true
    });
  };

  // Explicit Software Vendor (Parent Company) Demo — strictly separated from distributor roles
  const loginVendorDemo = () => {
    setAuthError(null);
    setDemoMode(true);
    setDemoVendorMode(true);
    setCloudSuperAdmin(false);
    setCompanyName('FlowSoftwares (Parent Platform)');
    setUser({
      uid: 'demo-platform-vendor',
      email: 'founder@distributionflow.in',
      displayName: 'Platform Owner (Vendor)',
      role: 'distributor_owner',
      tenantId: 'tenant-sharma-blr',
      branchIds: ['br-blr-01', 'br-mys-02'],
      territoryIds: ['BLR-East', 'BLR-South'],
      active: true
    });
  };

  const switchDemoRole = (role: UserRole) => {
    if (!user || !demoMode) return;
    // Switching to any distributor role automatically exits Parent Company vendor preview!
    setDemoVendorMode(false);
    setCompanyName('Sharma Distributors (BLR)');
    setUser({
      ...user,
      uid: `demo-${role}`,
      email: `${role}@sharmadistributors.in`,
      displayName: role === 'retailer' ? 'Sri Venkateshwara Buyer' : 'Anand Sharma',
      role,
      retailerId: role === 'retailer' ? 'ret-01' : undefined
    });
  };

  const toggleDemoVendorMode = (enabled: boolean) => {
    if (!demoMode) return;
    if (enabled) {
      loginVendorDemo();
    } else {
      loginDemo('distributor_owner');
    }
  };

  const logout = async () => {
    setAuthError(null);
    setDemoMode(false);
    setDemoVendorMode(false);
    setCloudSuperAdmin(false);
    if (auth && isFirebaseConfigured) {
      await signOut(auth);
    }
    setUser(null);
  };

  // Strict Parent Company isolation: distributor_owner is NEVER treated as Super-Admin
  const isSuperAdmin = demoMode ? demoVendorMode : cloudSuperAdmin;

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        demoMode,
        demoVendorMode,
        firebaseReady: isFirebaseConfigured,
        isSuperAdmin,
        authError,
        clearAuthError: () => setAuthError(null),
        companyName,
        loginWithEmail,
        registerWithEmail,
        resetPassword,
        loginDemo,
        loginVendorDemo,
        switchDemoRole,
        toggleDemoVendorMode,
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
