// Option lists for the tester profile (client-safe).
export const SKILLS = ["Bug hunter", "Design eye", "Developer", "Student", "Gamer", "Fitness", "Founder", "Clear writer", "Marketer", "Accessibility", "Non-native English", "Parent"];
export const INTERESTS = ["Productivity", "Study", "AI", "Dev tools", "Finance", "Health", "Games", "Social", "Shopping", "Travel", "Music", "Food", "Design"];
export const DEVICES: { id: string; label: string }[] = [
  { id: "desktop", label: "Web browser" },
  { id: "iphone", label: "iPhone" },
  { id: "android", label: "Android" },
  { id: "mac", label: "Mac" },
  { id: "windows", label: "Windows" },
  { id: "ipad", label: "iPad" },
];
export const LANGUAGES: { id: string; label: string }[] = [
  { id: "en", label: "English" },
  { id: "de", label: "German" },
  { id: "fr", label: "French" },
  { id: "es", label: "Spanish" },
  { id: "pt", label: "Portuguese" },
  { id: "it", label: "Italian" },
  { id: "nl", label: "Dutch" },
  { id: "pl", label: "Polish" },
  { id: "tr", label: "Turkish" },
];
export const COUNTRIES: { id: string; label: string }[] = [
  ["DE", "Germany"], ["AT", "Austria"], ["CH", "Switzerland"], ["FR", "France"], ["ES", "Spain"], ["PT", "Portugal"], ["IT", "Italy"],
  ["NL", "Netherlands"], ["BE", "Belgium"], ["PL", "Poland"], ["CZ", "Czechia"], ["DK", "Denmark"], ["SE", "Sweden"], ["NO", "Norway"],
  ["FI", "Finland"], ["IE", "Ireland"], ["GB", "United Kingdom"], ["GR", "Greece"], ["RO", "Romania"], ["HU", "Hungary"], ["TR", "Türkiye"],
  ["UA", "Ukraine"], ["US", "United States"], ["CA", "Canada"], ["BR", "Brazil"], ["MX", "Mexico"], ["AR", "Argentina"], ["IN", "India"],
  ["NG", "Nigeria"], ["KE", "Kenya"], ["ZA", "South Africa"], ["EG", "Egypt"], ["IL", "Israel"], ["AE", "UAE"], ["SG", "Singapore"],
  ["JP", "Japan"], ["KR", "South Korea"], ["CN", "China"], ["AU", "Australia"], ["NZ", "New Zealand"],
].map(([id, label]) => ({ id, label }));
export const countryName = (code: string) => COUNTRIES.find((c) => c.id === code)?.label ?? code;

export const CASH_METHODS: { id: string; label: string }[] = [
  { id: "paypal", label: "PayPal" },
  { id: "revolut", label: "Revolut" },
  { id: "iban", label: "Bank transfer (IBAN)" },
];
export const PERK_METHODS: { id: string; label: string }[] = [
  { id: "email", label: "Code by email" },
  { id: "shipping", label: "Ship merch to my address" },
];
export type PayoutDetails = {
  paypal?: string;
  revolut?: string;
  iban?: string;
  perk_email?: string;
  shipping?: { name?: string; line1?: string; line2?: string; postcode?: string; city?: string; country?: string };
};
