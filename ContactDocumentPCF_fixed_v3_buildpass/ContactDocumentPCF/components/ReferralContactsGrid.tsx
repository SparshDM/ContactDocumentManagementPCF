import * as React from "react";
import { PCFContext, normalizeGuid } from "../services/PcfTypes";
import { ReferralContactsService, ReferralContactRow } from "../services/ReferralContactsService";

interface Props {
  context: PCFContext;
  referralId: string;
  selectedContactId: string;
  onSelectContact: (contactId: string) => void;
}

export const ReferralContactsGrid: React.FC<Props> = ({
  context,
  referralId,
  selectedContactId,
  onSelectContact,
}) => {
  const svc = React.useMemo(() => new ReferralContactsService(context), [context]);

  const entityId = React.useMemo(() => {
    const anyCtx = context as unknown as { page?: { entityId?: string } };
    const id = anyCtx?.page?.entityId ?? "";
    return normalizeGuid(id);
  }, [context]);

  const [rows, setRows] = React.useState<ReferralContactRow[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    if (!entityId) {
      setRows([]);
      setError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const data = await svc.loadByReferral(entityId);
      setRows(data);
    } catch (e) {
      setRows([]);
      setError(e instanceof Error ? e.message : "Unable to load referral contacts.");
    } finally {
      setLoading(false);
    }
  }, [entityId, svc]);

  React.useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="mcg-caseContacts">
      <div className="mcg-caseContactsHeader">Referral Contacts</div>

      {error && <div className="mcg-errorBanner">{error}</div>}

      {!entityId ? (
        <div className="mcg-empty">Save the referral to load contacts.</div>
      ) : loading ? (
        <div className="mcg-loading">Loading…</div>
      ) : rows.length === 0 ? (
        <div className="mcg-empty">No referral contacts found.</div>
      ) : (
        <div className="mcg-tableWrap">
          <table className="mcg-table">
            <thead>
              <tr>
                <th>Contact</th>
                <th>Verified</th>
                <th>Created On</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const selected = normalizeGuid(selectedContactId) === normalizeGuid(r.contactId);
                return (
                  <tr
                    key={r.id}
                    className={selected ? "mcg-rowSelected" : ""}
                    style={{ cursor: "pointer" }}
                    onClick={() => onSelectContact(r.contactId)}
                  >
                    <td className="mcg-cellEllipsis">{r.contactName}</td>
                    <td>{r.verifiedLabel ?? ""}</td>
                    <td>{r.createdOn ?? ""}</td>
                    <td>{r.stateLabel ?? ""}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
