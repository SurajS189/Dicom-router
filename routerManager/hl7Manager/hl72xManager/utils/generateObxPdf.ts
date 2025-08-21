/**
 * @file generateObxPdf.ts
 * @description Generate OBX response from report pdf.
 * @author Quest-Global 
 */

import fs from "fs";
import path from 'path';
import { fileURLToPath } from 'url';

const __filename: string = fileURLToPath(import.meta.url);
const __dirname: string = path.dirname(__filename);

/**
 * This function generates OBX response from report pdf.
 *
 * @param {Message} filePath - File path
 * @returns - Returns generated OBX response.
 */
export function createOBXSegmentWithPDF(filePath: string): string {
  const pdfPath = path.resolve(__dirname, filePath);
  if (!fs.existsSync(pdfPath)) {
    return "OBX|1|TX|ERROR^ScanReport^L||File not found|F";
  }

  const pdfBuffer = fs.readFileSync(pdfPath);
  const base64PDF = pdfBuffer.toString("base64");

  return `OBX|1|ED|PDF^ScanReport^L||^application/pdf^Base64^${base64PDF}|F`;
}
