import * as S from "../store.js";
import { fmtDate } from "../util.js";
export const EXPENSE_CATS = ["Fuel", "Driver bata", "Toll & permits", "Parking", "Food", "Accommodation", "Jeep safari", "Boating", "Campfire", "Activities", "Repairs", "Other"];
export const PAY_MODES = ["Cash", "UPI", "Bank transfer", "Cheque", "Card"];
export const DOC_KINDS = ["Agreement", "Invoice", "Poster", "Image", "PDF", "Other"];
export const opts = list => list.map(v => [v, v]);
export function tripLabel(t) { return (t.customer || "Trip") + " · " + (t.route || "") + " · " + fmtDate(t.from); }
export function tripOptions(blank = "— choose a trip —") {
  return [["", blank], ...S.live("trips").sort((a, b) => b.from.localeCompare(a.from)).map(t => [t.id, tripLabel(t)])];
}
export const unitLabel = id => { const u = window.Board.unitById(id); return u ? u.label + (u.reg ? " (" + u.reg + ")" : "") : id; };
