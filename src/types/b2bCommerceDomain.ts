import type { PaymentMode } from './erpDomain';

export type B2bDataMode = 'LIVE' | 'DEMO_SANDBOX';

export type B2bPartyRole = 'DISTRIBUTOR' | 'RETAILER';

export type B2bInviteDirection = 'DISTRIBUTOR_TO_RETAILER' | 'RETAILER_TO_DISTRIBUTOR';

export type B2bInviteStatus =
  | 'PENDING_INVITEE'
  | 'AWAITING_INITIATOR_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'EXPIRED'
  | 'CANCELLED';

export interface B2bBusinessInvitation {
  id: string; // Same as inviteCode (e.g. B2B-DF01-9X4K2P)
  inviteCode: string;
  secureToken: string;
  direction: B2bInviteDirection;
  initiatorTenantId: string;
  initiatorBusinessName: string;
  initiatorGstin?: string;
  initiatorCity?: string;
  initiatorPhone?: string;
  initiatorRole: B2bPartyRole;
  targetBusinessNameHint?: string;
  targetPhoneHint?: string;
  // Populated once the invited party responds & accepts
  responderTenantId?: string;
  responderBusinessName?: string;
  responderGstin?: string;
  responderCity?: string;
  responderPhone?: string;
  responderAcceptedAtIst?: string;
  responderAcceptedBy?: string;
  // Initiator final approval (strict two-party approval!)
  initiatorApprovedAtIst?: string;
  initiatorApprovedBy?: string;
  connectionId?: string;
  status: B2bInviteStatus;
  rejectionReason?: string;
  createdAtIst: string;
  expiresAtIso: string; // YYYY-MM-DD IST
  expiresAtMs: number;
  createdByUid: string;
  createdByName: string;
  dataMode: B2bDataMode;
}

export type B2bConnectionStatus = 'ACTIVE' | 'SUSPENDED' | 'TERMINATED';

export interface B2bConnectionCommercialTerms {
  priceListId: string;
  priceListName: string;
  creditLimitINR: number;
  paymentTermsDays: number;
  allowedPaymentModes: PaymentMode[];
  deliveryTerritory: string;
  deliveryScheduleNote?: string;
  minOrderValueINR: number;
  allowPartialFulfilment: boolean;
  defaultDiscountPercent?: number;
  updatedAtIst: string;
  updatedBy: string;
}

export interface B2bConnectionHistoryEntry {
  id: string;
  timestampIst: string;
  actorTenantId: string;
  actorName: string;
  action:
    | 'INVITE_SENT'
    | 'INVITEE_ACCEPTED'
    | 'CONNECTION_APPROVED'
    | 'TERMS_UPDATED'
    | 'SUSPENDED'
    | 'REACTIVATED'
    | 'TERMINATED';
  summary: string;
  reason?: string;
}

export interface B2bBusinessConnection {
  id: string; // Deterministic `${distributorTenantId}__${retailerTenantId}`
  distributorTenantId: string;
  distributorBusinessName: string;
  distributorGstin?: string;
  distributorCity?: string;
  distributorPhone?: string;
  retailerTenantId: string;
  retailerBusinessName: string;
  retailerGstin?: string;
  retailerCity?: string;
  retailerPhone?: string;
  inviteCode: string;
  status: B2bConnectionStatus;
  statusReason?: string;
  terms: B2bConnectionCommercialTerms;
  connectedAtIst: string;
  updatedAtIst: string;
  history: B2bConnectionHistoryEntry[];
  dataMode: B2bDataMode;
}

export type B2bOrderLifecycleState =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'ACCEPTED'
  | 'ALLOCATED'
  | 'DISPATCHED'
  | 'DELIVERED'
  | 'INVOICED'
  | 'PARTIALLY_PAID'
  | 'PAID'
  | 'CLOSED'
  | 'REJECTED'
  | 'CANCELLED';

export type B2bClaimCategory =
  | 'DAMAGED'
  | 'EXPIRED'
  | 'SHORT_DELIVERY'
  | 'WRONG_ITEM'
  | 'MISSING_SCHEME'
  | 'INVOICE_DISCREPANCY';

export interface B2bAuditLogEntry {
  id: string;
  timestampIst: string;
  connectionId?: string;
  inviteCode?: string;
  distributorTenantId: string;
  retailerTenantId: string;
  actorTenantId: string;
  actorUid: string;
  actorName: string;
  action: string;
  summary: string;
  reason?: string;
  dataMode: B2bDataMode;
}
