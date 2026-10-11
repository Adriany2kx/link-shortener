# Keep daily aggregates, discard visitor details

Detailed redirect events and per-day browser hashes are retained for 90 UTC days; daily aggregate counts and category breakdowns remain afterward. We chose aggregate history over indefinite visitor-level storage to support analysis while limiting retained details. Browser estimates are scoped to a link and UTC day, so cross-day or cross-link sums cannot be presented as distinct people.
