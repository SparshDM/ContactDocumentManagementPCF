// services/PcfTypes.ts
import { IInputs } from "../generated/ManifestTypes";

// ✅ Use interface (eslint consistent-type-definitions)
export type PCFContext = ComponentFramework.Context<IInputs>;


// WebAPI types (PCF typing doesn't expose ExecuteResponse strongly)
export interface WebApiLike {
  retrieveMultipleRecords(
    entityLogicalName: string,
    options?: string
  ): Promise<ComponentFramework.WebApi.RetrieveMultipleResponse>;
  updateRecord(
    entityLogicalName: string,
    id: string,
    data: ComponentFramework.WebApi.Entity
  ): Promise<unknown>;
  createRecord(entityLogicalName: string, data: ComponentFramework.WebApi.Entity): Promise<unknown>;
}

// Navigation helper (for alerts)
export interface XrmNavigationLike {
  openAlertDialog(options: { text: string; title?: string }): Promise<void>;
}

// ✅ Use interface (eslint consistent-type-definitions)
interface ContextInfoShape {
  mode?: {
    contextInfo?: {
      entityId?: string;
    };
  };
  page?: {
    entityId?: string;
  };
}

// ✅ Use interface (eslint consistent-type-definitions)
interface WindowXrmShape {
  Xrm?: {
    Page?: {
      data?: {
        entity?: {
          getId?: () => string;
        };
      };
    };
    Utility?: {
      getPageContext?: () => {
        input?: { entityId?: string; entityTypeName?: string };
      };
    };
  };
}

export function isGuid(value: string | null | undefined): boolean {
  if (!value) return false;
  const v = String(value).replace(/[{}]/g, "").trim();
  const lower = v.toLowerCase();
  if (!v || lower === "undefined" || lower === "null") return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}

/**
 * Normalizes a GUID coming from PCF / Xrm (may include braces or casing).
 * Returns "" if input is not a GUID.
 */
export function normalizeGuid(value: string | null | undefined): string {
  if (!value) return "";
  const v = String(value).replace(/[{}]/g, "").trim();
  return isGuid(v) ? v.toLowerCase() : "";
}

export function getBoundRecordId(context: PCFContext): string {
  // ✅ supported binding
  const raw = context.parameters.recordIdInput?.raw ?? "";
  const id = String(raw).replace(/[{}]/g, "").trim();
  return isGuid(id) ? id : "";
}

/**
 * ✅ Reliable record id fetch for model-driven forms
 * Order:
 *  1) context.mode.contextInfo.entityId
 *  2) context.page.entityId (some hosts)
 *  3) Xrm.Utility.getPageContext().input.entityId (UCI)
 *  4) Xrm.Page.data.entity.getId() (legacy fallback)
 */

const normalizeId = (id: unknown): string => {
  if (typeof id !== "string") return "";
  return id.replace(/[{}]/g, "").trim();
};

// Try to resolve Xrm from window, parent, or top (PCF sometimes runs in an iframe context)
const getXrm = (): WindowXrmShape["Xrm"] | undefined => {
  const w = window as unknown as WindowXrmShape;
  if (w.Xrm) return w.Xrm;

  // parent/top are same-origin in model-driven apps; guard just in case
  try {
    const p = window.parent as unknown as WindowXrmShape;
    if (p && p.Xrm) return p.Xrm;
  } catch {
    // ignore
  }

  return undefined;
};


// ✅ No `any` anywhere
type ContextWithContextInfo = PCFContext & {
  mode?: PCFContext["mode"] & {
    contextInfo?: {
      entityId?: string;
      entityRecordName?: string;
      entityTypeName?: string;
    };
  };
  page?: {
    entityId?: string;
  };
  navigation?: {
    entityId?: string;
  };
};

export const getCurrentEntityId = (context: PCFContext): string => {
  // 0) Bound input (works reliably across forms)
  const bound = getBoundRecordId(context);
  if (bound) return bound;

  const ctx = context as unknown as ContextWithContextInfo;

  const candidates: unknown[] = [
    ctx.mode?.contextInfo?.entityId,
    ctx.page?.entityId,
    ctx.navigation?.entityId,
  ];

  for (const c of candidates) {
    const id = normalizeId(c);
    if (isGuid(id)) return id;
  }

  // UCI fallback
  const xrm = getXrm();
  const pageCtx = xrm?.Utility?.getPageContext?.();
  const idFromPageCtx = normalizeId(pageCtx?.input?.entityId);
  if (isGuid(idFromPageCtx)) return idFromPageCtx;

  // Legacy fallback
  const legacyId = normalizeId(xrm?.Page?.data?.entity?.getId?.());
  if (isGuid(legacyId)) return legacyId;

  return "";
};


export const getCurrentEntityLogicalName = (context: PCFContext): string => {
  const ctx = context as unknown as ContextWithContextInfo;
  const direct = (ctx.mode?.contextInfo?.entityTypeName ?? "").trim();
  if (direct) return direct;

  const xrm = getXrm();
  const pageCtx = xrm?.Utility?.getPageContext?.();
  const fromPageCtx = (pageCtx?.input?.entityTypeName ?? "").trim();
  return fromPageCtx;
};


export function getXrmNavigation(): XrmNavigationLike | undefined {
  const xrm = getXrm() as unknown as { Navigation?: XrmNavigationLike } | undefined;
  return xrm?.Navigation;
}
