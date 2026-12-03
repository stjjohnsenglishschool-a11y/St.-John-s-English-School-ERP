export interface FeeExtraItem {
  id: string;
  name: string;
  category: string;
  qty: number;
  rate: number;
  amount: number;
}

export interface FeeChargePreset {
  name: string;
  category: string;
  defaultRate: number;
}

export const ACADEMIC_MONTHS = [
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
  "January",
  "February",
  "March",
];

export const STANDARD_CLASSES = [
  "PG",
  "NURSERY",
  "LKG",
  "UKG",
  "CLASS I",
  "CLASS II",
  "CLASS III",
  "CLASS IV",
  "CLASS V",
  "CLASS VI",
  "CLASS VII",
  "CLASS VIII",
  "CLASS IX",
  "CLASS X",
];

export const INCOME_CATEGORIES = [
  "Fee Income",
  "Uniform and Educational Materials",
  "Extra-Curricular Income",
  "Grants & Donations",
  "Event & Sponsorship",
  "Miscellaneous Revenue",
];

export const FEE_TYPES = [
  "Monthly Tuition Fee",
  "Previous Due / Carry Forward",
  "Annual Fees",
  "Sports Fees",
  "Saraswati Puja Fees",
  "Transfer Certificate Fee",
  "Migration Certificate Fee",
  "Admission Fee",
  "Re-admission Fee",
  "Examination Fee",
  "Computer Fee",
  "Smart Class Fee",
  "Transport Fee",
  "Activity Fee",
  "Cultural Activity Fee",
  "Annual Function Fee",
  "Magazine Fee",
  "Identity Card Fee",
  "School Diary Fee",
  "Development Fee",
  "Late Fee",
  "Fine and Penalty",
  "Miscellaneous Student Charges",
  "Math Copy",
  "Drawing Copy",
  "Hindi Copy",
  "Bengali Copy",
  "English Copy",
  "Copy / Stationery Set",
  "Book Set / Textbooks",
  "School Uniform Sales",
  "Sports Uniform Sales",
  "Socks Sales",
  "Books Sales",
  "Notebooks Sales",
  "Stationery Sales",
  "School Bag Sales",
  "Belt",
  "Art and Craft Materials",
  "Coaching Class Fee",
  "Music Class Fee",
  "Dance Class Fee",
  "Drawing Class Fee",
  "Computer Training Fee",
  "Spoken English Fee",
  "Abacus Class Fee",
  "Yoga Class Fee",
  "Martial Arts Fee",
  "Swimming Fee",
  "Summer Camp Fee",
  "Educational Tour Fee",
  "Excursion Fee",
  "Competition Fee",
  "Donation / Charity",
  "Government / Institutional Grant",
  "Event Sponsorship",
  "Bank Interest",
  "Other / Miscellaneous",
];

export const COPY_AND_BOOK_PRESETS: FeeChargePreset[] = [
  { name: "Math Copy", category: "Uniform and Educational Materials", defaultRate: 60 },
  { name: "Drawing Copy", category: "Uniform and Educational Materials", defaultRate: 50 },
  { name: "Hindi Copy", category: "Uniform and Educational Materials", defaultRate: 60 },
  { name: "Bengali Copy", category: "Uniform and Educational Materials", defaultRate: 60 },
  { name: "English Copy", category: "Uniform and Educational Materials", defaultRate: 60 },
  { name: "Science / EVS Copy", category: "Uniform and Educational Materials", defaultRate: 60 },
  { name: "Writing / Cursive Copy", category: "Uniform and Educational Materials", defaultRate: 50 },
  { name: "School Diary", category: "Fee Income", defaultRate: 120 },
  { name: "Book Set / Textbooks", category: "Uniform and Educational Materials", defaultRate: 1200 },
];

export const SCHOOL_EVENT_AND_OTHER_PRESETS: FeeChargePreset[] = [
  { name: "Annual Fees", category: "Fee Income", defaultRate: 1500 },
  { name: "Sports Fees", category: "Fee Income", defaultRate: 300 },
  { name: "Saraswati Puja Fees", category: "Event & Sponsorship", defaultRate: 150 },
  { name: "Transfer Certificate Fee", category: "Fee Income", defaultRate: 500 },
  { name: "Examination Fee", category: "Fee Income", defaultRate: 500 },
  { name: "Computer / Smart Class Fee", category: "Fee Income", defaultRate: 300 },
  { name: "Identity Card Fee", category: "Fee Income", defaultRate: 100 },
  { name: "Other Charge", category: "Miscellaneous Revenue", defaultRate: 100 },
];

export const PAYMENT_MODES = ["Cash", "UPI", "Card", "Bank Transfer", "Cheque"];
