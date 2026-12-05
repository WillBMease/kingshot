// Local files the app keeps next to the database: raw API responses, run status, logs.
import path from "node:path";

export const DATA_DIR = process.env.ROSTER_DATA_DIR ?? path.join(process.cwd(), "data");
