// Expense Register (/expenses): asset costs, paid reimbursements and settled tours in one list.
// The company comes from the signed-in user (a Super Admin's from X-Company-Id), so no scope is sent here.
import axios from "./SuperAdmin_axios";

export const expenseApi = {
  /**
   * { from?, to?, source?, branch_id?, department?, search?, page?, page_size? }
   * → { items, total, totals: { all, asset, reimbursement, tour, estimated }, filters: { branches, departments } }
   */
  list: (params) => axios.get("/expenses", { params }).then((res) => res.data),
  /** Opens a bill in a new tab (read through the API: the storage address is private). */
  openBill: async (source, id, index) => {
    const tab = window.open("", "_blank"); // opened now, while the click still allows it
    try {
      const res = await axios.get(`/expenses/${source}/${encodeURIComponent(id)}/files/${index}`, {
        responseType: "blob",
      });
      const url = URL.createObjectURL(res.data);
      if (tab) tab.location.href = url;
      else window.open(url, "_blank");
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      tab?.close();
      throw err;
    }
  },
};

export default expenseApi;
