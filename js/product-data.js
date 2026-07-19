/* Mock data for the 1VE product experience (UI-only, no backend).
   Fictional — no PHI. */
const PATIENT = {
  name: "Maria Alvarez",
  first: "Maria",
  dob: "1984-03-22",
  mrn: "MRN 4820193",
  avatar: "MA",
  pcp: "Dr. Ellen Chen",
  plan: "BlueCare PPO",
  vitals: { hr: 74, bp: "118/76", spo2: 98, temp: 98.4 },
};

const CARE_TEAM = [
  { name: "Dr. Ellen Chen", role: "Primary Care Physician", avatar: "EC", online: true },
  { name: "Priya Nair, RN", role: "Care Coordinator", avatar: "PN", online: true },
  { name: "Dr. Marcus Reed", role: "Cardiology", avatar: "MR", online: false },
];

const APPOINTMENTS = [
  { id: "a1", kind: "Video Visit", provider: "Dr. Ellen Chen", specialty: "Primary Care",
    when: "Today, 2:30 PM", status: "ready", reason: "Follow-up — hypertension" },
  { id: "a2", kind: "In Person", provider: "Dr. Marcus Reed", specialty: "Cardiology",
    when: "Apr 18, 9:15 AM", status: "scheduled", reason: "Echocardiogram review" },
];

// Digital Front Door quick actions
const FRONT_DOOR = [
  { key: "visit", icon: "video", label: "Start a Video Visit", sub: "See a provider now" },
  { key: "triage", icon: "stethoscope", label: "Symptom Checker", sub: "Get guided care advice" },
  { key: "schedule", icon: "calendar", label: "Schedule", sub: "Book an appointment" },
  { key: "messages", icon: "chat", label: "Messages", sub: "Message your care team" },
  { key: "records", icon: "folder", label: "Health Records", sub: "Results, meds, history" },
  { key: "billing", icon: "card", label: "Pay a Bill", sub: "$40.00 due" },
];

// Symptom triage flow
const TRIAGE = {
  start: "q_area",
  nodes: {
    q_area: { q: "What's bothering you today?", opts: [
      { label: "Cough or cold symptoms", next: "q_fever" },
      { label: "Chest pain or pressure", next: "r_ed" },
      { label: "Blood pressure concern", next: "q_bp" },
      { label: "Skin rash", next: "r_evisit" },
    ]},
    q_fever: { q: "Do you have a fever over 100.4°F?", opts: [
      { label: "Yes", next: "r_video" },
      { label: "No", next: "r_evisit" },
    ]},
    q_bp: { q: "What was your most recent reading?", opts: [
      { label: "Above 160/100", next: "r_video" },
      { label: "130–160 / 85–100", next: "r_video" },
      { label: "Below 130/85", next: "r_evisit" },
    ]},
    r_ed: { result: true, level: "emergency", title: "Seek emergency care",
      body: "Chest pain or pressure can be serious. Call 911 or go to the nearest emergency department now." },
    r_video: { result: true, level: "video", title: "A video visit is recommended",
      body: "Based on your answers, connect with a provider by video today. Your care team can evaluate and prescribe if needed." },
    r_evisit: { result: true, level: "evisit", title: "An e-visit will do",
      body: "You can send your details to your care team and get a response within 2 hours — no appointment needed." },
  },
};

// Provider Care Team Dashboard
const PROVIDER = { name: "Dr. Ellen Chen", role: "Primary Care — MICU coverage", avatar: "EC" };

const QUEUE = [
  { id: "q1", name: "Maria Alvarez", mrn: "4820193", reason: "HTN follow-up", wait: "waiting 2m", acuity: "routine", state: "ready", modality: "Video" },
  { id: "q2", name: "James Okafor", mrn: "3391820", reason: "Post-op check", wait: "waiting 6m", acuity: "routine", state: "ready", modality: "Video" },
  { id: "q3", name: "Lena Petrov", mrn: "5540021", reason: "Chest pain triage", wait: "waiting 1m", acuity: "urgent", state: "ready", modality: "Video" },
  { id: "q4", name: "Sam Whitfield", mrn: "2210984", reason: "Med refill", wait: "e-visit", acuity: "low", state: "async", modality: "e-Visit" },
];

const CENSUS = [
  { bed: "MICU-04", name: "Robert Dunn", status: "Critical", note: "Vent, pressors", trend: "down" },
  { bed: "MICU-07", name: "Aisha Bello", status: "Guarded", note: "Weaning O2", trend: "flat" },
  { bed: "MICU-11", name: "Tom Vasquez", status: "Stable", note: "Transfer pending", trend: "up" },
];

const ALERTS = [
  { id: "al1", msg: "COVID-19 Labs Alert", patient: "MRN 2116568", role: "MICU Fellow", step: "outreach 2 of 3", status: "running", ago: "1m ago" },
  { id: "al2", msg: "STEMI Activation", patient: "MRN 5540021", role: "Cardiology On-Call", step: "acknowledged", status: "acknowledged", ago: "4m ago" },
];

// Visit chat seed
const VISIT_CHAT = [
  { who: "provider", name: "Dr. Chen", text: "Hi Maria, I can see and hear you — how have the headaches been this week?" },
];
