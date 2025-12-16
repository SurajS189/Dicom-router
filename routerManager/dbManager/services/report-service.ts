/**
 * @file [report-service.ts]
 * @description Handles business logic for fetching reports and queuing them for processing.
 * @author Quest-Global
 */

import { inspect } from 'util';
import { ReportClient, WorklistClient } from '../../apiManager';
import { CONSTANT, loggerService } from '../../utilities';
import { ReportIntervalRepository } from '../repository';
import { reportProcessingQueue } from '../../reportsManager/queues/retrive-reports.queue';
import { ENVIRONMENT } from '../../configurationManager';
import { ReportsResponsePayload } from '../../modelsManager/report-payload.modal';
import { WorklistModel } from '../../modelsManager';

class ReportService {
    async fetchReports(): Promise<void> {
        try {
            loggerService.info('ReportService.fetchReports called.');

            const intervalName = ENVIRONMENT.REPORT_FETCH_INTERVAL_NAME ?? 'reports';
            const intervalRow = await ReportIntervalRepository.getByIntervalName(intervalName);

            let fromDate: string;

            if (!intervalRow) {
                // No row found → create one with lastFetched = 1 day old
                const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
                fromDate = oneDayAgo.toISOString();

                await ReportIntervalRepository.insertOrUpdateInterval(intervalName, fromDate);
                loggerService.info(`ReportService: No interval row found, created new with last_fetched_at = ${fromDate}`);
            } else {
                // Use existing last_fetched_at
                fromDate = new Date(intervalRow.last_fetched_at).toISOString();
                loggerService.info(`ReportService: Using existing last_fetched_at: ${fromDate}`);
            }

            const toDate = new Date().toISOString();

            // Fetch reports using fromDate/toDate
            const response = await ReportClient.getReports(fromDate, toDate);
            // const convertedReports: ReportsResponsePayload = Array.isArray(response?.data) ? response.data : [];

            const convertedReports: ReportsResponsePayload = [
                {
                    id: '00038aff-a95a-4dde-8eb2-ed184304711b',
                    studyNumber: 'ST-20250101-123',
                    studyUUID: 'c1a4fcb5-8e1f-4c0f-9bb0-2a4f778d1f23',
                    source: 'hl7_source_1',
                    modality: 'MRI',
                    transferStatus: 'PENDING',
                    attachments: [
                        {
                            fileName: 'dev/org/45158e93-b565-49d3-9d8f-42794dc4d902/report/7ba6e4bb-680a-4af5-a039-61298eed5025-Chest-CT/V1/Kartik-Kukar-25-M-V1.pdf',
                            htmlLocation: 'dev/org/45158e93-b565-49d3-9d8f-42794dc4d902/report/0a82e0b8-e4ab-4b6b-a28d-f2edc88de2e5_Chest_CT/plain_content.txt',
                        },
                    ],
                },
            ];

            loggerService.warn(`ReportService: Fetched ${convertedReports.length} reports from ${fromDate} to ${toDate}.`);
            // enqueue each report
            if (Array.isArray(convertedReports) && convertedReports.length > 0) {
                for (const report of convertedReports) {
                    const modality = report.modality?.toUpperCase() ?? '';
                    const priority = modality.includes('US') ? 2 : 0;

                    await reportProcessingQueue.enqueue(report, priority);
                    loggerService.info(`Queued ${report.id} for processing with priority ${priority}.`);

                    const worklistUpdatePayload: WorklistModel = {
                        id: `${report.id}`,
                        transferStatus: CONSTANT.REPORTS.TRANSFER_STATUS.PENDING,
                    };

                    await WorklistClient.updateWorklistById(worklistUpdatePayload);

                }
                loggerService.info(`Queued ${convertedReports.length} reports for processing.`);
            }

            // Update last fetch time to NOW
            await ReportIntervalRepository.updateLastFetchedAt(intervalName, toDate);

            return;
        } catch (error) {
            loggerService.error(`ReportService.fetchReports Error: ${inspect(error)}`);
            throw error;
        }
    }
}
export default new ReportService();
