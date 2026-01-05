import { ReportResponseItem } from './report-payload.modal';

export interface SendDCMArgs {
    payload: ReportResponseItem;
    targetIp: string;
    targetPort: number;
    targetAETitle?: string;
}

export interface SendDCMResult {
    target: {
        ip: string;
        port: number;
        aeTitle?: string;
    };
    sent: {
        pdf: boolean;
        html: boolean;
    };
}

export interface DCMTarget {
    ID: string;
    IP: string;
    PORT: number;
    AE_TITLE?: string;
}

export interface DCMProcessingResult {
    sentTo: DCMSentTarget[];
}

export interface DCMSentTarget extends DCMTarget {
    sent: {
        pdf: boolean;
        html: boolean;
    };
}

export type DicomJsonElement = {
    vr: string;
    Value?: any[];
};

export type DicomJson = Record<string, DicomJsonElement>;
