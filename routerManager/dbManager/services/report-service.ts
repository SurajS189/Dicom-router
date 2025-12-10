/**
 * @file [report-service.ts]
 * @description Handles business logic for fetching reports and queuing them for processing.
 * @author Quest-Global
 */

import { inspect } from 'util';
import { ReportClient } from '../../apiManager';
import { convertKeysToSnakeCase, loggerService } from '../../utilities';
import { ReportIntervalRepository } from '../repository';
import { reportProcessingQueue } from '../../reportsManager/queues/retrive-reports.queue';
import { ENVIRONMENT } from '../../configurationManager';
import { ReportsResponsePayload } from '../../modelsManager/report-payload.modal';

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
            // const convertedReports: ReportsResponsePayload = Array.isArray(response?.data) ? convertKeysToSnakeCase(response.data) : [];

            const convertedReports: ReportsResponsePayload = [
                {
                    id: 'rep-001',
                    studyNumber: 'ST-20250101-123',
                    studyUUID: 'c1a4fcb5-8e1f-4c0f-9bb0-2a4f778d1f23',
                    source: 'Hospital PACS',
                    modality: 'MRI',
                    transferStatus: 'COMPLETED',
                    attachments: [
                        {
                            fileName: 'report.pdf',
                            url: 'https://example.com/report-001.pdf',
                        },
                        {
                            fileName: 'images.zip',
                            url: 'https://example.com/report-001-images.zip',
                        },
                    ],
                },
                {
                    id: 'rep-002',
                    studyNumber: 'ST-20250102-456',
                    studyUUID: '5f8b02e4-e7dc-40b6-a22f-f29c9a7b7d22',
                    source: 'Cloud Gateway',
                    modality: 'US',
                    transferStatus: 'PENDING',
                    attachments: [
                        {
                            fileName: 'notes.txt',
                            url: 'https://example.com/report-002-notes.txt',
                        },
                    ],
                },
            ];

            // enqueue each report
            if (Array.isArray(convertedReports) && convertedReports.length > 0) {
                for (const report of convertedReports) {
                    const modality = report.modality?.toUpperCase() ?? '';
                    const priority = modality.includes('US') ? 2 : 0;

                    await reportProcessingQueue.enqueue(report, priority);
                    loggerService.info(`Queued ${report.id} for processing with priority ${priority}.`);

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
