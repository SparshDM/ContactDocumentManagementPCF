// services/ServiceRequestContactsService.ts
import { PCFContext, normalizeGuid } from "./PcfTypes";
import { DV_SR } from "./DataverseConfig";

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

const cleanGuid = (id: string) => normalizeGuid(id);
const guidLiteral = (id: string) => `guid'${cleanGuid(id)}'`;

export interface ServiceRequestContactRow {
  id: string;
  contactId: string;
  contactName: string;
  verifiedLabel: string;
  statusLabel: string;
}

export class ServiceRequestContactsService {
  constructor(private readonly context: PCFContext) {}

  public async loadServiceRequestContacts(srId: string): Promise<ServiceRequestContactRow[]> {
    const sid = cleanGuid(srId);
    if (!sid) return [];

    const cols = [
      DV_SR.col.id,
      DV_SR.col.contactLookup,
      DV_SR.col.verified,
      DV_SR.col.statecode,
      DV_SR.col.createdon,
      DV_SR.col.serviceRequestLookup,
    ].join(",");

    // Try both raw guid and guid'' literal to be tolerant across envs
    const filters = [
      `${DV_SR.col.serviceRequestLookup} eq ${sid}`,
      `${DV_SR.col.serviceRequestLookup} eq ${guidLiteral(sid)}`,
    ];

    let entities: RetrieveEntity[] = [];
    let lastErr: unknown;

    for (const f of filters) {
      const query = `?$select=${cols}&$filter=${f}&$orderby=${DV_SR.col.createdon} asc`;
      try {
        const res = await this.context.webAPI.retrieveMultipleRecords(DV_SR.table, query);
        entities = (res.entities ?? []) as RetrieveEntity[];
        lastErr = null;
        break;
      } catch (e) {
        lastErr = e;
      }
    }

    if (lastErr) {
      throw lastErr instanceof Error ? lastErr : new Error("Failed to load service request contacts.");
    }

    return entities.map((e) => {
      const cid = cleanGuid(getString(e, DV_SR.col.contactLookup));
      return {
        id: getString(e, DV_SR.col.id),
        contactId: cid,
        contactName: getFormatted(e, DV_SR.col.contactLookup),
        verifiedLabel: getFormatted(e, DV_SR.col.verified),
        statusLabel: getFormatted(e, DV_SR.col.statecode),
      };
    });
  }
}
