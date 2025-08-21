/**
 * @file generatePdf.util.ts
 * @description Generate report pdf.
 * @author Quest-Global 
 */

import fs from "fs";
import path from 'path';
import { fileURLToPath } from 'url';
import { DiagnosticReportModel } from "../../../../../types/diagnostic-report.model";

const __filename: string = fileURLToPath(import.meta.url);
const __dirname: string = path.dirname(__filename);

/**
 * Receives patient id and file path and returns a diagnostic report.
 * 
 * @params id - Patient Id.
 * @params filePath - File path.
 * @returns returns a diagnostic report.
 */
export function getPDFData(id: string, filePath: string): DiagnosticReportModel {
  const pdfPath = path.resolve(__dirname, filePath);
  if (!fs.existsSync(pdfPath)) {
    throw new Error("File not found");
  }

  const pdfBuffer = fs.readFileSync(pdfPath);
  const base64Pdf = pdfBuffer.toString('base64');

  const returnData: DiagnosticReportModel = {
    id: id,
    base64Pdf: base64Pdf
  }
  return returnData;
}