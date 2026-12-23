import "dotenv/config";
import { sweep } from "../features/payments";
import { pool } from "./index";
sweep().finally(() => pool.end());
