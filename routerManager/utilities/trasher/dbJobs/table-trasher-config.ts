/**
 * @file  table-trasher-config.ts
 * @description Config file for table trashers.
 * @author Quest-Global
 */

import { CONSTANT } from '../..';
import { ENVIRONMENT } from '../../../configurationManager';

export const DB_TABLE_RETENTION = [
    {
        table: 'tb_message_queue',
        column: 'created_at',
        days: ENVIRONMENT.QUEUE_RETENTION_DAYS || CONSTANT.QUEUE.RETENTION_DAYS,
    },
    {
        table: 'tb_worklist',
        column: 'created_at',
        days: ENVIRONMENT.LOCAL_DB_RETENTION_DAYS || CONSTANT.LOCAL_DB.RETENTION_DAYS,
    },
    {
        table: 'tb_visit',
        column: 'created_at',
        days: ENVIRONMENT.LOCAL_DB_RETENTION_DAYS || CONSTANT.LOCAL_DB.RETENTION_DAYS,
    },
    {
        table: 'tb_patient',
        column: 'created_at',
        days: ENVIRONMENT.LOCAL_DB_RETENTION_DAYS || CONSTANT.LOCAL_DB.RETENTION_DAYS,
    },
    {
        table: 'tb_mwl_status',
        column: 'mwl_created_at',
        days: ENVIRONMENT.LOCAL_DB_RETENTION_DAYS || CONSTANT.LOCAL_DB.RETENTION_DAYS,
    },
];
