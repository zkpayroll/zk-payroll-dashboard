import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  buildProvenanceEntry,
  MAX_PROVENANCE_ENTRIES,
  SYSTEM_ACTOR,
  type DraftContentChecksumInput,
} from "@/lib/payroll/draftProvenance";
import type { DraftProvenanceEntry } from "@/types/models";
import { evaluatePayrollDraftLockState } from "@/lib/payroll/draftLockState";

export type DraftStatus = "draft" | "recovering" | "recovered" | "expired" | "discarded";

export interface PayrollDraft {
  id: string;
  name: string;
  employeeIds: string[];
  totalAmount: number;
  payPeriod: string;
  currency: string;
  status: DraftStatus;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  lastSavedBy?: string;
  isLocked?: boolean;
  lockedBy?: string;
  lockedAt?: string;
  lockExpiresAt?: string;
  lockReason?: string;
  recoveryToken?: string;
  error?: string;
  metadata?: Record<string, unknown>;
  /** Chain of custody entries recording who created or modified this draft. */
  provenance?: DraftProvenanceEntry[];
}

export type DraftSortField = "updatedAt" | "createdAt" | "expiresAt" | "totalAmount";
export type DraftSortDirection = "asc" | "desc";
export type DraftFilterStatus = "all" | DraftStatus;

interface PayrollDraftsStore {
  drafts: PayrollDraft[];
  activeDraftId: string | null;
  filterStatus: DraftFilterStatus;
  searchQuery: string;
  sortField: DraftSortField;
  sortDirection: DraftSortDirection;

  addDraft: (
    draft: Omit<PayrollDraft, "id" | "createdAt" | "updatedAt" | "expiresAt" | "status">,
    options?: { actor?: string },
  ) => PayrollDraft;
  updateDraft: (id: string, updates: Partial<PayrollDraft>, options?: { actor?: string }) => void;
  removeDraft: (id: string) => void;
  setActiveDraft: (id: string | null) => void;
  recoverDraft: (id: string) => void;
  discardDraft: (id: string) => void;
  setFilterStatus: (status: DraftFilterStatus) => void;
  setSearchQuery: (query: string) => void;
  setSortField: (field: DraftSortField) => void;
  toggleSortDirection: () => void;
  getFilteredDrafts: () => PayrollDraft[];
  getActiveDraft: () => PayrollDraft | null;
  getDraftProvenance: (id: string) => DraftProvenanceEntry[];
  cleanupExpired: () => void;
  lockDraft: (id: string, options: { lockedBy: string; expiresAt: string; reason?: string }) => boolean;
  unlockDraft: (id: string, options?: { actor?: string }) => boolean;
  isDraftLocked: (id: string) => boolean;
  reset: () => void;
}

const EXPIRY_HOURS = 72;

function generateId(): string {
  return `draft_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

const initialState = {
  drafts: [] as PayrollDraft[],
  activeDraftId: null as string | null,
  filterStatus: "all" as DraftFilterStatus,
  searchQuery: "",
  sortField: "updatedAt" as DraftSortField,
  sortDirection: "desc" as DraftSortDirection,
};

export const usePayrollDraftsStore = create<PayrollDraftsStore>()(
  persist(
    (set, get) => ({
      ...initialState,
      addDraft: (draftData, options) => {
        const actor = options?.actor?.trim() || SYSTEM_ACTOR;
        // Validates structural fields and throws an actionable error on bad input.
        const input: DraftContentChecksumInput = {
          name: draftData.name,
          payPeriod: draftData.payPeriod,
          currency: draftData.currency,
          employeeCount: draftData.employeeIds.length,
          totalAmount: draftData.totalAmount,
        };
        const entry = buildProvenanceEntry("created", actor, input);

        const now = new Date().toISOString();
        const expiresAt = new Date(
          Date.now() + EXPIRY_HOURS * 60 * 60 * 1000
        ).toISOString();
        const draft: PayrollDraft = {
          ...draftData,
          id: generateId(),
          status: "draft",
          createdAt: now,
          updatedAt: now,
          expiresAt,
          provenance: [entry],
        };
        set((state) => ({ drafts: [...state.drafts, draft] }));
        return draft;
      },
      updateDraft: (id, updates, options) => {
        const actor = options?.actor?.trim() || SYSTEM_ACTOR;
        set((state) => {
          const draft = state.drafts.find((d) => d.id === id);
          if (!draft) return state;
          const lock = evaluatePayrollDraftLockState(draft);
          if (
            lock.isLocked &&
            draft.lockedBy?.trim() &&
            draft.lockedBy.trim() !== actor &&
            actor !== SYSTEM_ACTOR
          ) {
            return state;
          }

          const merged = { ...draft, ...updates, updatedAt: new Date().toISOString() };
          const input: DraftContentChecksumInput = {
            name: merged.name,
            payPeriod: merged.payPeriod,
            currency: merged.currency,
            employeeCount: merged.employeeIds.length,
            totalAmount: merged.totalAmount,
          };
          const entry = buildProvenanceEntry("updated", actor, input);
          const provenance = [
            ...(draft.provenance ?? []),
            entry,
          ].slice(-MAX_PROVENANCE_ENTRIES);

          return {
            drafts: state.drafts.map((d) =>
              d.id === id ? { ...merged, provenance } : d
            ),
          };
        });
      },
      removeDraft: (id) =>
        set((state) => ({
          drafts: state.drafts.filter((d) => d.id !== id),
          activeDraftId: state.activeDraftId === id ? null : state.activeDraftId,
        })),
      setActiveDraft: (id) => set({ activeDraftId: id }),
      recoverDraft: (id) =>
        set((state) => ({
          drafts: state.drafts.map((d) =>
            d.id === id
              ? { ...d, status: "recovering" as DraftStatus, updatedAt: new Date().toISOString() }
              : d
          ),
        })),
      discardDraft: (id) =>
        set((state) => ({
          drafts: state.drafts.map((d) =>
            d.id === id
              ? { ...d, status: "discarded" as DraftStatus, updatedAt: new Date().toISOString() }
              : d
          ),
        })),
      setFilterStatus: (filterStatus) => set({ filterStatus }),
      setSearchQuery: (searchQuery) => set({ searchQuery }),
      setSortField: (sortField) => set({ sortField }),
      toggleSortDirection: () =>
        set((state) => ({
          sortDirection: state.sortDirection === "asc" ? "desc" : "asc",
        })),
      getFilteredDrafts: () => {
        const { drafts, filterStatus, searchQuery, sortField, sortDirection } = get();
        let filtered = [...drafts];

        if (filterStatus !== "all") {
          filtered = filtered.filter((d) => d.status === filterStatus);
        }

        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          filtered = filtered.filter(
            (d) =>
              d.name.toLowerCase().includes(q) ||
              d.payPeriod.toLowerCase().includes(q) ||
              d.currency.toLowerCase().includes(q)
          );
        }

        filtered.sort((a, b) => {
          const cmp = a[sortField] > b[sortField] ? 1 : a[sortField] < b[sortField] ? -1 : 0;
          return sortDirection === "desc" ? -cmp : cmp;
        });

        return filtered;
      },
      getActiveDraft: () => {
        const { drafts, activeDraftId } = get();
        return drafts.find((d) => d.id === activeDraftId) ?? null;
      },
      getDraftProvenance: (id) => {
        const { drafts } = get();
        return drafts.find((d) => d.id === id)?.provenance ?? [];
      },
      cleanupExpired: () =>
        set((state) => ({
          drafts: state.drafts.map((d) => {
            if (d.status !== "draft" && d.status !== "recovering") return d;
            if (new Date(d.expiresAt) < new Date()) {
              return { ...d, status: "expired" as DraftStatus };
            }
            return d;
          }),
        })),
      lockDraft: (id, options) => {
        const lockedBy = options.lockedBy.trim();
        if (!lockedBy) return false;
        const lockExpiry = Date.parse(options.expiresAt);
        if (!Number.isFinite(lockExpiry) || lockExpiry <= Date.now()) return false;

        let acquired = false;
        set((state) => ({
          drafts: state.drafts.map((draft) => {
            if (draft.id !== id) return draft;
            if (evaluatePayrollDraftLockState(draft).isLocked) return draft;
            acquired = true;
            return {
              ...draft,
              isLocked: true,
              lockedBy,
              lockedAt: new Date().toISOString(),
              lockExpiresAt: new Date(lockExpiry).toISOString(),
              lockReason: options.reason?.trim() || undefined,
              updatedAt: new Date().toISOString(),
            };
          }),
        }));
        return acquired;
      },
      unlockDraft: (id, options) => {
        let unlocked = false;
        set((state) => ({
          drafts: state.drafts.map((draft) => {
            if (draft.id !== id) return draft;
            const lock = evaluatePayrollDraftLockState(draft);
            if (!lock.isLocked && !draft.isLocked) return draft;
            if (
              options?.actor &&
              draft.lockedBy?.trim() &&
              draft.lockedBy.trim() !== options.actor.trim()
            ) {
              return draft;
            }
            unlocked = true;
            const { isLocked, lockedBy, lockedAt, lockExpiresAt, lockReason, ...rest } = draft;
            return rest as PayrollDraft;
          }),
        }));
        return unlocked;
      },
      isDraftLocked: (id) => {
        const draft = get().drafts.find((item) => item.id === id);
        return draft ? evaluatePayrollDraftLockState(draft).isLocked : false;
      },
      reset: () => set(initialState),
    }),
    { name: "zk-payroll-drafts" }
  )
);
