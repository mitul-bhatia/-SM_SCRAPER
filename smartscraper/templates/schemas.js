// smartscraper/templates/schemas.js
// Dedicated storage for JSON extraction schemas for specific websites.

export const SITE_SCHEMAS = {
  "crunchbase.com": {
    name: "Crunchbase Company",
    fields: [
      "company_name",
      "funding_total",
      "founded",
      "stage",
      "employees",
      "growth_score",
      "location",
      "about"
    ],
    prompt: "Extract the core company details from this Crunchbase profile, specifically funding history, growth metrics, and founding information."
  },
  "linkedin.com/in": {
    name: "LinkedIn Profile",
    fields: ["name", "title", "company", "location", "experience", "about"],
    prompt: "Extract the professional experience, current role, and summary from this LinkedIn personal profile."
  },
  "linkedin.com/company": {
    name: "LinkedIn Company",
    fields: ["company_name", "industry", "size", "website", "specialties", "about"],
    prompt: "Extract the company industry, headquarters, and description from this LinkedIn business page."
  }
};
