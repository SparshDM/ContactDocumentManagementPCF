import { DV_REF } from "./DataverseConfig";
import { PCFContext, normalizeGuid } from "./PcfTypes";

export interface ReferralContactRow {
  id: string;
  contactId: string;
  contactName: string;
  verifiedLabel?: string;
  createdOn?: string;
  stateLabel?: string;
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

export class ReferralContactsService {
  constructor(private readonly context: PCFContext) {}

  public async loadByReferral(referralId: string): Promise<ReferralContactRow[]> {
    const rid = normalizeGuid(referralId ?? "");
    if (!rid) return [];

    const select = [
      DV_REF.col.id,
      DV_REF.col.contactLookup,
      DV_REF.col.verified,
      DV_REF.col.createdon,
      DV_REF.col.statecode,
    ].join(",");

    // Same pattern as SR: try both guid styles.
    const filters = [
      `${DV_REF.col.referralLookup} eq ${rid}`,
      `${DV_REF.col.referralLookup} eq guid'${rid}'`,
    ];

    let lastErr: unknown;

    for (const f of filters) {
      const q = `?$select=${select}&$filter=${f}&$orderby=${DV_REF.col.createdon} desc`;
      try {
        const res = await this.context.webAPI.retrieveMultipleRecords(DV_REF.table, q);
        const ents = (res.entities ?? []) as RetrieveEntity[];
        return ents.map((e) => {
          const contactId = normalizeGuid(getString(e, DV_REF.col.contactLookup) ?? "");
          return {
            id: getString(e, DV_REF.col.id) ?? "",
            contactId,
            contactName: getFormatted(e, DV_REF.col.contactLookup) ?? "",
            verifiedLabel: getFormatted(e, DV_REF.col.verified) ?? undefined,
            createdOn: getFormatted(e, DV_REF.col.createdon) ?? getString(e, DV_REF.col.createdon),
            stateLabel: getFormatted(e, DV_REF.col.statecode) ?? undefined,
          };
        });
      } catch (err) {
        lastErr = err;
      }
    }

    throw lastErr instanceof Error ? lastErr : new Error("Unable to load referral contacts.");
  }
}
