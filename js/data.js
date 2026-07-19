/* Static fallbacks only. The backend (js/api.js) is the source of truth;
   these constants seed dropdowns before the first API round-trip. */
const STATIC = {
  triggerTypes: [
    { key: "labs", label: "Labs" },
    { key: "scheduling", label: "Scheduling" },
    { key: "admission", label: "Admission" },
    { key: "discharge", label: "Discharge" },
  ],
  intervals: ["5 Minutes", "10 Minutes", "15 Minutes", "30 Minutes", "60 Minutes"],
};
