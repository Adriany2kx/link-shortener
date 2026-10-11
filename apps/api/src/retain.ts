import { db } from "./db.js";
import { retainAnalytics } from "./analytics.js";
try {
  console.info(JSON.stringify(await retainAnalytics(db)));
} finally {
  await db.$disconnect();
}
