// Types shared by the pure engine functions (no server-only imports, so they run under `node --test`).
export type Format = "interview" | "usability" | "sdk";

export type Spec = {
  product: { name: string; url: string; what: string; stage: string; platform: string };
  target: { role: string; domain: string; behaviours: string[]; exclusions: string[] };
  goal: string;
  budget: { total_eur: number | null; timeline_days: number | null };
  formats: Format[];
  tester_count: number | null;
  reward_eur: number | null;
  est_minutes: number | null;
  founder_timezone: string;
};

export type Cand = {
  id: string;
  first_name: string;
  role: string;
  company: string;
  seniority: string;
  domains: string[];
  skills: string[];
  tools: string[];
  pain_points: string[];
  formats: string[];
  timezone: string;
  hours_per_week: number;
  consent_count: number;
  quality: number | null; // 0..100 once ratings exist
  sample_score: number | null; // 1..5
  rating_avg: number | null; // 1..5
  ratings_n: number;
  completed: number;
  invited: number;
  responded: number;
  active_matches: number;
  matched_founders: string[]; // founders this tester was matched to before
  proven: boolean;
};

export type Weights = { semantic: number; behaviour: number; quality: number; availability: number; responsiveness: number };
export type Parts = Record<keyof Weights, number>;
export type CohortMix = { core: number; adjacent: number; fresh: number; reserveRatio: number };
