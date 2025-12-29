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
                    id: '09888929-120c-4858-8478-d8a8052290da',
                    patientId: '960539-000015',
                    patientName: 'Sonya Manjeet',
                    studyDescription: 'DICOM AVAILABLE - MRI Pelvis',
                    studyNumber: '1',
                    studyUUID: null,
                    studyDate: '2025-09-07T18:30:00.000Z',
                    source: 'hl7_source_1',
                    modality: 'MR',
                    transferStatus: 'COMPLETED-TEST4',
                    reports: [
                        {
                            id: '00e2607d-ed9b-4eb7-a038-09ba1789c026-Abdomen-MRI',
                            versions: [
                                {
                                    id: 'c1d0e831cfbe46dc6d4be723d95a8c302c1a03aa7c050deb16b7e49852f144b5',
                                    versionNumber: 3,
                                    updatedAt: '2025-06-05T06:51:58.314Z',
                                },
                            ],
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
                        transferStatus: CONSTANT.REPORTS.TRANSFER_STATUS.PENDING,
                    };

                    await WorklistClient.updateWorklistById(report.id ?? '', worklistUpdatePayload);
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
