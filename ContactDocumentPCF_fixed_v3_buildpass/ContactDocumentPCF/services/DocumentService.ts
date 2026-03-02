// Document Service
import { DV } from "./DataverseConfig";
import { PCFContext, normalizeGuid } from "./PcfTypes";

export interface DocumentRow {
  id: string;
  name: string;

  // Primary Contact the document is uploaded against
  contactId?: string;
  contactName?: string;

  // Lookup info (used for association display/actions)
  associatedCaseId?: string;
  associatedCaseName?: string;

  associatedServiceRequestId?: string;
  associatedServiceRequestName?: string;

  associatedReferralId?: string;
  associatedReferralName?: string;

  categoryValue?: string | null;
  subcategoryValue?: string | null;
  statusValue?: number | null;

  categoryLabel?: string;
  subcategoryLabel?: string;
  statusLabel?: string;

  expiryDate?: string;
  expiryDateRaw?: string;

  fileType?: string;
  comments?: string;

  // Conditional field for Verifications > Birth Certificate
  childCitizenship?: string;

  modifiedOn?: string;
  modifiedBy?: string;

  // Dataverse state (Active/Inactive)
  recordStateCode?: number | null;
  recordStateLabel?: string;

  // useful for grid display (optional)
  createdOn?: string;
  createdOnRaw?: string;

  modifiedOnRaw?: string;

  documentLink?: string;
}

type RetrieveEntity = Record<string, unknown>;

const getFormatted = (e: RetrieveEntity, col: string): string | undefined => {
  const key = `${col}@OData.Community.Display.V1.FormattedValue`;
  const v = e[key];
  return typeof v === "string" ? v : undefined;
};

const getString = (e: RetrieveEntity, col: string): string | undefined => {
  const v = e[col];
  return typeof v === "string" ? v : undefined;
};

const getNumber = (e: RetrieveEntity, col: string): number | null => {
  const v = e[col];
  if (typeof v === "number") return v;
  if (typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v))) return Number(v);
  return null;
};

const toDateOnly = (isoOrDate: string | undefined): string => {
  if (!isoOrDate) return "";
  return String(isoOrDate).substring(0, 10);
};

const cleanGuid = (id: string): string => normalizeGuid(id);
const guidLiteral = (id: string): string => `guid'${cleanGuid(id)}'`;

export class DocumentService {
  constructor(private readonly context: PCFContext) {}

  private buildCols(): string {
    const cols = [
      DV.col.id,
      DV.col.name,
      // include contact lookup so non-contact grids can show "Contact" column
      DV.col.contact,
      DV.col.category,
      DV.col.subcategory,
      DV.col.documentStatus,
      DV.col.expiryDate,
      DV.col.fileType,
      DV.col.comments,
      DV.col.childCitizenship,
      DV.col.documentLink,
      // include case lookup so we can show Associated Case when "Show All" is enabled
      DV.col.caseLookup,
      // include Service Request lookup so we can show Associated Service Request when "Show All" is enabled
      DV.col.serviceRequestLookup,
      // include Referral lookup so we can show Associated Referral when "Show All" is enabled
      DV.col.referralLookup,
      DV.col.modifiedon,
      DV.col.modifiedby,
      DV.col.statecode,
    ]
      .filter((c) => !!c && !String(c).includes("___FILL"))
      .join(",");
    return cols;
  }

  private async retrieveAll(entityLogicalName: string, options: string): Promise<RetrieveEntity[]> {
  const all: RetrieveEntity[] = [];
  let next: string | undefined = options;

  for (let i = 0; i < 200; i++) {
    // ✅ Explicit type fixes TS7022
    const res: ComponentFramework.WebApi.RetrieveMultipleResponse =
      await this.context.webAPI.retrieveMultipleRecords(entityLogicalName, next);

    const entities = (res.entities ?? []) as RetrieveEntity[];
    all.push(...entities);

    // ✅ nextLink typing varies across PCF versions, so read safely
    const nextLink = (res as unknown as { nextLink?: string }).nextLink;
    if (!nextLink) break;
    next = nextLink;
  }

  return all;
}


  private async loadByLookup(lookupCol: string, id: string, showAll: boolean): Promise<DocumentRow[]> {
    const clean = cleanGuid(id);
    if (!clean) return [];

    const cols = this.buildCols();
    const orderBy = `$orderby=${DV.col.modifiedon} desc`;

    const filterBases = [`${lookupCol} eq ${clean}`, `${lookupCol} eq ${guidLiteral(clean)}`];

    let lastErr: unknown;

    for (const base of filterBases) {
      // Preferred: respect Active Only when showAll === false
      const activeFilter = !showAll && DV.col.statecode ? `${base} and ${DV.col.statecode} eq 0` : base;
      const q1 = `?$select=${cols}&$filter=${activeFilter}&${orderBy}`;

      try {
        const r1 = await this.context.webAPI.retrieveMultipleRecords(DV.table, q1);
        const e1 = (r1.entities ?? []) as RetrieveEntity[];
        if (e1.length > 0) return e1.map((e) => this.mapRow(e));

        // ✅ Key fix: if active-only returned 0, retry once *without* statecode filter.
        // This prevents “0 rows” when records exist but statecode handling is inconsistent in the environment.
        if (!showAll && DV.col.statecode) {
          const q2 = `?$select=${cols}&$filter=${base}&${orderBy}`;
          const r2 = await this.context.webAPI.retrieveMultipleRecords(DV.table, q2);
          const e2 = (r2.entities ?? []) as RetrieveEntity[];
          return e2.map((e) => this.mapRow(e));
        }

        // showAll=true and no rows
        return [];
      } catch (e) {
        lastErr = e;
      }
    }

    throw lastErr instanceof Error ? lastErr : new Error("Failed to load documents.");
  }

  private async countByLookup(lookupCol: string, id: string, showAll: boolean): Promise<number> {
    const clean = cleanGuid(id);
    if (!clean) return 0;

    const filterBases = [
      `${lookupCol} eq ${clean}`,
      `${lookupCol} eq ${guidLiteral(clean)}`,
    ];

    for (const filterBase of filterBases) {
      const filter = showAll ? filterBase : `${filterBase} and ${DV.col.statecode} eq 0`;

      // Attempt server-side count first
      try {
        const countQuery = `?$select=${DV.col.id}&$filter=${filter}&$top=1&$count=true`;
        const res = await this.context.webAPI.retrieveMultipleRecords(DV.table, countQuery);
        const anyRes = res as unknown as Record<string, unknown>;
        const c1 = anyRes["@odata.count"];
        const c2 = anyRes["@Microsoft.Dynamics.CRM.totalrecordcount"];
        const c3 = (anyRes as { totalRecordCount?: unknown }).totalRecordCount;

        const pick = (v: unknown): number | null =>
          typeof v === "number" && Number.isFinite(v) ? v : null;

        const n = pick(c1) ?? pick(c2) ?? pick(c3);
        if (typeof n === "number") return n;
      } catch {
        // ignore and fall back to paging count
      }

      // Fallback: page through and count ids
      try {
        const q = `?$select=${DV.col.id}&$filter=${filter}`;
        const entities = await this.retrieveAll(DV.table, q);
        return entities.length;
      } catch {
        // try next filter style
      }
    }

    return 0;
  }

  public async loadByContact(contactId: string, showAll: boolean): Promise<DocumentRow[]> {
    return this.loadByLookup(DV.col.contact, contactId, showAll);
  }

  public async loadByCase(caseId: string, showAll: boolean): Promise<DocumentRow[]> {
    return this.loadByLookup(DV.col.caseLookup, caseId, showAll);
  }

  public async loadByServiceRequest(serviceRequestId: string, showAll: boolean): Promise<DocumentRow[]> {
    return this.loadByLookup(DV.col.serviceRequestLookup, serviceRequestId, showAll);
  }

  public async loadByReferral(referralId: string, showAll: boolean): Promise<DocumentRow[]> {
    return this.loadByLookup(DV.col.referralLookup, referralId, showAll);
  }

  public async getCountByContact(contactId: string, showAll: boolean): Promise<number> {
    return this.countByLookup(DV.col.contact, contactId, showAll);
  }

  public async getCountByCase(caseId: string, showAll: boolean): Promise<number> {
    return this.countByLookup(DV.col.caseLookup, caseId, showAll);
  }

  public async getCountByServiceRequest(serviceRequestId: string, showAll: boolean): Promise<number> {
    return this.countByLookup(DV.col.serviceRequestLookup, serviceRequestId, showAll);
  }

  public async getCountByReferral(referralId: string, showAll: boolean): Promise<number> {
    return this.countByLookup(DV.col.referralLookup, referralId, showAll);
  }

  public async updateRow(id: string, patch: ComponentFramework.WebApi.Entity): Promise<void> {
    await this.context.webAPI.updateRecord(DV.table, id, patch);
  }

  /**
   * Best-effort helper to locate the most recently created document matching the upload inputs.
   * This allows us to update extra fields (like Child Citizenship) even when the upload API doesn't return the created id.
   */
  public async tryFindLatestUploadedDocumentId(args: {
    contactId: string;
    fileName: string;
    category: string;
    subcategory: string;
  }): Promise<string | null> {
    const contactId = cleanGuid(args.contactId);
    if (!contactId) return null;

    const fileName = (args.fileName ?? "").trim().replace(/'/g, "''");
    const category = (args.category ?? "").trim().replace(/'/g, "''");
    const subcategory = (args.subcategory ?? "").trim().replace(/'/g, "''");

    // Filter by contact + (name/category/subcategory) and pick the latest.
    // Use both raw guid and guid literal styles to be safe.
    const bases = [
      `${DV.col.contact} eq ${contactId}`,
      `${DV.col.contact} eq ${guidLiteral(contactId)}`,
    ];

    for (const b of bases) {
      const filter = [
        b,
        `${DV.col.name} eq '${fileName}'`,
        `${DV.col.category} eq '${category}'`,
        `${DV.col.subcategory} eq '${subcategory}'`,
      ].join(" and ");

      const q = `?$select=${DV.col.id}&$filter=${filter}&$orderby=${DV.col.createdon} desc&$top=1`;
      try {
        const res = await this.context.webAPI.retrieveMultipleRecords(DV.table, q);
        const ent = (res.entities ?? []) as RetrieveEntity[];
        if (ent.length > 0) {
          const id = getString(ent[0], DV.col.id);
          return id ? cleanGuid(id) : null;
        }
      } catch {
        // try next style
      }
    }

    return null;
  }

  /**
   * Associate a document to a Case by setting the Case lookup on the document record.
   * This is used from the "Associated Contact Documents" tab when a user clicks "Associate".
   */
  public async associateToCase(documentId: string, caseId: string): Promise<void> {
    await this.updateCaseLookup(documentId, caseId);
  }

  /**
   * Remove the Case association from a document by clearing the Case lookup.
   * This is used from the "Case Documents" tab when a user clicks "Remove/Disassociate".
   */
  public async disassociateFromCase(documentId: string): Promise<void> {
    await this.updateCaseLookup(documentId, null);
  }

  /**
   * Associate a document to a Service Request by setting the Service Request lookup on the document record.
   */
  public async associateToServiceRequest(documentId: string, serviceRequestId: string): Promise<void> {
    await this.updateServiceRequestLookup(documentId, serviceRequestId);
  }

  /**
   * Remove the Service Request association from a document by clearing the Service Request lookup.
   */
  public async disassociateFromServiceRequest(documentId: string): Promise<void> {
    await this.updateServiceRequestLookup(documentId, null);
  }

  /** Associate a document to a Referral by setting the Referral lookup on the document record. */
  public async associateToReferral(documentId: string, referralId: string): Promise<void> {
    await this.updateReferralLookup(documentId, referralId);
  }

  /** Remove the Referral association from a document by clearing the Referral lookup. */
  public async disassociateFromReferral(documentId: string): Promise<void> {
    await this.updateReferralLookup(documentId, null);
  }

  private async updateReferralLookup(documentId: string, referralIdOrNull: string | null): Promise<void> {
    const docId = cleanGuid(documentId);
    const refId = referralIdOrNull ? cleanGuid(referralIdOrNull) : "";

    if (!docId) throw new Error("Document id is missing.");
    if (referralIdOrNull && !refId) throw new Error("Referral id is missing.");

    // NOTE: @odata.bind requires the entity set name. In many environments it is pluralized.
    // We try a few reasonable candidates, then fall back to setting the raw lookup value.
    const bindEntitySets = ["mcg_referrals", "mcg_referral", "mcg_referrales"];
    const bindKeys = ["mcg_referral@odata.bind", "mcg_Referral@odata.bind"];
    const bindValues = referralIdOrNull
      ? bindEntitySets.map((s) => `/${s}(${refId})`)
      : [null];

    let lastErr: unknown = null;

    for (const key of bindKeys) {
      for (const bindValue of bindValues) {
        try {
          const patch: ComponentFramework.WebApi.Entity = {};
          (patch as Record<string, unknown>)[key] = bindValue;
          await this.context.webAPI.updateRecord(DV.table, docId, patch);
          return;
        } catch (e) {
          lastErr = e;
        }
      }
    }

    // Final fallback: try setting the raw lookup value field
    try {
      if (DV.col.referralLookup) {
        const patch2: ComponentFramework.WebApi.Entity = {};
        (patch2 as Record<string, unknown>)[DV.col.referralLookup] = referralIdOrNull ? refId : null;
        await this.context.webAPI.updateRecord(DV.table, docId, patch2);
        return;
      }
    } catch (e) {
      lastErr = e;
    }

    const msg = lastErr instanceof Error ? lastErr.message : "Unable to update referral association.";
    throw new Error(msg);
  }

  private async updateServiceRequestLookup(
    documentId: string,
    serviceRequestIdOrNull: string | null,
  ): Promise<void> {
    const docId = cleanGuid(documentId);
    const srId = serviceRequestIdOrNull ? cleanGuid(serviceRequestIdOrNull) : "";

    if (!docId) throw new Error("Document id is missing.");
    if (serviceRequestIdOrNull && !srId)
      throw new Error("Service Request id is missing.");

    const bindValue = serviceRequestIdOrNull ? `/mcg_servicerequests(${srId})` : null;

    // Primary expected schema name is mcg_servicerequest
    const bindKeys = [
      "mcg_servicerequest@odata.bind",
      "mcg_ServiceRequest@odata.bind",
    ];

    let lastErr: unknown = null;

    for (const key of bindKeys) {
      try {
        const patch: ComponentFramework.WebApi.Entity = {};
        (patch as Record<string, unknown>)[key] = bindValue;
        await this.context.webAPI.updateRecord(DV.table, docId, patch);
        return;
      } catch (e) {
        lastErr = e;
      }
    }

    // Final fallback: try setting the raw lookup value field
    try {
      if (DV.col.serviceRequestLookup) {
        const patch2: ComponentFramework.WebApi.Entity = {};
        (patch2 as Record<string, unknown>)[DV.col.serviceRequestLookup] = serviceRequestIdOrNull ? srId : null;
        await this.context.webAPI.updateRecord(DV.table, docId, patch2);
        return;
      }
    } catch (e) {
      lastErr = e;
    }

    const msg =
      lastErr instanceof Error
        ? lastErr.message
        : "Unable to update service request association.";
    throw new Error(msg);
  }

  private async updateCaseLookup(documentId: string, caseIdOrNull: string | null): Promise<void> {
    const docId = cleanGuid(documentId);
    const caseId = caseIdOrNull ? cleanGuid(caseIdOrNull) : "";

    if (!docId) throw new Error("Document id is missing.");
    if (caseIdOrNull && !caseId) throw new Error("Case id is missing.");

    const bindValue = caseIdOrNull ? `/incidents(${caseId})` : null;

    // Most environments: lookup logical name is mcg_case → bind via mcg_case@odata.bind
    // Add a few safe fallbacks to avoid breaking if the lookup schema name differs.
    const bindKeys = [
      "mcg_case@odata.bind",
      "mcg_Case@odata.bind",
      "mcg_incident@odata.bind",
      "mcg_Incident@odata.bind",
    ];

    let lastErr: unknown = null;

    for (const key of bindKeys) {
      try {
        const patch: ComponentFramework.WebApi.Entity = {};
        (patch as Record<string, unknown>)[key] = bindValue;
        await this.context.webAPI.updateRecord(DV.table, docId, patch);
        return;
      } catch (e) {
        lastErr = e;
      }
    }

    // Final fallback: try setting the raw lookup value field (some environments accept this)
    try {
      if (DV.col.caseLookup) {
        const patch2: ComponentFramework.WebApi.Entity = {};
        (patch2 as Record<string, unknown>)[DV.col.caseLookup] = caseIdOrNull ? caseId : null;
        await this.context.webAPI.updateRecord(DV.table, docId, patch2);
        return;
      }
    } catch (e) {
      lastErr = e;
    }

    const msg = lastErr instanceof Error ? lastErr.message : "Unable to update case association.";
    throw new Error(msg);
  }

  private mapRow(e: RetrieveEntity): DocumentRow {
    const createdRaw = DV.col.createdon ? getString(e, DV.col.createdon) : undefined;
    const createdLabel = createdRaw && DV.col.createdon ? getFormatted(e, DV.col.createdon) ?? toDateOnly(createdRaw) : undefined;

    const modifiedRaw = DV.col.modifiedon ? getString(e, DV.col.modifiedon) : undefined;
    const expiryRaw =
      DV.col.expiryDate && !DV.col.expiryDate.includes("___FILL")
        ? getString(e, DV.col.expiryDate)
        : undefined;

    const expiryFormatted =
      expiryRaw && DV.col.expiryDate
        ? getFormatted(e, DV.col.expiryDate) ?? toDateOnly(expiryRaw)
        : undefined;

    return {
      id: getString(e, DV.col.id) ?? "",
      name: getString(e, DV.col.name) ?? "",

      contactId: DV.col.contact ? getString(e, DV.col.contact) : undefined,
      contactName: DV.col.contact ? getFormatted(e, DV.col.contact) : undefined,

      associatedCaseId: DV.col.caseLookup ? getString(e, DV.col.caseLookup) : undefined,
      associatedCaseName: DV.col.caseLookup ? getFormatted(e, DV.col.caseLookup) : undefined,

      associatedServiceRequestId: DV.col.serviceRequestLookup
        ? getString(e, DV.col.serviceRequestLookup)
        : undefined,
      associatedServiceRequestName: DV.col.serviceRequestLookup
        ? getFormatted(e, DV.col.serviceRequestLookup)
        : undefined,

      associatedReferralId: DV.col.referralLookup ? getString(e, DV.col.referralLookup) : undefined,
      associatedReferralName: DV.col.referralLookup ? getFormatted(e, DV.col.referralLookup) : undefined,

      categoryValue: DV.col.category ? (getString(e, DV.col.category) ?? null) : null,
      subcategoryValue: DV.col.subcategory ? (getString(e, DV.col.subcategory) ?? null) : null,
      statusValue:
        DV.col.documentStatus && !DV.col.documentStatus.includes("___FILL")
          ? getNumber(e, DV.col.documentStatus)
          : null,

      categoryLabel: DV.col.category
  ? (getFormatted(e, DV.col.category) ?? getString(e, DV.col.category))
  : undefined,

subcategoryLabel: DV.col.subcategory
  ? (getFormatted(e, DV.col.subcategory) ?? getString(e, DV.col.subcategory))
  : undefined,
      statusLabel:
        DV.col.documentStatus && !DV.col.documentStatus.includes("___FILL")
          ? getFormatted(e, DV.col.documentStatus)
          : undefined,

      expiryDate: expiryFormatted,
      expiryDateRaw: toDateOnly(expiryRaw),

      fileType:
        DV.col.fileType && !DV.col.fileType.includes("___FILL")
          ? getFormatted(e, DV.col.fileType) ?? getString(e, DV.col.fileType)
          : undefined,

      comments:
        DV.col.comments && !DV.col.comments.includes("___FILL") ? getString(e, DV.col.comments) : undefined,

      childCitizenship:
        DV.col.childCitizenship && !DV.col.childCitizenship.includes("___FILL")
          ? getString(e, DV.col.childCitizenship)
          : undefined,

      modifiedOn:
        DV.col.modifiedon ? getFormatted(e, DV.col.modifiedon) ?? modifiedRaw : undefined,
      modifiedBy: DV.col.modifiedby ? getFormatted(e, DV.col.modifiedby) : undefined,

      modifiedOnRaw: modifiedRaw,

      recordStateCode: DV.col.statecode ? getNumber(e, DV.col.statecode) : null,
      recordStateLabel: DV.col.statecode ? getFormatted(e, DV.col.statecode) : undefined,

      createdOn: createdLabel,
      createdOnRaw: createdRaw,

      documentLink: DV.col.documentLink ? getString(e, DV.col.documentLink) : undefined,
    };
  }
}
