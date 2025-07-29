/**
 * @file  [env.ts]
 * @description Loads environment variables from a .env file into process.env.
 * @author Quest-Global  
 */

import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename: string = fileURLToPath(import.meta.url);
const __dirname: string = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, './.env') });