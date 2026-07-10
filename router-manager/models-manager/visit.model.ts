/**
 * @file  visit.model.ts
 * @description Basic sample model file for visit.
 * @author Quest-Global
 */

export type VisitModel = {
    id?: string;
    visitStatus?: string;
    innovxcareId?: string;
    isActive?: boolean;
    // Fields already accepted by the backend visit schema (used by Labmat mapping)
    referringType?: string;
    markUrgent?: boolean;
};
