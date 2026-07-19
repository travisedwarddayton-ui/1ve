/* Mock data model for 1VE admin — shapes mirror the Andor screenshots. */
const DB = {
  sites: [
    { id: 1, name: "Site 1" }, { id: 2, name: "Site 2" }, { id: 3, name: "Site 3" },
    { id: 4, name: "Site 4" }, { id: 5, name: "Site 5" }, { id: 6, name: "Site 6" },
  ],
  departments: [
    "Anesthetics", "Breast Screening", "Cardiology", "Ears, nose and throat (ENT)",
    "Gastroenterology", "General Surgery", "Gynecology", "Hematology",
    "MICU", "Neurology", "Nutrition and dietics",
  ],
  roles: {
    MICU: [
      { name: "MICU Attending", users: 3, desc: "Attending physician coverage for the medical intensive care unit. Always-occupied role with escalation priority.", enabled: true },
      { name: "MICU Resident", users: 1, desc: "Resident on service; receives secondary outreach for unit alerts and lab notifications.", enabled: true },
      { name: "Charge RN - MICU", users: 1, desc: "Charge nurse for the unit shift; coordinates bed management and team messaging.", enabled: true },
      { name: "MICU Fellow", users: 1, desc: "Critical-care fellow; first outreach for STEMI and stroke alert escalations.", enabled: true },
    ],
    Cardiology: [
      { name: "Cardiology On-Call", users: 2, desc: "On-call cardiologist rotation; receives STEMI activation alerts.", enabled: true },
      { name: "Cath Lab RN", users: 4, desc: "Cath lab nursing pool; activated with the STEMI on-call team.", enabled: true },
    ],
    Neurology: [
      { name: "Stroke Neurologist", users: 2, desc: "Vascular neurologist for stroke alert activations and tele-neuro consults.", enabled: true },
    ],
  },
  users: [
    "Alex Smith", "Bernard Smith", "Chad Smith", "Donald Smith", "Eric Smith",
    "Franklin Smith", "Gerald Smith", "Harold Smith", "John Smith", "Sarah Smith",
  ],
  teams: [
    { name: "Infectious Disease Team", roles: 3, users: 7, enabled: true, desc: "ID physicians and pharmacists; receives isolation-status and culture-result notifications across sites." },
    { name: "STEMI - Cardiology On-Call Team", roles: 1, users: 24, enabled: true, desc: "Activated on STEMI alerts from the ED; on-call cardiologist, cath lab nursing, and house supervisor." },
    { name: "Neurology Stroke Alert Team", roles: 2, users: 8, enabled: true, desc: "Stroke alert activation group; vascular neurology, ED charge, and imaging coordination." },
    { name: "ED Leadership Team", roles: 1, users: 34, enabled: true, desc: "Emergency department leadership distribution group for operational broadcasts and surge notices." },
    { name: "Trauma Team", roles: 1, users: 4, enabled: true, desc: "Level-1 trauma activation team; paged on trauma-alert triggers with escalating outreach." },
    { name: "Admitting Hospitalist Team", roles: 3, users: 124, enabled: true, desc: "Hospitalist admitting pool; receives bed-request and admission-order notifications." },
    { name: "Oncology Team", roles: 2, users: 11, enabled: true, desc: "Oncology service line group for treatment-plan and lab-critical notifications." },
    { name: "Plastic Surgery Team", roles: 1, users: 6, enabled: true, desc: "Plastics call group; consulted from ED and OR via team messaging." },
    { name: "Other Team", roles: 1, users: 3, enabled: true, desc: "General-purpose distribution group for cross-department coordination." },
  ],
  siteRoles: ["Respiratory Therapist - Critical Care"],
  members: [
    "ALL", "Alex Woods", "Ariana Bishop", "Bernard Shaw", "Charlie Pattinson",
    "Drew Jones", "Erica Johnson", "Frank Hollo", "Guinevere Jackson",
    "Harold Stokes", "Joshua Briscoe", "Kari Robinson",
  ],
  triggerTypes: [
    { key: "labs", label: "Labs" },
    { key: "scheduling", label: "Scheduling" },
    { key: "admission", label: "Admission" },
    { key: "discharge", label: "Discharge" },
  ],
  escalationRoles: ["MICU Fellow", "MICU Resident", "MICU Attending", "Charge RN - MICU"],
  intervals: ["5 Minutes", "10 Minutes", "15 Minutes", "30 Minutes", "60 Minutes"],
};
