// services/CaseHouseholdService.ts
import { PCFContext } from "./PcfTypes";
import { DV_CASE } from "./DataverseConfig";

type RetrieveEntity = Record<string, unknown>;

const getFormatted = (e: RetrieveEntity, col: string): string => {
  const key = `${col}@OData.Community.Display.V1.FormattedValue`;
  const v = e[key];
  return typeof v === "string" ? v : "";
};

const getString = (e: RetrieveEntity, col: string): string => {
  const v = e[col];
  return typeof v === "string" ? v : "";
};

const cleanGuid = (id: string) => String(id || "").replace(/[{}]/g, "").trim();
const guidLiteral = (id: string) => `guid'${cleanGuid(id)}'`;

export interface CaseContactRow {
  id: string;
  contactName: string;
  relationship: string;
  status: string;
  contactId: string; 
}

export class CaseHouseholdService {
  constructor(private readonly context: PCFContext) {}

  public async loadCaseContacts(caseId: string): Promise<CaseContactRow[]> {
    const cid = cleanGuid(caseId);
    if (!cid) return [];

    const cols = [
      DV_CASE.col.id,
      DV_CASE.col.contactLookup,
      DV_CASE.col.relationship,
      DV_CASE.col.statecode,
      DV_CASE.col.createdon,
      DV_CASE.col.caseLookup,
    ].join(",");

    const filters = [
      `${DV_CASE.col.caseLookup} eq ${cid}`,
      `${DV_CASE.col.caseLookup} eq ${guidLiteral(cid)}`,
    ];

    let entities: RetrieveEntity[] = [];
    let lastErr: unknown;
    let success = false;

    for (const f of filters) {
      const query = `?$select=${cols}&$filter=${f}&$orderby=${DV_CASE.col.createdon} asc`;
      try {
        const res = await this.context.webAPI.retrieveMultipleRecords(DV_CASE.table, query);
        entities = (res.entities ?? []) as RetrieveEntity[];
        success = true;
        break;
      } catch (e) {
        lastErr = e;
      }
    }

    if (!success && lastErr) {
      throw lastErr;
    }

    return entities.map((e) => ({
      id: getString(e, DV_CASE.col.id),
      contactName: getFormatted(e, DV_CASE.col.contactLookup),
      relationship: getFormatted(e, DV_CASE.col.relationship),
      status: getFormatted(e, DV_CASE.col.statecode),
      contactId: cleanGuid(String((e["_mcg_contact_value"] ?? "").toString())),
    }));
  }
}
